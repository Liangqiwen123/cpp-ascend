// Native Atlas · Android Framework 深挖（IPC 与组件 · 进阶 A 组）
// 六个专题：binder 死亡通知、调用者身份与权限、Parcelable 契约、PendingIntent 令牌、AIDL 版本化、fd 与共享内存。
// 与 framework-plus-a.js 同一写法：先讲机制与数据结构，再讲失效模式与取舍，最后给可观测性。
// 代码为示意，省略 import 与样板；全部使用普通字符串，不使用模板字面量。

export const FRAMEWORK_PLUS2_IPC_A_TOPICS = [
  {
    id: "ipc-binder-death",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 9,
    title: "Binder 死亡通知：linkToDeath 能承诺什么",
    subtitle: "通知挂在节点上而不是进程上，回调跑在 binder 线程，重连要自己补状态。",
    minutes: 44,
    difficulty: 3,
    tags: ["binder", "linkToDeath", "DeadObjectException", "重连", "IBinder"],
    keyPoints: [
      "死亡通知由驱动在 binder 节点的最后一个引用释放时发出，粒度是节点而不是进程：服务端移除一个子服务也能触发，而进程仍然活着。",
      "代理一旦死亡不会复活，之后每次 transact 都抛 DeadObjectException；即使同名服务重新注册，旧代理也不会自动指向新节点。",
      "注册不是原子操作：注册时节点已死会立刻抛 DeadObjectException，注册成功后死亡则异步回调，而回调可能早于你的初始化完成。",
      "回调由本进程的 binder 线程派发，在这条线程上做同步调用或耗时操作，会和对方形成等待环。",
      "死亡通知只是「那一刻节点没了」的证据，不保证服务已就绪；重连必须重新校验版本、补齐业务状态，并做退避与幂等。",
    ],
    sections: [
      {
        type: "p",
        text: "服务连接建立的那一刻就欠下了一笔债：对端可能被系统回收、被用户强停、或者在崩溃后重启。binder 的死亡通知是这笔债的还款提醒，但它只负责提醒，不负责善后。很多人把 linkToDeath 当成断线重连的开关，注册完就以为高枕无忧，结果要么在回调线程里做同步调用把 binder 线程堵死，要么拿着已经死亡的代理继续 transact，看到满屏 DeadObjectException 才回头补 try-catch。要把这件事做对，需要分清三层：驱动在什么条件下发出通知，代理在死亡后处于什么状态，应用层用什么策略把连接与状态一起恢复。任何一层想当然，线上就会出现「界面还在转圈、后台早已换了一个进程」的割裂。下面按通知的产生、注册的时序、回调的线程与重连的顺序拆开，每一层都给一个可验证的判断依据。",
      },
      {
        type: "h",
        text: "通知是节点级的，不是进程级的",
      },
      {
        type: "p",
        text: "死亡通知挂在节点上，而不是挂在进程上。一个进程可以注册很多个 binder 节点，每个节点的引用计数单独变化；当某个节点的全部引用都被释放——拥有者退出、服务被移除、最后一个代理被销毁——驱动就向注册过死亡通知的客户端投递 BR_DEAD_BINDER。所以「服务进程还活着」不等于「你手里这个节点还活着」：服务端主动注销一个子服务、或者换了一个 Binder 实例，都可能让你收到通知，而进程安然无恙。反过来，进程被 kill -9 时它名下的节点一起消失，客户端会收到一串通知。理解这一点，才不会把死亡通知当成进程存活探针，也不会在收到通知后去重启一个其实还活着的进程。判断一次通知该不该触发重连，先问它是节点级还是进程级，再问业务是否依赖这个节点；不依赖的子服务下线，最合理的反应往往是什么都不做。",
      },
      {
        type: "p",
        text: "注册与注销都在客户端侧完成。linkToDeath 把 recipient 登记进 BinderProxy 的死亡接收者列表，重复注册允许，但注销必须用同一个对象与同样的 flags，否则 unlinkToDeath 返回 false，列表里留下一个永远不会被清理的回调。这个 false 很容易被忽略：既可能是参数不匹配，也可能是节点已经死亡、列表已被清空。正确姿势是把 recipient 提成字段，注册与注销成对出现；注销失败时先判断是不是因为对端已死，如果是，反而说明重连已经被触发，不需要再补一刀。还有一个容易忽略的点：死亡接收者列表持有客户端对象的引用，注册之后忘记注销，等于对 Activity 或 Service 的一次静态泄漏。",
      },
      {
        type: "code",
        title: "注册、注销与回调线程",
        language: "java",
        code: "private final IBinder.DeathRecipient recipient = new IBinder.DeathRecipient() {\n    @Override\n    public void binderDied() {\n        // 这里跑在 binder 线程，只切换状态，重活投递出去\n        handler.post(new Runnable() {\n            @Override\n            public void run() {\n                reconnect(\"binder died\");\n            }\n        });\n    }\n};\n\nvoid attach(IBinder binder) throws RemoteException {\n    binder.linkToDeath(recipient, 0); // 节点已死会立刻抛 DeadObjectException\n    this.binder = binder;\n}\n\nvoid detach() {\n    if (binder == null) return;\n    boolean removed = binder.unlinkToDeath(recipient, 0); // false：没注册或已死\n    if (!removed) {\n        log(\"death recipient already gone\");\n    }\n    binder = null;\n}",
      },
      {
        type: "h",
        text: "注册竞态与回调线程",
      },
      {
        type: "p",
        text: "注册不是一次原子操作。linkToDeath 时如果节点已经销毁，会直接抛 DeadObjectException；如果注册成功而节点在返回之后才死，回调会异步送达。两条路径的时序不一样，初始化代码却常常只处理其中一条：先注册、再拉取状态，拉取可能落在死亡之后，于是拿到一个空快照，接着回调又把重连跑了一遍，两次状态互相覆盖。更隐蔽的是回调线程：它由本进程的 binder 线程池派发，不是主线程，也不是你创建的任何线程。在这条线程上做同步 binder 调用，等于用一个 binder 线程去等另一个进程，而对方的回调可能也在等你的锁，环就这么形成了。",
      },
      {
        type: "table",
        headers: ["现象", "真实机制", "处置"],
        rows: [
          ["回调里再调用该服务，双方一起卡住", "binder 线程被占，与对端形成等待环", "回调只投递任务，跨进程调用挪到工作线程"],
          ["重连成功但界面还是旧数据", "回调早于初始化完成，状态被覆盖", "用单调递增的会话号，丢弃过期结果"],
          ["日志里反复出现 binderDied", "服务崩溃重启，重连没有退避", "指数退避，超阈值后降级并暴露状态"],
          ["unlinkToDeath 返回 false", "节点已死或 recipient 不是同一个对象", "提成字段、成对注册，false 只记录不重试"],
        ],
      },
      {
        type: "p",
        text: "代理死亡之后不会复活。BinderProxy 内部是一个已经失效的 handle，任何 transact 都会在驱动层被拒绝，Java 侧统一表现为 DeadObjectException；即使对端在同一进程里重新注册了同名服务，旧代理也不会自动指向新节点。因此重连的唯一正解是重新拿到代理：系统服务走 getService，应用服务走 bindService 的 onServiceConnected，自建连接走重新 connect。把旧代理缓存起来等它恢复，只会让失败从一次变成每次。判断该不该在这时候重建连接，还要看应用是否在前台：后台被冻结的进程刚重连就会再被冻结，白费一次绑定与一次冷启动。",
      },
      {
        type: "h",
        text: "重连：把状态补齐，而不只是把连接接上",
      },
      {
        type: "p",
        text: "重连要回答三个问题：新实例是不是同一个逻辑服务，旧会话的状态还在不在，重连风暴怎么收敛。第一个问题靠接口版本与实例标识，拿到新代理后先查版本，不匹配就降级或报错，不要硬调。第二个问题靠业务自己：播放器要重新设置数据源并 seek，下载器要按任务 id 续传，登录态要重新校验凭证，不能假设服务端还记得你。第三个问题靠退避：进程被杀往往是崩溃循环的开始，固定一百毫秒重试会在几秒内打出上百次绑定，把 system_server 的 AMS 一起拖下水。指数退避加上限、加随机抖动，并在连续失败后向用户暴露可感知的降级状态，比无限重试体面得多。重连完成后还要主动通知上层，而不是静默恢复；用户看到播放进度跳回开头却没有解释，比直接报错更伤人。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "死亡通知不是可用性信号",
        text: "收到 binderDied 只说明那一刻节点没了，收不到也不说明服务可用——服务可能还活着但内部已经拒绝服务。健康检查要另做：一次轻量的 ping、一个版本查询、或者业务层的就绪标志。把死亡通知当控制流，代码会变成「死了就重连、重连完再死」的循环；把它当异常路径，才会去补状态、补幂等、补降级。",
      },
    ],
    interview: [
      {
        q: "linkToDeath 注册的死亡通知，是谁通知谁？",
        level: "高频",
        a: "驱动在节点最后一个引用释放时，向注册过死亡通知的客户端投递 BR_DEAD_BINDER，客户端进程的 binder 线程回调 binderDied。通知是节点级的：服务端移除一个子服务也能触发，而进程还活着。",
      },
      {
        q: "代理死亡后还能继续用吗？",
        level: "高频",
        a: "不能。BinderProxy 里的 handle 已失效，任何 transact 都会抛 DeadObjectException；重新注册同名服务也不会让旧代理复活，只能重新 getService 或重新 bind 拿新代理。",
      },
      {
        q: "为什么死亡回调里不适合直接做重连？",
        level: "进阶",
        a: "回调跑在 binder 线程上，同步调用会占住这条线程；如果对端在等你的锁或你的另一次调用，就形成等待环。正确做法是投递到自己的工作线程或 Handler，回调只做状态切换。",
      },
      {
        q: "unlinkToDeath 返回 false 意味着什么？",
        level: "进阶",
        a: "两种可能：注销用的 recipient 或 flags 与注册时不一致，或者节点已死、死亡接收者列表已被清空。前者是回调泄漏，后者说明重连已经被触发，不需要补救。",
      },
      {
        q: "服务端主动注销一个 binder 服务，客户端会收到死亡通知吗？",
        level: "系统",
        a: "会，只要该节点的所有引用都被释放。通知与进程生死无关，这一点可以用来区分「服务下线」与「进程崩溃」，两者的处置完全不同：前者等待重新注册，后者要防崩溃循环。",
      },
      {
        q: "设计一个跨进程连接的重连策略，你会怎么做？",
        level: "系统",
        a: "拿到新代理后先校验版本与实例标识，再按业务补状态（数据源、任务 id、凭证），用指数退避加抖动收敛重试，连续失败后降级并向用户暴露状态；所有写操作做幂等，避免重连窗口里的重复提交。",
      },
    ],
    quiz: [
      {
        q: "binder 死亡通知的粒度是什么？",
        options: ["进程", "binder 节点", "线程", "文件描述符"],
        answer: 1,
        explanation:
          "通知挂在节点上，节点引用归零就触发；进程死亡只是让名下所有节点一起触发，两者不能混为一谈。",
      },
      {
        q: "binderDied 回调默认运行在哪个线程？",
        options: ["主线程", "调用 linkToDeath 的线程", "本进程的 binder 线程", "对端进程的主线程"],
        answer: 2,
        explanation:
          "回调由本进程的 binder 线程池派发，既不是主线程也不是注册时的线程，所以不能在里面做重活或同步调用。",
      },
      {
        q: "服务端重新注册同名服务后，客户端的旧代理会怎样？",
        options: [
          "自动指向新节点",
          "仍然失效，调用抛 DeadObjectException",
          "变成 null",
          "自动触发 onServiceConnected",
        ],
        answer: 1,
        explanation:
          "旧代理绑定的是已经销毁的节点，句柄不会重定向；必须重新 getService 或重新 bind 才能拿到新代理。",
      },
    ],
  },
  {
    id: "ipc-binder-permission",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 10,
    title: "谁在调用你：uid、pid 与 clearCallingIdentity",
    subtitle: "身份由驱动写入，一转发就丢；pid 会复用，uid 会共享，两者都不是账号。",
    minutes: 46,
    difficulty: 3,
    tags: ["Binder", "getCallingUid", "clearCallingIdentity", "权限", "AppOps"],
    keyPoints: [
      "Binder.getCallingUid 与 getCallingPid 读的是驱动随事务写入的发送方身份，调用方无法用参数伪造，但服务端一旦转发，原始身份就丢了。",
      "权限校验分三层：Manifest 的 protectionLevel 决定谁有资格，enforceCallingPermission 决定这一次调用，AppOps 决定当前用户与前台状态下是否允许。",
      "clearCallingIdentity 临时把当前线程的身份切换成服务自身，restoreCallingIdentity 必须在 finally 里执行，token 不能存进字段或传给别的线程。",
      "校验要放在服务端入口，不能依赖客户端自报；转发调用要么显式传原始 uid 并二次校验，要么走可追溯的 attribution 链路。",
      "pid 会被回收复用，uid 可被多应用共享（sharedUserId、isolated、root），跨会话的授权必须绑定包名、签名或服务端会话。",
    ],
    sections: [
      {
        type: "p",
        text: "服务端代码里有一句默认假设：调用我的人是谁，我知道。binder 让这句假设几乎成立——每次事务都带着驱动记下的发送方 uid 与 pid，应用层拿到的是内核填的身份，而不是客户端自报的字段。但「几乎」二字后面藏着一串坑：服务端一旦把请求转发给另一个进程，原始身份就丢了；clearCallingIdentity 会把当前线程临时变成服务自己；pid 会被回收复用，uid 可以被多个应用共享。这三个坑的共同点是，代码看起来完全正确，直到有人构造出一个特定的调用序列。要写出可审计的权限代码，得先弄清身份在哪一层被写入、在哪一层被丢弃，以及校验应该放在哪个入口。下面按身份来源、权限的三层、身份切换的边界、转发与凭证四个角度展开，每段都给一个能写进评审清单的问题。",
      },
      {
        type: "h",
        text: "身份是驱动写进去的",
      },
      {
        type: "p",
        text: "一次 transact 在内核里会记录发送方的 euid 与 pid，接收方通过 Binder.getCallingUid 读到的就是这份记录，与 Parcel 里的业务字段无关。因此客户端无法靠传参冒充别人：即使在参数里塞一个 uid，服务端读到的仍是真实 euid。这是 binder 相比 socket 最大的安全优势，但优势仅限这一次调用。同一线程连续处理不同客户端的请求时，身份会随事务切换，服务端不能把第一次读到的 uid 缓存进成员变量，更不能跨线程复用。oneway 与异步回调同样带身份，但执行时机与线程都变了，回调里读到的 calling uid 可能已经是自己的进程。一个实用习惯是在方法入口把 uid 与 pid 读进局部变量，后面所有判断都用这两个值，避免中途被一次回调打乱。",
      },
      {
        type: "p",
        text: "权限校验分三层，缺一层就留下缺口。第一层是 Manifest 声明：组件是否 exported、权限的 protectionLevel 是 normal 还是 signature，决定谁有资格发起调用。第二层是运行时校验：enforceCallingPermission 直接抛 SecurityException，checkCallingPermission 返回布尔值，区别是失败即崩还是失败即拒。第三层是 AppOps：即便有权限，当前用户、前后台状态、是否被限制也可能让这次操作不被允许。把三层混成一句「我已经声明了权限」，是系统应用被提权利用最常见的起点。这三层是交集关系：任何一层不通过都应当拒绝，而不是只要有一层放行就继续。",
      },
      {
        type: "code",
        title: "入口校验与身份切换",
        language: "java",
        code: "public void writeSharedCache(String key, byte[] data) {\n    final int uid = Binder.getCallingUid();\n    final int pid = Binder.getCallingPid();\n\n    // 入口先校验：没有权限直接抛，不要走到下面的提权路径\n    enforceCallingPermission(Manifest.permission.WRITE_SHARED_CACHE, \"writeSharedCache\");\n    if (Process.isIsolated(uid)) {\n        throw new SecurityException(\"isolated uid rejected: \" + pid);\n    }\n\n    // 以服务自身身份访问调用者无权直接写的缓存目录\n    long token = Binder.clearCallingIdentity();\n    try {\n        writeAtomically(cacheDir, key, data);\n    } finally {\n        Binder.restoreCallingIdentity(token); // 异常路径也必须还原\n    }\n}",
      },
      {
        type: "h",
        text: "clearCallingIdentity 的边界",
      },
      {
        type: "p",
        text: "clearCallingIdentity 改动的是当前线程的身份，返回的 token 里存着旧身份，restoreCallingIdentity 用它还原。三件事必须记住：它只影响这条线程，别把 token 存进字段或传给别的线程；restore 必须放在 finally，因为中间任何一次抛异常都会让线程永久带着服务身份跑下去；它是可嵌套的，嵌套时按后进先出还原，顺序错了会把身份还原成中间态。更危险的是把它当万能钥匙：切换成系统身份之后，代码里所有依赖 calling uid 的判断都会失效，文件系统、ContentProvider、甚至你自己写的权限检查都会认为调用者是系统。线上更常见的一类事故是在切换窗口里发起了一次跨进程调用，对方看到调用者是系统，于是放行了本不该放行的操作；窗口之内只做本地操作，是这条接口最该被记住的约束。切换的窗口要尽可能短，窗口里不要回调客户端，也不要把状态写进持久化。",
      },
      {
        type: "table",
        headers: ["校验手段", "能回答什么", "失效场景"],
        rows: [
          ["Binder.getCallingUid", "本次事务的发送方 uid", "服务端转发后读到的变成中间进程"],
          ["enforceCallingPermission", "调用方是否被授予该权限", "权限声明为 normal 时几乎人人都有"],
          ["AppOps 查询", "该 uid 当前是否允许这类操作", "忽略用户限制与前后台状态"],
          ["包名与签名比对", "调用方到底是哪个应用", "只比包名会被同包名或重签名绕过"],
          ["签名摘要比对", "调用方是否由同一证书签名", "证书轮换、调试签名混入"],
        ],
      },
      {
        type: "p",
        text: "跨进程转发是身份链条最容易断的地方。A 调 B、B 再调 C 时，C 读到的 calling uid 是 B，不是 A；如果 C 直接拿这个 uid 做授权，等于把 B 的权限借给了 A。正确做法有两种：要么 B 在转发前把原始 uid 作为显式参数传下去，C 用约定的信任关系校验这个参数；要么走系统提供的 attribution 链路，让身份在每一跳都可追溯。无论哪种，C 都不能既接受显式 uid 又接受调用者自报，否则参数本身就成了新的伪造入口。评审跨进程接口时，第一个要问的问题就是：这里的 uid 是谁写进去的。如果接口面向第三方，还应把「谁能传原始 uid」写成显式约定，例如只接受系统 uid 或同签名进程传来的值。",
      },
      {
        type: "h",
        text: "pid 与 uid 不是凭证",
      },
      {
        type: "p",
        text: "把 uid 或 pid 当作长期凭证，是另一类系统性问题。pid 在进程退出后会被复用，同一个 pid 隔几分钟可能属于另一个应用；uid 在多用户设备上每用户一份，在共享 uid 的场景下由多个应用共用，root 与 system 更是万能身份。因此任何跨越一次调用生命周期的授权，都必须绑定更稳的东西：包名加签名摘要、服务端签发的会话令牌、或者用户显式授予的一次性授权。会话建立时校验一次身份，之后每次调用再校验会话，而不是每次重新比对 uid。日志里也不要只记 pid，它第二天就可能指向别人。一个简单判据：这份授权一旦要写进数据库、跨进程缓存或长期会话，就绝不能只基于 pid 或 uid。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "别把 uid 当账号",
        text: "uid 回答的是「哪个 Linux 用户发了这次事务」，不是「哪个业务账号在操作」。多用户、工作资料、共享 uid、isolated 进程都会让二者对不上。业务鉴权要另外做一层，绑定包名、签名与登录态；binder 身份只能作为最外层的准入判断，替代不了业务授权；业务鉴权的第一性问题是「这个用户是谁」，而不是「这个进程是谁」。",
      },
    ],
    interview: [
      {
        q: "Binder.getCallingUid 拿到的是谁？能被伪造吗？",
        level: "高频",
        a: "是驱动随事务记录的发送方 euid，不是 Parcel 里的参数，客户端无法伪造。但服务端转发给第三方时，第三方读到的是服务端的 uid，原调用者身份需要显式传递或通过 attribution 追溯。",
      },
      {
        q: "clearCallingIdentity 是干什么的？为什么 restore 必须放 finally？",
        level: "高频",
        a: "它把当前线程的身份临时切换成服务自身，用于以系统身份访问调用者无权直接访问的资源。restore 放 finally 是因为任何异常路径都必须还原，否则这条 binder 线程会一直带着服务身份处理后续请求。",
      },
      {
        q: "转发调用时原始身份为什么会丢？有哪几种补偿方式？",
        level: "进阶",
        a: "因为每次 transact 记录的是当前发送者。补偿方式要么把原始 uid 作为显式参数传下去并校验来源，要么使用 attribution 链路让每跳都可追溯；显式参数必须配合签名或信任关系，否则就是新的伪造入口。",
      },
      {
        q: "enforceCallingPermission 与 checkCallingPermission 怎么选？",
        level: "进阶",
        a: "前者失败抛 SecurityException，适合必须拒绝的入口；后者返回布尔值，适合需要降级或自定义错误码的路径。两者都只回答这一次调用是否被授权，不替代 AppOps 与业务鉴权。",
      },
      {
        q: "为什么 pid 不能作为授权凭证？",
        level: "系统",
        a: "pid 在进程退出后会被复用，同一 pid 过一会儿可能属于另一个应用；它也不携带应用身份，多进程应用更是每个进程一个 pid。任何跨会话的授权都应绑定包名、签名或服务端会话。",
      },
      {
        q: "设计一个只允许自家应用调用的系统服务接口，你会怎么做？",
        level: "系统",
        a: "Manifest 里声明 signature 级权限并检查调用方签名摘要，入口用 enforceCallingPermission 加包名比对，必要时叠加 AppOps；转发场景显式携带原始 uid 并二次校验；会话建立后签发令牌，后续调用校验令牌而不是反复比对 uid。",
      },
    ],
    quiz: [
      {
        q: "Binder.getCallingUid 的可信来源是什么？",
        options: [
          "Parcel 参数里的 uid 字段",
          "驱动随事务写入的发送方 euid",
          "调用方在 Intent 里声明的 uid",
          "服务端自己进程的 uid",
        ],
        answer: 1,
        explanation:
          "身份由内核在 transact 时记录，接收方读取的是这份记录；任何写在参数里的 uid 都只是普通数据。",
      },
      {
        q: "clearCallingIdentity 的影响范围是？",
        options: ["整个进程", "当前线程", "所有 binder 线程", "目标进程"],
        answer: 1,
        explanation:
          "它只改当前线程的身份，token 也只对这条线程有意义，跨线程传递或存进字段都会让还原失效。",
      },
      {
        q: "A 调 B、B 转发给 C，C 读到的 calling uid 是？",
        options: ["A", "B", "A 与 B 的平均", "无法读取"],
        answer: 1,
        explanation:
          "每次事务记录的是当前发送者，B 转发时身份就是 B；要追溯 A 必须显式传递原始 uid 或使用 attribution。",
      },
    ],
  },
  {
    id: "ipc-parcelable",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 11,
    title: "Parcelable：位置敏感的二进制契约",
    subtitle: "读写顺序一旦错位不会抛异常，只会安静地读出垃圾值。",
    minutes: 42,
    difficulty: 3,
    tags: ["Parcelable", "Parcel", "Bundle", "ClassLoader", "序列化"],
    keyPoints: [
      "Parcel 是按写入顺序排列的连续内存，读写类型与顺序必须严格镜像；错位通常不抛异常，而是读出垃圾值。",
      "writeToParcel 的读写分支要由显式版本号控制，不能靠「读读看」；可选字段必须追加在末尾并给默认值。",
      "Bundle 惰性解包：第一次 get 触发 unparcel，某个字段类型不符会让整个 Bundle 抛 BadParcelableException。",
      "跨进程或跨模块传 Parcelable 要显式 setClassLoader，默认加载器可能看不见目标类。",
      "兼容性只能靠版本号：新增字段追加末尾，删除只能保留并标记废弃，改类型要双写过渡；Parcel 布局随平台实现变化，也不适合持久化。",
    ],
    sections: [
      {
        type: "p",
        text: "Parcelable 看起来只是实现两个方法，实际上它定义的是一段二进制布局：先写什么、后写什么、每个字段占几个字节，两端必须完全一致。它没有字段名，也没有类型标记，读的一方只能按约定顺序往下取。这个设计让序列化非常快，代价是任何不匹配都不会在写入时暴露——读取方只会安静地读出一个错位的值，或者因为长度字段离谱而分配一个巨大数组。线上最难查的崩溃之一，就是两个版本的 Parcelable 在灰度里混跑：新版本多写了一个字段，老版本按旧顺序读，得到的对象字段全错却不抛异常。理解 Parcel 的布局规则，才能判断什么时候可以加字段、什么时候必须换一个新接口。下面先说布局规则，再说加载器与兼容性这两类灰度事故。",
      },
      {
        type: "h",
        text: "位置敏感的二进制流",
      },
      {
        type: "p",
        text: "Parcel 内部是一块连续内存，写入时按四字节对齐推进。写一个 int 占四字节，写一个 String 先写长度再写字符数据，写数组先写元素个数再逐个写元素。读的时候没有任何校验，只是按当前偏移继续取；偏移一旦错位，后面所有字段都跟着错位。这就是为什么读写必须严格镜像：先写 A 再写 B，读的时候就要先读 A 再读 B，连条件分支都要一致。如果某个字段是可选的，必须用一个显式的版本号或标志位控制分支，而不能靠试探性读取来判断。写入时也不要依赖集合的迭代顺序，除非你明确写的是有序集合。判断一段 Parcelable 写得对不对，最直接的办法是往返测试：写入后立刻读出，逐字段比对；再用手工构造的旧版本字节流回放一次。往返测试能挡住顺序错误，旧字节流回放能挡住版本判断错误，两者加起来才覆盖得住灰度。",
      },
      {
        type: "p",
        text: "另一个常见错误是把 Parcelable 当通用序列化。Parcel 的布局与平台实现绑定，不同 Android 版本、不同位数都可能不同，官方明确它不适合持久化。落盘应该用 JSON、Proto 或数据库；Parcel 只用于一次跨进程调用或一次状态保存。状态保存还有额外的坑：Bundle 里的 Parcelable 会占用事务预算，也会在进程重建时被反序列化，类加载器、字段默认值、版本迁移都要提前考虑。还有一个隐性成本：写入发生在 binder 线程上，字段越多、嵌套越深，占住线程的时间越长，超时与线程池打满常常从这里开始。",
      },
      {
        type: "code",
        title: "用版本号控制读写分支",
        language: "java",
        code: "public final class Sample implements Parcelable {\n    private static final int VERSION = 2;\n    final String id;\n    final int size;\n    final long createdAt; // v2 新增\n\n    Sample(Parcel in) {\n        int version = in.readInt();\n        id = in.readString();\n        size = in.readInt();\n        createdAt = version >= 2 ? in.readLong() : 0L; // 老数据补默认值\n        if (id == null) {\n            throw new BadParcelableException(\"missing id\");\n        }\n    }\n\n    @Override\n    public void writeToParcel(Parcel out, int flags) {\n        out.writeInt(VERSION);\n        out.writeString(id);\n        out.writeInt(size);\n        out.writeLong(createdAt);\n    }\n\n    public static final Creator<Sample> CREATOR = new Creator<Sample>() {\n        @Override public Sample createFromParcel(Parcel in) { return new Sample(in); }\n        @Override public Sample[] newArray(int size) { return new Sample[size]; }\n    };\n}",
      },
      {
        type: "h",
        text: "ClassLoader 与 Bundle 的惰性解包",
      },
      {
        type: "p",
        text: "Bundle 不是立即解析的。它内部持有一个 Parcel，第一次调用 get 系列方法时才触发 unparcel：把整块数据读一遍，建立键到值的映射。这一步会用到 ClassLoader，默认是创建 Bundle 的那个类的加载器；如果 Parcelable 来自另一个模块或另一个进程，默认加载器可能找不到类，于是抛 BadParcelableException 或 ClassNotFoundException。跨进程与跨模块传递时要显式 setClassLoader，指向能看见目标类的加载器。惰性还有一层副作用：某个字段类型不符会让整个 unparcel 失败，你只想读一个 boolean，结果整个 Bundle 都读不出来，因为解析在第一步就中断了。更麻烦的是这个异常发生在 UI 线程，堆栈只指向第一次 get，看不出是哪个字段写坏了。",
      },
      {
        type: "table",
        headers: ["写法", "代价", "适用"],
        rows: [
          ["手写 Parcelable", "快，布局自己维护，字段顺序即契约", "高频跨进程调用、AIDL 参数"],
          ["Serializable", "反射与临时对象，GC 压力大", "低频、原型阶段、临时落盘"],
          ["JSON 或 Proto", "需要解析与校验，但可演进", "配置、缓存、跨版本数据"],
          ["fd 或共享内存", "零拷贝，同步要自己做", "大图、音视频帧、批量日志"],
          ["稳定 AIDL Parcelable", "字段有冻结校验，可跨分区演进", "系统与 vendor 之间传递"],
        ],
      },
      {
        type: "p",
        text: "性能上，Parcelable 的优势来自没有反射、没有字段名、没有额外对象，但前提是写法正确。在 writeToParcel 里创建临时 List、装箱、拼字符串，都会把这部分优势吃掉；反复传同一个大对象更糟，因为每次调用都要重新序列化。批量接口通常比循环单条调用快一个量级：一次事务的固定开销远大于一个字段的拷贝。如果对象图很大，先问它是否真的需要跨进程，能不能只传 id 让对端回查，或者把正文放进文件只传路径。把这些成本算清楚再决定传输方式，比事后追着 TransactionTooLarge 优化便宜得多。",
      },
      {
        type: "h",
        text: "兼容性：只有版本号能救你",
      },
      {
        type: "p",
        text: "Parcelable 的兼容性没有免费午餐。新增字段时，老版本读新数据会少读一个字段；如果新字段写在中间，后面全部错位，所以新字段只能追加在末尾，并且读的时候按版本号判断是否存在。删除字段更麻烦：老版本仍在写它，新版本不读就会错位，只能保留字段并标记废弃。修改类型几乎一定不兼容，正确做法是新增一个字段并双写一段时间。这些规则和 AIDL 的兼容规则同构，区别只是 AIDL 有工具与冻结快照兜底，而 Parcelable 全靠人守。评审时把字段顺序、版本号、默认值当成三件必查项，能挡掉大部分灰度事故。工具层面能帮的有限：稳定 AIDL 的 Parcelable 有字段校验，普通 Parcelable 只能靠往返测试与灰度观测。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "错位不会抛异常",
        text: "读到错位的 Parcel，多数情况既不崩也不报错，只是字段值变成垃圾：id 变成空串、size 变成负数、时间戳变成 1970。这类数据流入业务后，表现是偶发、只在部分机型、重启就好，排查成本极高。防御手段只有两个：写入时带版本号，读取时校验关键字段的合法性。两者都做到，才谈得上灰度期间敢放开版本。还有一个容易被忽略的入口：ResultReceiver 与 Messenger 里同样塞着 Parcelable，回调链路越长，错位的机会越多。",
      },
    ],
    interview: [
      {
        q: "Parcelable 与 Serializable 的区别是什么，为什么跨进程更推荐前者？",
        level: "高频",
        a: "Parcelable 手写布局，没有反射与字段名，写入读取都是直接的内存操作；Serializable 依赖反射与临时对象，GC 压力大。跨进程调用频繁时前者明显更快，代价是兼容性要自己维护。",
      },
      {
        q: "为什么 Parcelable 的读写顺序必须严格一致？",
        level: "高频",
        a: "Parcel 没有字段名与类型标记，读取只按当前偏移推进；顺序不一致会让偏移错位，后续字段全部读错，而且多数情况不抛异常，只表现为数据异常。",
      },
      {
        q: "Bundle 的惰性解包是什么？什么时候会踩到 ClassLoader 问题？",
        level: "进阶",
        a: "Bundle 持有 Parcel，第一次 get 才 unparcel 并建立映射。unparcel 需要能加载 Parcelable 的 ClassLoader；跨进程或跨模块时默认加载器可能找不到类，需要显式 setClassLoader。",
      },
      {
        q: "给 Parcelable 加字段，怎么保证灰度兼容？",
        level: "进阶",
        a: "新字段只能追加在末尾，写入时带上版本号，读取时按版本判断是否存在并给默认值；不要删除或改类型，只能保留废弃字段或新增字段双写，等老版本退场后再清理。",
      },
      {
        q: "TransactionTooLargeException 的根因是什么？",
        level: "系统",
        a: "每个进程的 binder 映射区约 1 MB，所有并发事务共享这笔预算，不是单次调用 1 MB。大对象、深嵌套、大量 fd 对象都会让一次事务超出预算，正确做法是分批或用 fd、文件传正文。",
      },
      {
        q: "为什么 Parcel 不适合做持久化？",
        level: "系统",
        a: "Parcel 的布局与平台实现、版本、位数相关，没有稳定的格式约定，跨版本读取可能直接错位。持久化要用可演进的自描述格式，如 JSON 或 Proto，并在读取时做校验与迁移。",
      },
    ],
    quiz: [
      {
        q: "Parcel 读取时最需要保证的是什么？",
        options: [
          "字段名一致",
          "读写顺序与类型严格镜像",
          "两边使用同一个 ClassLoader",
          "字段都实现 Serializable",
        ],
        answer: 1,
        explanation:
          "Parcel 没有字段名与类型标记，只按偏移读取，顺序或类型不一致就会错位，且通常不报错。",
      },
      {
        q: "Bundle 什么时候触发 unparcel？",
        options: [
          "构造时立即执行",
          "第一次调用 get 系列方法时",
          "跨进程传递时",
          "只在调用 size 方法时",
        ],
        answer: 1,
        explanation:
          "Bundle 内部持有 Parcel，第一次读取才解析整块数据并建立映射，这也让单个坏字段能拖垮整个 Bundle。",
      },
      {
        q: "给已有 Parcelable 增加字段，正确做法是？",
        options: [
          "插在第一个字段之前",
          "追加在末尾，并用版本号控制读取",
          "直接替换一个不用的字段",
          "改成 Serializable 即可",
        ],
        answer: 1,
        explanation:
          "插在中间会让后续字段全部错位；追加加版本号判断，才能在灰度混跑时同时兼容新老数据。",
      },
    ],
  },
  {
    id: "ipc-pendingintent",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 12,
    title: "PendingIntent：把身份借出去之后",
    subtitle: "它是令牌不是快捷方式：谁持有，谁就能用创建者的权限触发一次操作。",
    minutes: 44,
    difficulty: 3,
    tags: ["PendingIntent", "FLAG_IMMUTABLE", "通知", "AlarmManager", "安全"],
    keyPoints: [
      "PendingIntent 是「以创建者身份执行」的令牌，持有者不需要任何权限就能让系统代它启动组件、发送广播。",
      "FLAG_IMMUTABLE 让接收方无法改写 Intent 的 extras 与 data；可变令牌必须由接收端用 fillIn 后再校验关键字段。",
      "相等性由操作类型、Intent 的 filterEquals、请求码与 flags 共同决定，extras 不参与比较，不同 extras 会复用同一个令牌。",
      "创建时必须显式指定组件或包名，隐式 Intent 在 Android 12 起不被接受，也容易被同 action 的应用接走。",
      "令牌由系统长期持有，cancel 要与创建成对出现，尤其登出时；令牌里不要放时效性强的数据。",
    ],
    sections: [
      {
        type: "p",
        text: "PendingIntent 的名字容易让人以为它只是延迟执行的 Intent，其实它是一个令牌：你把自己的 uid 与权限打包进去，交给系统保管，任何持有者都能让系统以你的身份执行一次操作。通知的点击、闹钟的触发、桌面小组件的刷新，走的都是这条路径。令牌模型带来两个后果。第一，谁拿到谁就能用，不需要任何权限，所以一旦泄漏，等于把身份借了出去。第二，令牌内容可以被设计成可改的，调用方只要 fillIn 几个 extras 就能改变行为，服务端如果直接信任这些字段，等于开放了一个可以自由填写的参数入口。Android 12 把可变性变成必填项，正是为了让这两件事在代码里显式可见。很多团队把这块当成通知栏的细节，直到某次安全扫描报出可变令牌提权，才发现整条链路都建立在默认值上。",
      },
      {
        type: "h",
        text: "令牌模型：身份、权限与可改性",
      },
      {
        type: "p",
        text: "创建 PendingIntent 时，系统记录三类东西：发起者的 uid 与包名、目标操作的描述（启动哪个组件、发送什么广播）、一组 flag。之后无论是通知栏、AlarmManager 还是别的应用调用 send，系统都用记录下来的身份执行，而不是用当前调用者的身份。所以一个没有后台启动权限的应用，只要拿到了指向你 Activity 的 PendingIntent，就能借你的身份把界面拉起来。这也是 Android 12 之后隐式 Intent 在 PendingIntent 里被直接拒绝的原因：没有明确组件，接收方可以替换目标，令牌就变成了万能钥匙。判断一个令牌是否危险，先看它的目标是否唯一确定，再看它携带的 extras 能否左右执行结果；两者只要有一个可控，令牌就不该被不可信组件持有。",
      },
      {
        type: "p",
        text: "可变性是另一个维度。FLAG_IMMUTABLE 表示接收方不能修改令牌里的 Intent，只能原样触发；FLAG_MUTABLE 则允许接收方通过 fillIn 补充 extras。后者的本意是给系统组件留出填充占位符的空间，比如通知里的回复动作需要填入用户输入。但可变令牌一旦被不可信的中间人拿到，就可以改写 extras、替换 data，甚至把目标指向别处。规则很简单：不需要改写就用 immutable；确实需要改写，就只在 extras 上开放，并在接收端把关键字段重新校验一遍。判断可变性是否必要，还可以问一句：如果接收方完全不加 extras，这个功能还能不能正常工作。还有一个常被忽略的细节：可变性是创建时决定的属性，不是发送时的参数，拿到令牌的人无法把它改回不可变，所以创建点就是唯一的防线。",
      },
      {
        type: "code",
        title: "显式组件加不可变令牌",
        language: "java",
        code: "Intent intent = new Intent(context, PlayerActivity.class);\nintent.setAction(ACTION_OPEN_PLAYER);\nintent.putExtra(EXTRA_TRACK_ID, trackId);\nintent.setPackage(context.getPackageName()); // 显式限定包名\n\nPendingIntent pi = PendingIntent.getActivity(\n        context,\n        requestCode,                 // 请求码参与相等性判断\n        intent,\n        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);\n\nNotification notification = new Notification.Builder(context, CHANNEL_ID)\n        .setContentTitle(title)\n        .setContentIntent(pi)\n        .setAutoCancel(true)\n        .build();",
      },
      {
        type: "h",
        text: "相等性与覆盖：extras 不参与比较",
      },
      {
        type: "p",
        text: "PendingIntent 的相等性不看 extras。系统比较的是操作类型（Activity、Service、Broadcast）、Intent 的 filterEquals 结果（action、data、type、class、categories）、请求码与 flags。这意味着同一个组件、同一个 action，即使 extras 里的曲目 id 完全不同，也会被视为同一个令牌：后创建的那次要么复用旧令牌并保留旧 extras，要么用 FLAG_UPDATE_CURRENT 覆盖旧 extras，要么用 FLAG_CANCEL_CURRENT 取消旧令牌再新建。如果业务上需要同时存在多个通知、每个对应不同内容，就必须让请求码或 data 参与区分，否则会出现点第二首歌却打开第一首的经典 bug。排查这类问题时，先把每个令牌的操作类型、组件、请求码与 flags 打出来，再对比 extras，就能看出到底是谁复用了谁。令牌的调试信息里通常还带着创建者的包名，跨应用排查时这份信息比调用栈更有用。",
      },
      {
        type: "table",
        headers: ["flag", "语义", "风险或代价"],
        rows: [
          ["FLAG_IMMUTABLE", "接收方不能改写 Intent", "需要占位符填充的场景无法使用"],
          ["FLAG_MUTABLE", "允许 fillIn 补充字段", "不可信持有者可改写 extras 与 data"],
          ["FLAG_UPDATE_CURRENT", "复用令牌并覆盖 extras", "旧持有者看到新内容，可能错配"],
          ["FLAG_CANCEL_CURRENT", "取消旧令牌再新建", "旧持有者 send 失败，需要处理空值"],
          ["FLAG_ONE_SHOT", "只能发送一次", "重复触发要重新创建令牌"],
          ["FLAG_NO_CREATE", "只查询已存在的令牌", "返回 null 时空指针，必须判空"],
        ],
      },
      {
        type: "p",
        text: "Android 12 起，创建 PendingIntent 必须显式指定可变性，否则直接抛 IllegalArgumentException；同时隐式 Intent 不再被接受。这两条把过去能跑就行的写法全部暴露出来：老代码里 FLAG_UPDATE_CURRENT 单独使用的地方要补 mutability，用 action 字符串构造 Intent 的地方要改成显式组件或 setPackage。迁移时还有一个隐性依赖：某些系统组件要求可变令牌才能填充内容，改成 immutable 会让功能静默失效，所以不能无脑批量替换，要按调用点确认到底谁来 fillIn。迁移之后要回归真实链路：通知点开是否进了正确页面、闹钟是否还会响、小组件是否还能刷新，这三条覆盖了绝大多数调用点。",
      },
      {
        type: "h",
        text: "生命周期与迁移",
      },
      {
        type: "p",
        text: "生命周期同样要管。PendingIntent 由系统持有，不会因为创建它的页面销毁而消失；持有者可能在你退出之后很久才触发它。因此令牌里不应该放时效性强的数据，比如一次性验证码或临时文件路径，正确做法是放一个稳定的 id，让接收方重新拉取。cancel 要与创建成对出现，尤其在用户登出时；否则残留的令牌可能在下一个账号登录后仍然可用，把上一个账号的上下文带进来。令牌还有一个隐性的版本问题：应用升级后 Intent 的 action 改名，老令牌仍指向旧 action，接收方要能兼容一段时间的旧值。判断令牌是否该被回收，看它绑定的业务对象是否还存在；对象没了、令牌还在，就是一次潜在的身份残留。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "可变令牌不是兼容开关",
        text: "把 FLAG_MUTABLE 当成「先让功能跑起来」的默认值，等于把一个可以改写参数的身份令牌交给了所有拿到它的人。判断标准只有一个：接收方是否真的需要在触发时补充字段。不需要就 immutable；需要就只在 extras 上开放，并在接收端把 action、组件、关键字段全部校验一遍。",
      },
    ],
    interview: [
      {
        q: "PendingIntent 与普通 Intent 的本质区别是什么？",
        level: "高频",
        a: "普通 Intent 只是描述一次操作的参数，由调用者自己用当前身份执行；PendingIntent 是系统保管的令牌，记录了创建者的身份与权限，任何持有者都能让系统以创建者的身份执行。",
      },
      {
        q: "FLAG_IMMUTABLE 与 FLAG_MUTABLE 怎么选？",
        level: "高频",
        a: "接收方不需要改写 Intent 就用 immutable；确实需要 fillIn 占位符时用 mutable，并在接收端重新校验 action、组件与关键 extras。Android 12 起必须显式指定，没有默认值。",
      },
      {
        q: "为什么 extras 不同的两个 PendingIntent 会被认为是同一个？",
        level: "进阶",
        a: "相等性只比较操作类型、filterEquals、请求码与 flags，extras 不参与；所以旧令牌会被复用或覆盖，表现为点击后打开错误的内容。需要区分时，让请求码或 data 参与构成。",
      },
      {
        q: "Android 12 对 PendingIntent 有哪些强制要求？",
        level: "进阶",
        a: "创建时必须显式指定 mutability，否则抛 IllegalArgumentException；隐式 Intent 会被拒绝，必须指定组件或包名。迁移时要按调用点确认谁负责 fillIn，避免改成 immutable 后功能静默失效。",
      },
      {
        q: "PendingIntent 泄漏会造成什么后果，怎么防？",
        level: "系统",
        a: "持有者可以借创建者的身份启动组件或发广播，绕过后台启动与权限限制；若令牌可变，还能改写参数。防护是显式组件、默认 immutable、关键字段二次校验，并在登出等场景成对 cancel。",
      },
      {
        q: "设计通知栏的多任务播放控制，如何避免令牌错配？",
        level: "系统",
        a: "每个任务用独立的请求码或 data 构成不同令牌，令牌里只放稳定的任务 id，不放瞬时状态；更新通知时用同一个令牌并刷新 extras，任务结束时 cancel；接收端按 id 重新查询状态，而不是信任 extras 里的快照。",
      },
    ],
    quiz: [
      {
        q: "PendingIntent 执行时使用谁的身份？",
        options: ["当前调用 send 的应用", "创建 PendingIntent 的应用", "系统进程", "目标组件的进程"],
        answer: 1,
        explanation:
          "系统记录的是创建者的 uid 与权限，之后无论谁触发都用这份身份执行，这正是令牌模型的含义。",
      },
      {
        q: "下面哪一项不参与 PendingIntent 的相等性比较？",
        options: ["操作类型", "请求码", "extras", "Intent 的 action"],
        answer: 2,
        explanation:
          "相等性看操作类型、filterEquals（含 action、data、type、class、categories）、请求码与 flags；extras 被忽略，所以容易复用错令牌。",
      },
      {
        q: "Android 12 起，隐式 Intent 构造 PendingIntent 会怎样？",
        options: [
          "正常创建，只是效率更低",
          "被拒绝，必须显式指定组件或包名",
          "自动加上 FLAG_IMMUTABLE",
          "降级为普通 Intent",
        ],
        answer: 1,
        explanation:
          "隐式 Intent 允许接收方替换目标，等于让令牌可被劫持，所以 12 起直接拒绝，必须显式限定组件或包名。",
      },
    ],
  },
  {
    id: "ipc-aidl-versioning",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 13,
    title: "AIDL 版本化：接口一旦发布就是协议",
    subtitle: "事务码是线上的 ABI，新增只能追加，删除只能靠默认值。",
    minutes: 48,
    difficulty: 3,
    tags: ["AIDL", "stable AIDL", "VintfStability", "版本协商", "兼容性"],
    keyPoints: [
      "AIDL 的方法顺序决定事务码，事务码是跨进程 ABI：插入、删除、重排方法都会让老客户端调到错误的方法。",
      "stable AIDL 用 aidl_api 目录冻结每个版本的接口快照，编译期对比当前接口与最新快照，拒绝破坏性改动。",
      "兼容变更只有一个方向：末尾追加方法与参数、给新参数默认值；删除、改类型、改顺序都要同时升级两端。",
      "stable Parcelable 的字段顺序与类型就是 ABI，不能删字段，只能用默认值填充新增字段。",
      "版本协商靠 getInterfaceVersion 与 getInterfaceHash：按版本降级调用，hash 不匹配说明两端不一致，应拒绝而不是猜。",
    ],
    sections: [
      {
        type: "p",
        text: "AIDL 生成的代码里，每个方法都有一个事务码：第一个方法是一，第二个是二，依次递增。客户端代理在 transact 时把这个数字写进 Parcel，服务端的 Stub 用它 switch 到对应实现。也就是说，方法在接口里的顺序被编译进了二进制协议——它不再是实现细节，而是两端必须共同遵守的 ABI。在同一个 APK 里这从来不是问题，因为两端一起编译；但一旦接口跨分区、跨进程版本、跨独立升级的模块，顺序就变成了契约。系统与 vendor 之间、主应用与插件之间、甚至同一应用的两个进程之间，只要两端不是同一次构建，就必须把如何演进当成设计的一部分。现实中大量接口在第一次发布时没有版本策略，等到需要跨版本才回头补，成本往往是重写一遍协议。",
      },
      {
        type: "h",
        text: "事务码即 ABI",
      },
      {
        type: "p",
        text: "事务码的分配规则很朴素：接口里声明的顺序决定编号，插入一个方法会让它后面的所有方法整体后移。老客户端按旧编号调用，服务端按新编号解释，结果是要么调到了错误的方法，要么参数类型对不上，读到错位的 Parcel。更糟的是这种错误往往不崩溃：方法名对不上，但签名恰好兼容，于是业务逻辑悄悄跑错。AIDL 还写了一个接口描述符字符串，transact 时会校验，但它只保证你调的是这个接口，不保证你调的是这个版本。所以判断兼容性不能靠描述符，只能靠对方法顺序与参数顺序的严格约束。有一个简单的心智模型：把接口当成一张按行编号的表格，任何改动都只能在末尾加行，不能插行、删行或调换行。",
      },
      {
        type: "p",
        text: "兼容变更只有一种方向：在末尾追加。新增方法追加在最后，并给老客户端一个合理的默认行为；新增参数追加在参数列表末尾，服务端按版本号判断是否存在。删除方法、修改参数类型、调整参数顺序、修改返回值语义，都属于不兼容变更。不兼容变更不是不能做，而是必须同时升级两端，并准备好回滚方案——灰度期间新旧两端一定同时存在。这也是为什么接口的第一版就要想清楚：将来可能加什么，比现在需要什么更重要。如果确实需要删除，正确做法是保留方法并让它返回失败，或者在新接口里彻底不暴露，而不是从文件里抹掉。",
      },
      {
        type: "code",
        title: "冻结快照与 CI 校验",
        language: "bash",
        code: "aidl_api/player/\n  current/      # 开发中的接口\n  1/            # 已冻结的 v1 快照\n  2/            # 已冻结的 v2 快照\n\n# 发布新版本：把 current 快照成递增编号，之后不再修改\ncp -r aidl_api/player/current aidl_api/player/3\n\n# CI 中确认冻结快照没有被篡改\ngit diff --exit-code -- aidl_api/",
      },
      {
        type: "h",
        text: "冻结快照与版本协商",
      },
      {
        type: "p",
        text: "stable AIDL 用冻结快照解决谁说了算的问题。每个发布过的版本在 aidl_api 下留一份不可修改的副本，编译时当前接口必须与最新快照兼容，CI 会对比差异并拒绝破坏性改动。运行时再配一层协商：接口暴露 getInterfaceVersion 与 getInterfaceHash，客户端拿到代理后先问版本，按版本决定调用哪些方法；hash 不匹配说明两端接口不是一份东西，应当拒绝而不是猜。这两层缺一不可：冻结快照保证不能偷偷改，版本协商保证改了之后两端还能说话。只做前者，运行期仍可能调到不存在的方法；只做后者，版本号本身就是可以随便写的数字。冻结快照还有一个副作用：它把接口评审从看代码变成看 diff，任何一行变化都会在 CI 里显形。维护成本主要不在写接口，而在每次发布前确认快照目录没有被顺手改掉。",
      },
      {
        type: "table",
        headers: ["变更", "兼容性", "正确做法"],
        rows: [
          ["末尾新增方法", "兼容", "给老客户端默认实现或返回失败码"],
          ["末尾新增参数", "兼容", "新参数给默认值，按版本判断是否读取"],
          ["删除方法或参数", "不兼容", "保留并标记废弃，等老版本退场"],
          ["修改参数类型", "不兼容", "新增方法承载新类型，双写过渡"],
          ["调整方法顺序", "不兼容", "永远不要做，事务码会整体错位"],
          ["Parcelable 末尾新增字段", "兼容", "追加在末尾，按版本号决定是否读取"],
        ],
      },
      {
        type: "p",
        text: "版本协商的粒度要设计。整包一个版本号最简单，但任何小改动都会让所有客户端走降级分支；按接口一个版本号更精细，代价是维护成本。无论哪种，客户端都必须能处理服务端版本比我低和服务端版本比我高两种情况：前者调用旧方法，后者使用新能力前先探测。不要在客户端硬编码到具体方法的版本判断，把差异收敛到一个适配层，接口升级时才只需要改一处。适配层还要处理新客户端连老服务的路径：不能假设新方法一定存在，调用失败要能回退到旧能力。这条路径最容易被漏测，因为开发机上两端永远是最新版本。",
      },
      {
        type: "h",
        text: "跨分区升级",
      },
      {
        type: "p",
        text: "系统与 vendor 的接口要额外加 VintfStability，让接口进入兼容性矩阵，由框架校验两端声明的版本范围。这类接口的演进节奏和普通应用完全不同：vendor 镜像可能几年不更新，system 却每个季度升级，所以只能做加法，且新能力必须有可探测的降级路径。评审这类接口时，重点不是代码写得好不好，而是一个三年前的 vendor 镜像调用它会发生什么。答案必须是不崩、不静默错、能明确报错，并在日志里留下足够的版本信息。日志带上接口名、版本、hash 与调用方 uid，定位跨分区问题时能省掉大量猜测。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "接口一旦发布就是协议",
        text: "AIDL 不是内部函数声明，而是跨进程、跨版本、跨分区的协议。改一个参数顺序在本地编译期毫无感觉，在灰度现场就是一批设备的必现崩溃。把 aidl_api 目录纳入代码评审，把版本协商写进接口的第一版，是成本最低的防线。",
      },
    ],
    interview: [
      {
        q: "AIDL 的事务码是怎么分配的，为什么不能改方法顺序？",
        level: "高频",
        a: "按接口中声明顺序从 FIRST_CALL_TRANSACTION 开始递增。改顺序会让事务码整体错位，老客户端按旧码调用会落到别的方法上，而且类型可能恰好兼容，错误不会显式暴露。",
      },
      {
        q: "stable AIDL 的冻结快照解决什么问题？",
        level: "高频",
        a: "每个发布版本在 aidl_api 下留一份不可修改的副本，编译期与 CI 对比当前接口，任何破坏性改动都会被拒绝；它保证已发布的 ABI 不会被偷偷修改。",
      },
      {
        q: "哪些变更是兼容的，哪些不是？",
        level: "进阶",
        a: "末尾追加方法或参数、给新参数默认值属于兼容；删除方法或参数、修改类型、调整顺序、改变返回值语义都不兼容，必须两端同时升级并准备回滚。",
      },
      {
        q: "为什么只有版本号不够，还需要接口 hash？",
        level: "进阶",
        a: "版本号是人维护的，可能漏改或误写；hash 由接口内容算出，能发现两端其实不是同一份接口。版本号用于功能降级，hash 用于一致性校验，两者职责不同。",
      },
      {
        q: "跨分区接口为什么要加 VintfStability？",
        level: "系统",
        a: "它让接口进入兼容性矩阵，由框架校验 system 与 vendor 声明的版本范围，防止一侧升级后另一侧无法通信；同时强制接口只能做加法演进。",
      },
      {
        q: "设计一个需要长期演进的跨进程接口，你会怎么规划第一版？",
        level: "系统",
        a: "先定版本协商与 hash 校验，所有方法按稳定顺序排列并预留扩展位；参数一律以可追加的方式组织，避免裸数组；把不兼容能力做成独立接口；第一版就接入冻结快照与 CI 检查。",
      },
    ],
    quiz: [
      {
        q: "在 AIDL 接口中间插入一个新方法，后果是？",
        options: [
          "完全兼容，客户端会自动适配",
          "后续方法的事务码整体后移，老客户端可能调错方法",
          "编译期直接报错",
          "只有新客户端受影响",
        ],
        answer: 1,
        explanation:
          "事务码按声明顺序递增，插入会让后面方法整体后移；老客户端按旧码调用，落到错误方法上且不一定崩。",
      },
      {
        q: "getInterfaceHash 的主要作用是？",
        options: [
          "加速序列化",
          "校验两端接口内容是否一致",
          "替代版本号",
          "决定 binder 线程数",
        ],
        answer: 1,
        explanation:
          "hash 由接口内容计算，能发现版本号相同但接口不同的情况，用于一致性校验而非功能降级。",
      },
      {
        q: "stable Parcelable 中删除一个字段会怎样？",
        options: [
          "兼容，读取时自动跳过",
          "不兼容，字段顺序即 ABI，会错位",
          "只影响写入方",
          "自动补默认值",
        ],
        answer: 1,
        explanation:
          "字段顺序与类型就是 ABI，删除会让后续字段错位；只能保留字段并用默认值填充新增字段。",
      },
    ],
  },
  {
    id: "ipc-binder-fd",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 14,
    title: "fd 与共享内存：绕开 1 MB 的那条路",
    subtitle: "事务里传的是句柄不是数据；生命周期由引用计数决定，不归任何一方独占。",
    minutes: 46,
    difficulty: 3,
    tags: ["binder", "fd", "ashmem", "SharedMemory", "ParcelFileDescriptor"],
    keyPoints: [
      "binder 事务可以携带 fd，驱动在目标进程复制出新的描述符，指向同一个内核 file；这是传共享内存的标准方式。",
      "fd 是进程内的编号，不能把数字塞进 Parcel 传递；必须用 ParcelFileDescriptor 或 writeFileDescriptor 让驱动做转换。",
      "生命周期由引用计数决定，任一方 close 只减计数；但发送方 unmap 或截断共享内存会让接收方收到 SIGBUS。",
      "共享内存没有消息边界，写者与读者之间的可见性、锁、映射大小变更都要自己约定。",
      "fd 泄漏比内存泄漏更难查：/proc/pid/fd 的条目数、fdsan 的所有权校验、跨进程重复 close 都会留下长期句柄。",
    ],
    sections: [
      {
        type: "p",
        text: "binder 事务有一个硬上限：每个进程约 1 MB 的映射区，所有并发事务共享。传一张原图、一段音频、一帧相机数据，都会瞬间撞上这个限制。绕开它的办法不是把数据切得更碎，而是换一种传输物：事务里传文件描述符，让两个进程持有同一个文件对象的句柄，数据本身只留在页缓存里。这条路上有三个容易踩空的地方：fd 在 Parcel 里不是数字而是句柄，驱动会在目标进程复制一份；生命周期由引用计数决定，谁先 close 都不会立刻让对方失效；共享内存没有消息边界，读写同步要自己做。理解这三点，才能判断什么时候该用 fd，什么时候该老老实实分批。这个预算是进程级的而不是单次调用级的，所以并发的大事务比单个大事务更容易触发异常。",
      },
      {
        type: "h",
        text: "句柄怎么过河",
      },
      {
        type: "p",
        text: "进程里的 fd 只是一个整数下标，指向本进程的文件表项；把数字写进 Parcel 传过去，对方拿到的下标可能指向完全不同的文件。正确做法是用 ParcelFileDescriptor 或 writeFileDescriptor，让 binder 驱动识别这是一个文件对象，并在目标进程复制出新的 fd，指向同一个内核 file。发送方之后 close 自己的那份，接收方手里的仍然有效，因为内核的引用计数还没归零。这也解释了为什么 fd 可以跨进程传递却不能保存数字：句柄的有效性绑定在进程的文件表上，进程一死，表项随之消失。一个反例是直接在两个应用之间传 Bitmap：它会被序列化成字节数组，两份拷贝两份内存，而传 fd 只需要一个句柄。",
      },
      {
        type: "p",
        text: "文件对象可以是普通文件、pipe、socket、ashmem 或 memfd。普通文件适合传路径已知的大对象，接收方 mmap 后按需读；pipe 适合流式传输，但没有随机访问；ashmem 与 memfd 适合共享一块匿名内存，接收方 mmap 后直接读写，省掉一次用户态拷贝。这些方式的共同点是数据不在 binder 缓冲区里，1 MB 的限制只作用于事务头与句柄本身。选择时先问数据是一次性的还是持续流：一次性用文件，持续流用 pipe，双向共享用匿名内存。pipe 的容量有限，写满之后写端会阻塞；把 pipe 当消息队列用，必须有持续消费的线程，否则发送方会被反压拖住。",
      },
      {
        type: "code",
        title: "用 pipe 把读端交给对端",
        language: "java",
        code: "// 创建管道：读端交给客户端，写端留在服务端\nParcelFileDescriptor[] pipe = ParcelFileDescriptor.createPipe();\nParcelFileDescriptor readEnd = pipe[0];\nParcelFileDescriptor writeEnd = pipe[1];\n\nParcel reply = Parcel.obtain();\ntry {\n    // 写入 Parcel 时内部会 dup，事务时驱动再复制到对端\n    readEnd.writeToParcel(reply, 0);\n    reply.setDataPosition(0);\n    // 把 reply 交给 binder 作为返回值\n} finally {\n    reply.recycle();\n    readEnd.close(); // 本地这份可以关，对端的 fd 不受影响\n}\n// writeEnd 继续写数据，结束后单独 close",
      },
      {
        type: "h",
        text: "共享内存与同步",
      },
      {
        type: "p",
        text: "共享内存省掉了拷贝，也省掉了消息边界。两个进程 mmap 同一块页之后，谁写哪一段、什么时候写完、对方怎么知道写完了，全靠自己约定。常见做法是用一个头部结构存放状态与长度，配合内存屏障或原子变量；更简单的是用 pipe 传一条写好了的通知，把数据面与控制面分开。另一个坑是映射大小：ashmem 可以在使用中调整大小，但对方的映射不会自动跟着变，需要重新 mmap 或者事先约定固定上限。用封装好的共享内存类时记得设置保护位，写端可写、读端只读，避免误写导致对端读到半成品。同步的细节决定成败：只用共享内存不加通知，接收方只能轮询，延迟与 CPU 都不好看；只用通知不加屏障，又可能读到旧数据。控制面与数据面各司其职，是这类方案最稳的形态。",
      },
      {
        type: "table",
        headers: ["传输方式", "拷贝次数", "大小约束", "适用场景"],
        rows: [
          ["Parcel 内联字节数组", "一次到驱动，一次到对端", "整个进程约 1 MB", "小对象、控制消息、配置"],
          ["普通文件加 fd", "零次，走页缓存", "受磁盘与配额限制", "大图、日志、导出文件"],
          ["pipe 加 fd", "一次内核拷贝", "受管道缓冲与消费速度限制", "流式数据、增量结果"],
          ["ashmem 或 memfd", "零次", "受内存与映射大小限制", "音视频帧、共享缓存、大 buffer"],
          ["socket 或 vsock", "一次内核拷贝", "受带宽与缓冲限制", "跨进程流、双向通道"],
        ],
      },
      {
        type: "p",
        text: "生命周期比内存更需要小心。fd 的关闭是引用计数语义，任一方 close 只是减一，不会立刻让对方失效；但接收方 mmap 之后，如果发送方把整块内存 unmap 或截断，接收方可能收到 SIGBUS。反过来，接收方忘记 close 会让文件对象一直活着，磁盘上的临时文件删不掉，匿名内存也回收不了。跨进程传 fd 的代码里，close 的所有权必须在注释里写清楚：谁负责关、异常路径关不关、关几次算错。这些约定写下来，比事后看日志猜要便宜得多。还有一种常见错误是双重关闭：发送方把 fd 写进 Parcel 之后又 close，接收方也 close 自己那份，看似各关各的，但中间只要有 Java 包装重复持有，fdsan 就会在第二次关闭时 abort。",
      },
      {
        type: "h",
        text: "泄漏与取证",
      },
      {
        type: "p",
        text: "fd 泄漏比内存泄漏更难发现，因为它在 Java 堆上看不见。排查第一步是数：进入 /proc/<pid>/fd 看条目数，配合 ls -l 看指向；数量随页面打开线性增长的进程基本可以确定有问题。第二步是看所有权：Android 的 fdsan 会在 close 一个不属于自己的 fd 时直接 abort，堆栈会指出重复关闭的位置；这类崩溃看着吓人，其实是帮你定位泄漏的好线索。第三步是看跨进程路径：A 把 fd 传给 B 之后，两边的引用计数各自独立，任何一边漏关都会让文件对象延长一个生命周期。取证之外，预防更便宜：把创建与关闭收敛到少数几个工具方法里，用 try-with-resources 管住异常路径，在接口文档里写清所有权。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "fd 不是数据，是句柄",
        text: "把 fd 当整数存进数据库、日志或偏好设置，是最常见的错误：数字在另一个进程或下一次启动后毫无意义，甚至可能指向一个无关的文件，close 掉就是灾难。跨进程只传 ParcelFileDescriptor，进程内只传 FileDescriptor 对象，永远不要传 int。",
      },
    ],
    interview: [
      {
        q: "binder 事务能传 fd 吗，传的是什么？",
        level: "高频",
        a: "能。事务里传的是文件对象，驱动在目标进程复制出新的描述符指向同一个 file，数据本身不进 binder 缓冲区。因此大对象可以绕开 1 MB 限制，代价是同步与生命周期要自己管。",
      },
      {
        q: "为什么不能把 fd 的整数值写进 Parcel？",
        level: "高频",
        a: "fd 是进程内文件表的下标，同一个数字在另一个进程里指向不同的文件，甚至可能无效。必须用 ParcelFileDescriptor 或 writeFileDescriptor，由驱动完成跨进程复制。",
      },
      {
        q: "发送方 close 了 fd，接收方还能用吗？",
        level: "进阶",
        a: "能。close 是引用计数减一，只要接收方那份还在，文件对象就活着。反过来，如果发送方 unmap 或截断共享内存，接收方可能收到 SIGBUS，这属于生命周期约定问题而不是 fd 本身失效。",
      },
      {
        q: "共享内存省略了拷贝，代价是什么？",
        level: "进阶",
        a: "没有消息边界与就绪通知，写者与读者之间要自己约定状态、长度与内存可见性；映射大小变化也不会通知对端。常见做法是数据面用共享内存、控制面用 pipe 或 binder 消息。",
      },
      {
        q: "怎么排查一个进程的 fd 泄漏？",
        level: "系统",
        a: "先看 /proc/pid/fd 的条目数与指向，确认是否随业务线性增长；再看 fdsan 的 abort 堆栈，定位重复 close 或所有权错误；最后梳理跨进程传递路径，确认两边的 close 责任划分。",
      },
      {
        q: "设计一个跨进程传大图的方案，你会怎么选？",
        level: "系统",
        a: "优先只传描述符与元数据，让接收方按需 mmap 或解码；需要零拷贝时用 ashmem 或 GraphicBuffer 并明确同步协议；同时约定 close 与释放的责任、异常路径的清理，并给大小与并发设上限。",
      },
    ],
    quiz: [
      {
        q: "binder 事务中传递 fd 时，驱动做了什么？",
        options: [
          "把 fd 的数字原样复制到对端",
          "在目标进程复制出新的描述符，指向同一个 file",
          "把文件内容拷进 binder 缓冲区",
          "只传递文件路径",
        ],
        answer: 1,
        explanation:
          "驱动识别文件对象并在目标进程建立新的描述符，指向同一个内核 file；数据不经过 binder 缓冲区。",
      },
      {
        q: "共享内存方案最大的额外成本是？",
        options: ["序列化开销", "同步与生命周期管理", "权限申请", "线程池扩容"],
        answer: 1,
        explanation:
          "省掉的是拷贝，新增的是读写同步、映射大小变化与 close 责任划分，这些都需要自己约定。",
      },
      {
        q: "fdsan 检测到什么情况会直接 abort？",
        options: [
          "fd 数量过多",
          "close 一个不属于自己的 fd",
          "跨进程传递 fd",
          "fd 指向普通文件",
        ],
        answer: 1,
        explanation:
          "fdsan 记录 fd 的所有权，重复关闭或关闭他人 fd 会触发 abort，堆栈能帮助定位泄漏与误关。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_IPC_A_CHECKS = {
  "ipc-binder-death": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "为什么服务进程仍然活着，客户端也可能收到 binderDied？",
      options: [
        "驱动只在进程退出时才发通知",
        "通知挂在节点上，服务端移除该节点同样会触发",
        "客户端注销死亡接收者时会被动收到一次",
        "binder 线程池回收代理时会补发通知",
      ],
      answer: 1,
      explanation:
        "死亡通知的粒度是节点，节点最后一个引用释放就触发；服务端主动移除子服务、换掉 Binder 实例都会让节点消失，而进程不受影响。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "服务重新注册同名服务后，旧代理仍然抛 DeadObjectException，根因是？",
      options: [
        "代理里的 handle 指向已销毁的节点，不会自动重定向",
        "客户端没有重新 linkToDeath",
        "服务端的 SELinux 规则拒绝了旧代理",
        "AIDL 的事务码在重启后发生变化",
      ],
      answer: 0,
      explanation:
        "句柄绑定的是节点而不是名字，旧节点销毁后代理永久失效；必须重新 getService 或重新 bind 才能拿到指向新节点的代理。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "调用 linkToDeath 时对端节点已经死亡，会发生什么？",
      options: [
        "回调立刻在调用线程触发",
        "直接抛 DeadObjectException",
        "注册成功，下一次调用才失败",
        "返回 false 而不抛异常",
      ],
      answer: 1,
      explanation:
        "注册前节点已死会同步抛 DeadObjectException；只有注册成功之后才死亡，才会走异步回调这条路径。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "在 binderDied 回调里同步调用同一个服务，最可能的结果是？",
      options: [
        "调用被自动排队，稍后执行",
        "占住 binder 线程，与服务端形成等待环",
        "触发一次新的死亡通知",
        "回调线程被自动切换到主线程",
      ],
      answer: 1,
      explanation:
        "回调跑在 binder 线程上，同步调用会一直占着它；若对端也在等你的锁或回调，环就形成了。正确做法是把重连投递出去。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "服务崩溃重启后客户端立刻重连成功，但用户看到播放进度归零。最可能的原因是？",
      options: [
        "重连只恢复了连接，没有恢复业务状态",
        "新代理的接口版本变低了",
        "死亡通知被重复投递了两次",
        "重连时忘记调用 linkToDeath",
      ],
      answer: 0,
      explanation:
        "重连拿到的是新实例，服务端不记得旧会话；数据源、进度、任务 id 都要由客户端重新设置，否则表现就是状态归零。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "某应用在 binderDied 里直接重连并同步拉取全量数据，线上出现卡顿与偶发死锁；另一处把旧代理缓存起来等它恢复，调用持续失败。最合理的修复组合是？",
      options: [
        "回调改为投递任务，死亡后丢弃旧代理并重新获取",
        "调大 binder 线程池上限，其余保持不变",
        "把 linkToDeath 换成定时轮询探活",
        "回调里加 try-catch，继续复用旧代理",
      ],
      answer: 0,
      explanation:
        "回调线程不能被占，旧代理也不会复活；投递任务解决阻塞，重新获取代理解决持续失败，两者缺一不可。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "服务进程因崩溃循环被反复杀死，客户端每收到通知就立即重连，system_server 出现绑定风暴。最佳处置是？",
      options: [
        "指数退避加抖动，连续失败后降级并向用户暴露状态",
        "去掉死亡通知，改为每分钟轮询一次",
        "提高重连优先级，抢占 CPU 尽快恢复",
        "缓存旧代理，等进程恢复后直接复用",
      ],
      answer: 0,
      explanation:
        "崩溃循环里立即重连只会放大负载；退避收敛重试频率，降级让用户可感知，缓存旧代理则根本无效。",
    },
  ],
  "ipc-binder-permission": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "客户端在 AIDL 参数里传了一个 uid，服务端应该怎么处理？",
      options: [
        "直接使用该 uid 做授权判断",
        "以 Binder.getCallingUid 为准，参数只作辅助校验",
        "取参数与 calling uid 中较大的一个",
        "要求客户端再传一次签名摘要",
      ],
      answer: 1,
      explanation:
        "参数可以被任意填写，驱动写入的 calling uid 才是真实发送方；参数只能在已知转发链路的场景里作为辅助信息。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "对内部系统服务而言，enforceCallingPermission 相比 checkCallingPermission 的关键差别是？",
      options: [
        "不会抛异常，失败时返回 false",
        "失败即抛 SecurityException，不会继续执行",
        "可以自动替调用方申请权限",
        "支持跨用户校验",
      ],
      answer: 1,
      explanation:
        "前者是失败即拒的硬校验，适合必须拦截的入口；后者返回布尔值，需要自己写拒绝分支，漏判就会继续往下执行。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "restoreCallingIdentity 没有放在 finally 里，最严重的后果是？",
      options: [
        "当前线程永久带着服务身份处理后续请求",
        "整个进程立刻重启",
        "代理对象立即失效",
        "权限被系统自动降级",
      ],
      answer: 0,
      explanation:
        "身份是线程级的，异常路径漏掉还原，这条 binder 线程之后处理的请求都会以服务身份运行，权限判断全部失真。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "服务端把请求转发给第三方进程后，第三方读到的 calling uid 是？",
      options: ["原始调用者", "服务端进程", "系统 uid", "无法读取"],
      answer: 1,
      explanation:
        "每次事务记录当前发送者，转发后身份就是中间进程；要追溯原始调用者必须显式传参或使用 attribution 链路。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "把 uid 存进数据库当作长期授权凭证，主要风险是？",
      options: [
        "uid 会随应用升级而变化",
        "uid 可能被复用或共享，之后指向别的应用",
        "uid 不能跨进程读取",
        "uid 会在设备重启后重置",
      ],
      answer: 1,
      explanation:
        "pid 会被复用、uid 可被共享或按用户分配，跨会话的授权必须绑定包名、签名或服务端会话，而不是一个整数。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "系统服务在 clearCallingIdentity 的窗口里回调了客户端，客户端又反向调用该服务，可能发生什么？",
      options: [
        "客户端看到的调用者是系统，授权判断失真，还可能形成等待环",
        "回调会被系统自动拒绝",
        "身份切换对回调不生效，没有影响",
        "只有 AppOps 校验会失效",
      ],
      answer: 0,
      explanation:
        "切身份后所有基于 calling uid 的判断都认为调用者是系统，窗口里的回调会把这种身份带出去；同时双向调用可能形成等待环。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "第三方通过绑定调用你的导出服务，服务内部把 uid 当账号用，后来发现不同用户的数据串了。根因与修复是？",
      options: [
        "多用户下 uid 按用户分配，应改为绑定包名与登录态",
        "binder 事务在跨用户时丢失了 uid",
        "服务端没有调用 linkToDeath",
        "Parcel 错位导致 uid 读错",
      ],
      answer: 0,
      explanation:
        "uid 是 Linux 用户标识，不区分业务账号，也会随用户切换而变化；账号维度必须由业务层绑定包名、签名与登录会话。",
    },
  ],
  "ipc-parcelable": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Parcel 读取错位时，通常的表现是什么？",
      options: [
        "立刻抛 BadParcelableException",
        "读出垃圾值而多数情况不报错",
        "编译期直接失败",
        "binder 自动重传一次",
      ],
      answer: 1,
      explanation:
        "Parcel 没有字段名与类型标记，只按偏移推进；错位后字段值变成垃圾，业务侧表现为偶发异常数据，而不是清晰的崩溃。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "给 Parcelable 新增字段，为什么必须追加在末尾？",
      options: [
        "末尾字段不参与序列化",
        "插在中间会让后续字段整体错位",
        "末尾字段可以不做版本判断",
        "Parcel 只允许在尾部写入",
      ],
      answer: 1,
      explanation:
        "读取按顺序推进，中间插入会让后面所有字段的偏移错位；追加在末尾再配合版本号，才能兼容未升级的一端。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Bundle 第一次调用 get 系列方法时做了什么？",
      options: [
        "把数据复制一份到堆内存",
        "解析整块 Parcel 并建立键值映射",
        "发起一次 binder 调用",
        "校验所有字段的类型是否匹配",
      ],
      answer: 1,
      explanation:
        "惰性解包在第一次读取时把整块数据解析成映射；因此一个字段类型不符就会让整个 Bundle 解析失败。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "跨模块传 Parcelable 时抛 ClassNotFoundException，最可能的原因是？",
      options: [
        "没有设置 ClassLoader，默认加载器看不见目标类",
        "字段数量太多",
        "没有实现 Serializable",
        "Bundle 体积超限",
      ],
      answer: 0,
      explanation:
        "unparcel 需要能加载目标类的 ClassLoader；跨模块或跨进程时默认加载器可能找不到类，需要显式设置。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "从稳定发布的 Parcelable 中删除一个不再使用的字段，会发生什么？",
      options: [
        "兼容，读取端会自动跳过这个字段",
        "不兼容：老版本仍会写它，新版本不读就会整体错位",
        "只影响新版本，老版本不受影响",
        "系统会自动为新老数据补上默认值",
      ],
      answer: 1,
      explanation:
        "字段顺序就是布局，删除会让后续字段偏移错位；正确做法是保留字段并标记废弃，等老版本完全退场后再清理。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "灰度期间新版本多写一个字段，老版本读到后 id 为空、size 为负，但没有崩溃。最合理的修复是？",
      options: [
        "新字段追加在末尾并用版本号控制读取，读取端校验关键字段",
        "回滚所有已升级的客户端",
        "把 Parcelable 改成 Serializable",
        "在读取外面加一层 try-catch",
      ],
      answer: 0,
      explanation:
        "错位不抛异常，try-catch 拦不住；把新字段移到末尾并用版本号判断，再校验关键字段合法性，才能同时兼容新旧数据。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "同一份数据既要跨进程频繁传递，又要落盘缓存，应该怎么设计？",
      options: [
        "统一用 Parcelable 写入文件",
        "跨进程用 Parcelable，落盘用可演进格式并做版本迁移",
        "全部改成 JSON 走 binder",
        "全部改成 Serializable",
      ],
      answer: 1,
      explanation:
        "Parcel 的布局随平台实现变化，不适合持久化；跨进程用手写 Parcelable 保证性能，落盘用自描述、可演进的格式。",
    },
  ],
  "ipc-pendingintent": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把 PendingIntent 交给第三方后，第三方触发它还需要什么权限？",
      options: [
        "需要与创建者相同的权限",
        "不需要额外权限，令牌自带创建者的身份",
        "需要系统签名",
        "每次触发都需要用户授权",
      ],
      answer: 1,
      explanation:
        "系统用创建时记录的身份执行，持有者不需要任何权限；这正是令牌必须当作敏感凭据保管的原因。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "FLAG_IMMUTABLE 的实际效果是什么？",
      options: [
        "令牌只能使用一次",
        "接收方无法改写 Intent 的 extras 与 data",
        "令牌不能跨进程传递",
        "自动取消同请求码的旧令牌",
      ],
      answer: 1,
      explanation:
        "不可变指接收方只能原样触发，不能 fillIn 改写；它与一次性、覆盖、取消是不同维度的 flag。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "两个 PendingIntent 只有 extras 不同，系统会怎么判断？",
      options: [
        "视为两个不同令牌",
        "视为同一个令牌，可能复用旧的或覆盖 extras",
        "直接抛 IllegalArgumentException",
        "随机选择一个返回",
      ],
      answer: 1,
      explanation:
        "相等性看操作类型、filterEquals、请求码与 flags，extras 被忽略；所以只改 extras 会复用同一个令牌。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "FLAG_UPDATE_CURRENT 的语义是？",
      options: [
        "取消旧令牌并新建一个",
        "复用已有令牌并替换其中的 extras",
        "令牌只能发送一次",
        "只查询已存在的令牌，不创建",
      ],
      answer: 1,
      explanation:
        "UPDATE_CURRENT 保留令牌身份、刷新内容；CANCEL_CURRENT 才会让旧持有者失效，NO_CREATE 只查询不创建。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Android 12 起，创建 PendingIntent 必须显式指定什么？",
      options: ["可变性", "请求码", "过期时间", "通知渠道"],
      answer: 0,
      explanation:
        "12 起必须显式声明 FLAG_IMMUTABLE 或 FLAG_MUTABLE，否则抛 IllegalArgumentException；隐式 Intent 同时被拒绝。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "通知栏有多个下载任务，点击后总是打开第一个任务。根因与修复是？",
      options: [
        "extras 不同但请求码与 action 相同，令牌被复用，应让请求码或 data 参与区分",
        "通知渠道的重要性设置错了",
        "没有加 FLAG_ONE_SHOT",
        "没有在退出时 cancel 令牌",
      ],
      answer: 0,
      explanation:
        "相等性不看 extras，多个任务共用一个令牌时后者覆盖前者；让请求码或 data 不同，才能得到多个独立令牌。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "安全扫描报告可变 PendingIntent 可被第三方改写，但业务确实需要接收方填占位符。最佳方案是？",
      options: [
        "改成 immutable，放弃占位符功能",
        "保留可变，但限定显式组件、只开放必要 extras，并在接收端校验关键字段",
        "把组件全部改成不导出",
        "改成普通 Intent 直接启动",
      ],
      answer: 1,
      explanation:
        "可变性不是二选一：限定目标、收窄可改写范围、接收端二次校验，能在保留功能的同时把攻击面压到最小。",
    },
  ],
  "ipc-aidl-versioning": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "AIDL 的事务码由什么决定？",
      options: [
        "方法名的哈希值",
        "方法在接口中的声明顺序",
        "aidl 文件在源码树里的路径",
        "接口的版本号",
      ],
      answer: 1,
      explanation:
        "事务码从 FIRST_CALL_TRANSACTION 起按声明顺序递增，所以顺序就是 ABI，插入或重排都会让编号整体错位。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "在接口中间插入一个新方法后，老客户端最可能遇到什么？",
      options: [
        "编译期就报错",
        "调用落到错误的方法上，或参数读取错位",
        "系统自动降级到旧接口",
        "事务被驱动直接丢弃",
      ],
      answer: 1,
      explanation:
        "老客户端按旧编号调用，服务端按新编号解释，落到错误方法上；签名恰好兼容时不会崩，只会静默跑错。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "冻结快照保存在哪里，作用是什么？",
      options: [
        "aidl_api 下按版本保存，编译期对比以拒绝破坏性改动",
        "build 目录，用于加速编译",
        "git tag，只用于发布记录",
        "文档目录，只有说明作用",
      ],
      answer: 0,
      explanation:
        "每个发布版本在 aidl_api 下留一份不可修改的副本，编译与 CI 会对比当前接口，任何破坏 ABI 的改动都会被拦住。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "下面哪一项属于兼容变更？",
      options: [
        "删除一个已有参数",
        "调整两个方法的先后顺序",
        "在参数列表末尾新增带默认值的参数",
        "把返回值从 int 改成 long",
      ],
      answer: 2,
      explanation:
        "只有末尾追加是兼容的；删除、重排、改类型都会改变二进制布局或事务码，必须两端同时升级。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "getInterfaceVersion 与 getInterfaceHash 的分工是？",
      options: [
        "两者都用于功能降级",
        "版本用于功能降级，hash 用于一致性校验",
        "两者都只用于一致性校验",
        "hash 用于提升序列化性能",
      ],
      answer: 1,
      explanation:
        "版本号是人维护的，用来决定调用哪些能力；hash 由接口内容计算，发现版本号相同但接口不同的情况。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "system 侧给 vendor 接口新增了一个方法，同时调整了原有方法的顺序，老 vendor 镜像升级后调用错乱。问题出在哪？",
      options: [
        "调整顺序破坏了事务码 ABI，新增只能追加在末尾",
        "vendor 没有实现新方法",
        "system 没有调用 getInterfaceHash",
        "vendor 缺少对应权限",
      ],
      answer: 0,
      explanation:
        "新增方法本身兼容，但重排让所有已发布方法的事务码后移；正确做法是把新方法追加到末尾，保留原有顺序。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "新客户端连上三年前的老服务，调用新方法直接抛异常。合理的兼容策略是？",
      options: [
        "先查版本，降级到旧能力并向用户提示",
        "循环重试新方法直到成功",
        "直接崩溃并提示用户升级系统",
        "把新方法改成 oneway 再调用",
      ],
      answer: 0,
      explanation:
        "老服务不可能凭空长出方法；按版本探测降级，才能在新旧混跑期保持可用，oneway 只会把失败变成静默丢失。",
    },
  ],
  "ipc-binder-fd": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "binder 事务里传 fd 时，1 MB 限制作用于什么？",
      options: [
        "整个文件内容",
        "事务头与句柄，数据本身不在缓冲区",
        "接收方的 Java 堆",
        "进程的全部虚拟内存",
      ],
      answer: 1,
      explanation:
        "fd 只是句柄，数据留在页缓存或共享内存里；所以大对象走 fd 可以绕开 1 MB 的事务预算。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把 fd 的整数值写进 Parcel 传过去，会发生什么？",
      options: [
        "正常工作，对方拿到同一个文件",
        "对方拿到的下标可能指向完全不同的文件",
        "驱动会自动识别并转换成句柄",
        "抛 SecurityException",
      ],
      answer: 1,
      explanation:
        "fd 是进程内文件表的下标，同一个数字在另一个进程里含义不同；必须用 ParcelFileDescriptor 让驱动复制。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "发送方 close 自己那份 fd 后，接收方已复制的 fd 会怎样？",
      options: [
        "立即失效",
        "仍然有效，因为引用计数还没归零",
        "自动变成只读",
        "指向 /dev/null",
      ],
      answer: 1,
      explanation:
        "close 是引用计数减一，接收方持有另一份引用；但发送方 unmap 或截断共享内存会让接收方收到 SIGBUS。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "用 ashmem 或 memfd 共享内存时，必须自己实现什么？",
      options: [
        "序列化协议",
        "读写同步与就绪通知",
        "权限申请流程",
        "fd 的跨进程复制",
      ],
      answer: 1,
      explanation:
        "共享内存只提供一块可映射的页，没有消息边界；状态、长度、可见性与就绪通知都要应用自己约定。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "fdsan 触发 abort 通常说明什么？",
      options: [
        "进程内存不足",
        "关闭了不属于自己的 fd，或重复关闭",
        "binder 事务体积超限",
        "binder 线程池耗尽",
      ],
      answer: 1,
      explanation:
        "fdsan 跟踪 fd 所有权，误关或重复关闭会直接 abort；堆栈能定位到出错的那次 close。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "相机回调把每帧数据用 Parcel 字节数组传回应用，频繁抛 TransactionTooLargeException。最佳方案是？",
      options: [
        "改用 fd 传共享内存，只传句柄与元数据",
        "降低采集分辨率",
        "把同步调用改成 oneway",
        "增大 binder 线程池",
      ],
      answer: 0,
      explanation:
        "每帧几 MB 的内容无法塞进进程级 1 MB 预算；把数据放进共享内存、事务里只传句柄，才是这类数据面的标准做法。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "某进程 fd 数量随页面打开持续增长，日志里偶发 fdsan abort。排查顺序应该是？",
      options: [
        "先看 /proc/pid/fd 的数量与指向，再用 fdsan 堆栈定位重复关闭",
        "先扩容 binder 线程池观察",
        "先清理应用缓存",
        "先调整 binder 驱动参数",
      ],
      answer: 0,
      explanation:
        "数量与指向确认是否泄漏，fdsan 堆栈定位所有权错误；线程池与驱动参数和 fd 生命周期无关。",
    },
  ],
};

export const FRAMEWORK_PLUS2_IPC_A_CAPSTONES = {
  "ipc-binder-death": {
    title: "场景：播放服务被杀之后，界面还在假装播放",
    scenario:
      "音乐应用把播放放在独立进程的 Service 里，主界面通过 AIDL 控制。灰度后收到三类反馈：锁屏通知点击后进度条回到 0；切后台被系统回收再回来，控制按钮全部失灵；部分机型播放中直接卡死，ANR 日志显示主线程停在 binder 调用上。排查发现死亡回调里直接发起了重连与状态拉取，重连成功后没有重新设置数据源，界面还把代理缓存成了静态字段。团队对重连时机与状态恢复策略存在分歧。",
    questions: [
      {
        q: "要确认卡死是否由死亡回调引起，最直接的证据是？",
        options: [
          "把 ANR trace 里 binder 线程的栈与回调、重连日志的时间线对齐",
          "统计用户平均播放时长",
          "对比不同机型的 CPU 占用",
          "检查通知渠道的配置",
        ],
        answer: 0,
        explanation:
          "回调线程被同步调用占住会直接体现在栈上；把时间线与线程栈对齐，能区分是回调阻塞还是服务端本身慢。",
      },
      {
        q: "要同时修复进度归零与控制失灵，最合理的组合是？",
        options: [
          "重连后重新设置数据源并 seek 到上次位置，同时丢弃旧代理重新获取",
          "把代理改成静态字段，避免重复创建",
          "关闭死亡通知，改为定时轮询",
          "把播放服务挪回主进程",
        ],
        answer: 0,
        explanation:
          "旧代理不会复活，业务状态也不会自己恢复；重新获取代理加补齐播放状态，两件事必须一起做。",
      },
      {
        q: "重连逻辑改完之后，回归最该覆盖哪一组路径？",
        options: [
          "只验证前台播放十分钟",
          "覆盖后台回收、手动强停、崩溃重启、多任务切换，断言进度与按钮状态",
          "只跑一次冷启动耗时",
          "只在旗舰机上验证流畅度",
        ],
        answer: 1,
        explanation:
          "四种路径对应四种死亡与重连时机，只有都断言状态，才能确认重连逻辑真的把业务补齐了。",
      },
    ],
  },
  "ipc-binder-permission": {
    title: "场景：清理服务被第三方当成自家后门",
    scenario:
      "系统设置里的存储清理服务以系统身份运行，导出了 AIDL 接口供文件管理器调用。某天发现第三方应用能触发清理并删掉其他应用的数据。代码里服务读取 Binder.getCallingUid 后直接用它计算目录，又用 clearCallingIdentity 切到系统身份访问了私有目录；权限只声明了 normal 级。更麻烦的是文件管理器把请求转发给清理服务时，把 uid 当作参数一起传了下去。",
    questions: [
      {
        q: "要定位越权路径，最先应该看什么？",
        options: [
          "入口的权限声明与 enforceCallingPermission 是否存在，以及 uid 的来源",
          "清理算法的时间复杂度",
          "设备剩余磁盘空间",
          "服务绑定的线程数量",
        ],
        answer: 0,
        explanation:
          "normal 级权限几乎人人都有，加上入口没有硬校验，转发参数又能被伪造，越权路径就在这三处交汇。",
      },
      {
        q: "要同时堵住越权与转发丢身份，最合理的组合是？",
        options: [
          "声明 signature 级权限并在入口 enforce，转发时显式传原始 uid 并校验来源",
          "把权限降为 normal，靠 AppOps 兜底",
          "只去掉 clearCallingIdentity，其余不变",
          "禁止文件管理器调用该服务",
        ],
        answer: 0,
        explanation:
          "权限级别决定准入，入口硬校验决定这一次调用，显式传 uid 加来源校验解决转发链；三者缺一仍有缺口。",
      },
      {
        q: "清理服务加固上线前，回归最该覆盖哪一组调用者？",
        options: [
          "只测自家应用调用是否正常",
          "覆盖非授权应用、共享 uid、多用户切换、转发调用，并审计身份切换窗口",
          "只跑一次 monkey 随机点击",
          "只在单用户设备上验证",
        ],
        answer: 1,
        explanation:
          "越权往往只在非预期调用者身上出现；多用户与共享 uid 会改变 uid 语义，身份切换窗口则是提权的高发区。",
      },
    ],
  },
  "ipc-parcelable": {
    title: "场景：灰度之后购物车金额变成 0",
    scenario:
      "购物车页把商品列表通过 Bundle 传给结算页，Parcelable 的字段顺序在 6.2 版本里改过一次。灰度百分之五后出现两类反馈：一部分用户结算金额变成 0 或负数；另一部分从后台回到页面时崩溃，堆栈指向 Bundle.unparcel。排查发现新字段插在了 size 之前，读取端没有版本判断；金额字段用 double 写入，读取端却按 long 读。灰度期间新旧版本同时在线，两边还会互相传递这个 Parcelable。",
    questions: [
      {
        q: "要确认金额为 0 是否由错位引起，最直接的证据是？",
        options: [
          "用旧版本写入的字节流在新版本回放，逐字段比对读取值",
          "统计结算页的打开次数",
          "查看商品接口的返回耗时",
          "对比不同机型的屏幕尺寸",
        ],
        answer: 0,
        explanation:
          "回放旧字节流能稳定复现错位，并直接看出从哪个字段开始不对；其余指标无法区分错位与业务逻辑问题。",
      },
      {
        q: "要同时修复金额错乱与后台崩溃，最合理的组合是？",
        options: [
          "版本号放在最前，新字段追加到末尾并给默认值，读取端校验关键字段",
          "给 unparcel 外面加 try-catch",
          "把 Parcelable 改成 Serializable",
          "升级时清空老用户的数据",
        ],
        answer: 0,
        explanation:
          "版本号加末尾追加解决错位，默认值解决老数据缺字段，关键字段校验拦住垃圾值；try-catch 只能掩盖。",
      },
      {
        q: "灰度版本重新发布前，回归最该覆盖哪一组读写组合？",
        options: [
          "只验证全新安装的首次打开",
          "覆盖旧写新读、新写旧读、进程重建、跨进程传递四条路径",
          "只跑一次冷启动耗时",
          "只在平板上验证布局",
        ],
        answer: 1,
        explanation:
          "灰度混跑的两种方向都要测，进程重建与跨进程传递则覆盖 Bundle 惰性解包与 ClassLoader 两条支路。",
      },
    ],
  },
  "ipc-pendingintent": {
    title: "场景：升级 targetSdk 31 后通知点不动了",
    scenario:
      "视频应用用通知栏承载下载与播放控制，一个通知对应一个任务。升级到 targetSdk 31 后，部分用户点击通知直接崩溃，堆栈指向 PendingIntent 的创建；另一些用户点第二个任务却打开了第一个。排查发现令牌创建时只传了 action 与 extras，组件交给系统解析；所有任务共用同一个请求码；有一个回复动作需要 fillIn，团队为了省事给全部令牌都加了可变标志。",
    questions: [
      {
        q: "创建即崩溃最可能的原因是？",
        options: [
          "12 起未显式声明可变性，且使用了隐式 Intent",
          "通知渠道被用户删除",
          "没有调用 setAutoCancel",
          "任务 id 恰好为空",
        ],
        answer: 0,
        explanation:
          "12 起 mutability 是必填项，隐式 Intent 也会被拒绝；两者都会在创建时抛异常，而不是在点击时才失败。",
      },
      {
        q: "要同时修复点击错乱与安全告警，最合理的组合是？",
        options: [
          "显式组件，请求码或 data 按任务区分，默认不可变，仅回复动作保留可变并校验",
          "全部改成可变，兼容性最好",
          "所有任务共用一个令牌，减少创建次数",
          "直接关闭通知栏控制功能",
        ],
        answer: 0,
        explanation:
          "显式组件堵住劫持，请求码或 data 区分令牌，默认不可变缩小攻击面，只有确实需要填充的动作才保留可变。",
      },
      {
        q: "通知与回复动作都改完之后，回归最该覆盖哪一组场景？",
        options: [
          "只验证单个任务的通知点击",
          "多任务并发、进程重启后点通知、回复动作、targetSdk 30 与 31 两端",
          "只测冷启动速度",
          "只测 Wi-Fi 环境下的下载",
        ],
        answer: 1,
        explanation:
          "多任务验证相等性，进程重启验证令牌由系统持有，回复动作验证可变路径，两端 targetSdk 验证兼容分支。",
      },
    ],
  },
  "ipc-aidl-versioning": {
    title: "场景：季度升级之后老车型媒体控制失灵",
    scenario:
      "车机产品里 system 侧每季度升级，vendor 镜像随车型冻结三年。最新 system 给媒体接口加了一个查询方法，并把原来的 getState 移到了方法列表末尾，编译期一切正常，CI 也通过了。量产车上线后发现部分车型媒体控制无响应，部分车型返回错误状态却不报错。排查发现两端都没有实现 getInterfaceVersion，接口没加 VintfStability，aidl_api 目录还被人误删后重建过。",
    questions: [
      {
        q: "最可能的根因是？",
        options: [
          "方法重排让事务码错位，老 vendor 调到了错误的方法",
          "vendor 进程缺少媒体权限",
          "system 的 binder 线程不足",
          "音频 HAL 版本太旧",
        ],
        answer: 0,
        explanation:
          "事务码按声明顺序分配，移动 getState 等于改 ABI；老 vendor 按旧编号调用会落到别的方法上，且可能不报错。",
      },
      {
        q: "要同时恢复兼容与防止复发，最合理的组合是？",
        options: [
          "恢复方法顺序、新方法追加末尾，加 VintfStability 与版本协商，并把 aidl_api 纳入 CI",
          "要求所有车型升级 vendor 镜像",
          "在 system 侧对失败调用做重试",
          "把接口全部改成 oneway",
        ],
        answer: 0,
        explanation:
          "顺序恢复解决当下错位，追加加冻结快照防止再犯，VintfStability 与版本协商让两端能判断兼容边界。",
      },
      {
        q: "接口修复上线前，验证最该覆盖哪一组版本组合？",
        options: [
          "只在新车型上验证功能正常",
          "用冻结快照编译老 vendor 接口，覆盖新 system 加老 vendor、老 system 加新 vendor 两种组合",
          "只跑单元测试",
          "只确认编译通过",
        ],
        answer: 1,
        explanation:
          "兼容问题的本质是两端版本不同步；只有交叉组合测试，才能验证事务码与版本协商在两个方向上都不出错。",
      },
    ],
  },
  "ipc-binder-fd": {
    title: "场景：改成传 fd 之后开始花屏与 fd 暴涨",
    scenario:
      "视频通话应用把相机帧从采集进程传到编码进程，早期用 Parcel 传字节数组，帧率一高就抛 TransactionTooLargeException。改成传 fd 之后崩溃消失，但新问题出现：通话时间一长，进程 fd 数量持续上涨，部分设备在二十分钟后触发 fdsan abort；还有用户反馈画面偶发花屏，日志里出现 SIGBUS。代码里接收方 mmap 后没有重新检查映射大小，发送方在切换分辨率时 unmap 了旧块，close 的责任也没有写清楚。",
    questions: [
      {
        q: "要确认 fd 泄漏的来源，最先看什么？",
        options: [
          "/proc/pid/fd 的数量增长与指向，结合创建与关闭的调用点",
          "整机 CPU 使用率",
          "网络带宽波动",
          "编码器的码率设置",
        ],
        answer: 0,
        explanation:
          "fd 泄漏在 Java 堆上看不见，只能数条目并看指向；把增长曲线与调用点对齐，才能定位是哪个环节漏关。",
      },
      {
        q: "要同时解决泄漏与花屏，最合理的组合是？",
        options: [
          "明确 close 所有权并用 try-with-resources，切换分辨率前先通知对端再重映射，读端只读保护",
          "改回用 Parcel 传字节数组",
          "把共享内存换成普通文件",
          "提高编码帧率以缩短延迟",
        ],
        answer: 0,
        explanation:
          "所有权与自动关闭解决泄漏，先通知后重映射解决 SIGBUS 与花屏，只读保护防止误写半成品。",
      },
      {
        q: "共享内存方案上线前，回归最该覆盖哪一组场景？",
        options: [
          "只打一通一分钟的电话",
          "长时间通话、分辨率切换、弱网、前后台切换与进程重建",
          "只验证首帧能否显示",
          "只在旗舰机上验证画质",
        ],
        answer: 1,
        explanation:
          "泄漏与 SIGBUS 都是时间与状态相关的缺陷；长时间与切换场景才能把关闭路径、重映射路径全部走一遍。",
      },
    ],
  },
};
