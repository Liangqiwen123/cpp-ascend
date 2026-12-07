// Native Atlas · Android Framework 领域 · WMS 与显示 进阶专题 B
// 六个专题：输入通道、可触摸区域、旋转与 letterbox、DisplayArea 层级、录屏链路、嵌入式窗口。
// 与 framework-wms-pms.js、framework-plus-a.js 同一写法：先讲机制与数据结构，再讲失效模式与取舍，最后给可观测性。
// 代码为示意，省略 import 与样板；全部使用普通字符串，不使用模板字面量。

export const FRAMEWORK_PLUS2_WMS_B_TOPICS = [
  {
    id: "wms-input-channel",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 15,
    title: "输入通道：一对 socketpair 如何把触摸送进应用",
    subtitle: "InputChannel 的 fd 契约、normal 与 monitor 的分工，以及注入、丢弃与输入 ANR 的边界。",
    minutes: 46,
    difficulty: 3,
    tags: ["InputChannel", "InputDispatcher", "socketpair", "事件注入", "输入 ANR"],
    keyPoints: [
      "InputChannel 是一对 AF_UNIX、SOCK_SEQPACKET 的 socketpair，跨进程传的是 fd，不是每条事件一次 Binder 调用。",
      "normal 通道参与命中与分发，应用必须回传 handled；monitor 通道只旁路观察，不消费也不阻塞。",
      "通道与窗口一一对应，窗口销毁必须关闭通道，否则 dispatcher 侧连接 broken、事件丢失且 fd 泄漏。",
      "injectInputEvent 是另一条路径：需要 INJECT_EVENTS 权限，按当前焦点重新命中，且不改变真实设备状态。",
      "取证看 dumpsys input 的连接表、进程 fd 数量与 dropped 记录，三者能区分事件没进来、没发出去、没回执。",
    ],
    sections: [
      {
        type: "p",
        text: "应用进程与 system_server 之间传递触摸，不靠 Binder 搬运 MotionEvent，而靠一对 socketpair：InputDispatcher 拿着服务端 fd，应用拿着客户端 fd，事件以定长消息头加变长负载写入。这条通道有三个硬约束，单向、单写者、按窗口绑定，理解它们才能解释丢事件、点击穿透与注入不生效这三类现象。通道还是 ANR 计时的锚点：dispatcher 把事件写进哪条连接、等了多久，决定了输入无响应的判定。它同时是权限边界，谁能拿到通道 fd，谁就能读到那个窗口的输入。把通道理解成窗口的输入句柄，比理解成事件总线更接近事实。通道数量也有上限：每个窗口一条，系统窗口与输入法各占一条，窗口泄漏时最先耗尽的往往是 fd 而不是内存。",
      },
      {
        type: "h",
        text: "一对 fd：通道的两端",
      },
      {
        type: "p",
        text: "创建时 dispatcher 用 socketpair 建一对 AF_UNIX、SOCK_SEQPACKET 的套接字，服务端留在 system_server，客户端通过 Binder 的 ParcelFileDescriptor 传给应用，应用侧包装成 InputChannel 与 InputEventReceiver。SEQPACKET 保证消息边界：一次写入就是一条消息，不会像字节流那样粘包，也不会读到半条 MotionEvent。事件本体是 InputMessage，头部固定，后面跟 KeyEvent 或 MotionEvent 的序列化数据。通道不是无限的，写满时非阻塞写失败，dispatcher 记一次 dropped，表现为点了没反应而不是延迟。fd 的每次复制都是内核对象引用，泄漏时进程 fd 表增长，最终触发 EMFILE，连普通文件都打不开。写入失败要分暂时与永久：缓冲区满是暂时，对端关闭是永久；前者重试并记 dropped，后者直接把连接标记为 broken。",
      },
      {
        type: "p",
        text: "通道与窗口一一对应。addWindow 时 WMS 为 WindowState 建 InputWindowHandle，携带 token、可触摸区域、标志位与通道；窗口移除时 handle 被摘掉，通道关闭。如果应用把 InputChannel 缓存下来跨窗口复用，dispatcher 侧仍是旧 handle，事件会发到一个不存在或已重排的窗口，表现为偶尔点不动、重启又好。通道关闭是可观察的：对端读到 0 字节，或写入时拿到 EPIPE，dispatcher 把连接标记为 broken 并清理。这条对端关闭，是排查输入丢失最直接的证据，比在主线程加日志有效得多。另一个信号是窗口重建后旧通道仍能收到事件，说明句柄没有被正确摘除，这通常出现在自己管理窗口容器的场景。",
      },
      {
        type: "code",
        title: "应用侧接收事件并回传处理结果",
        language: "java",
        code: "// InputEventReceiver 必须在带 Looper 的线程创建，否则事件永远不会回调\nfinal class WindowInputReceiver extends InputEventReceiver {\n    private final ViewRootImpl root;\n\n    WindowInputReceiver(InputChannel channel, Looper looper, ViewRootImpl root) {\n        super(channel, looper);\n        this.root = root;\n    }\n\n    @Override\n    public void onInputEvent(InputEvent event) {\n        boolean handled = false;\n        try {\n            // 命中、分发、消费都由 View 树决定\n            handled = root.dispatchInputEvent(event);\n        } finally {\n            // 无论成功失败都要回执，否则 dispatcher 会一直等下去\n            finishInputEvent(event, handled);\n        }\n    }\n}",
      },
      {
        type: "h",
        text: "normal 与 monitor：消费还是旁路",
      },
      {
        type: "p",
        text: "每个窗口默认一条 normal 通道，dispatcher 按 z-order 与可触摸区域挑一个目标写入；应用处理完调用 finishInputEvent 回传 handled，未处理的事件会尝试回退给同一条通道的下层窗口。monitor 通道，也就是无障碍、测试框架与手势导航使用的那条，只收副本，不参与命中、不阻塞分发、永远不消费，也不会收到回执。所以用 monitor 抓触摸做自动化是安全的，用 normal 通道做全局热区则会抢走事件。两条通道的失败表现也不同：normal 出问题表现为点击无响应，monitor 出问题表现为旁路收不到事件，而业务本身完全正常。监视者越多，分发路径越长，注册大量监视通道会让每次命中都多一次复制。",
      },
      {
        type: "table",
        headers: ["维度", "normal 通道", "monitor 通道", "注入路径"],
        rows: [
          ["谁持有", "窗口所属进程", "监视者进程", "调用方进程"],
          ["参与命中", "是，按区域与层级", "否", "否，按当前焦点重算"],
          ["能否消费", "能，回传 handled", "不能", "不影响真实状态"],
          ["事件来源", "InputReader 的真实设备", "复制真实事件", "调用方构造"],
          ["权限要求", "无", "系统或无障碍", "INJECT_EVENTS"],
          ["失败表现", "点击无响应", "旁路收不到", "被拒或落错窗口"],
          ["生命周期", "随窗口", "随注册者", "单次调用"],
        ],
      },
      {
        type: "p",
        text: "注入是第三条路径。injectInputEvent 把调用方构造的事件交给 dispatcher，dispatcher 按当前焦点与坐标重新命中，再写入目标通道；它要求 INJECT_EVENTS 权限，且不改变真实设备的状态。拿注入做自动化时，坐标系、displayId 与旋转必须和当前窗口一致，否则事件落在别处，而日志里只看到一次成功的注入。丢弃发生在三个位置：通道写失败、dispatcher 队列超限、应用处理超时。前两者记 dropped，第三者触发 ANR：dispatcher 等 finishInputEvent 超过 5 秒，按键与触摸的阈值不同，就报输入无响应。要注意无响应不等于主线程卡死，只有事件确实写进了目标通道却没回执，才归因到应用。如果事件已经回执但界面没有变化，问题在视图的消费与重绘，与通道无关，不要继续在分发侧找原因。",
      },
      {
        type: "h",
        text: "取证：连接表、fd 与回执",
      },
      {
        type: "p",
        text: "线上排查按顺序看三样：dumpsys input 里的 Connection 表，哪条连接、绑定哪个窗口、是否 broken；进程的 fd 数量，是否随页面切换单调增长；以及 dispatcher 的 dropped 与 ANR 记录。三者能区分事件没进来、进来了没发出去、发出去了没回执。修复通常不是加日志，而是保证通道随窗口创建与销毁成对出现，不在 View 层缓存 InputChannel，也不要在子线程注册 InputEventReceiver——它对 Looper 有要求，注册错线程会让事件永远不回调，而现象恰好是整页点不动。版本差异也值得注意：Android 12 之后注入相关的权限检查更严，测试脚本在旧版本能跑、在新版本全失败，多数是权限而不是坐标。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "通道不是全局事件总线",
        text: "通道绑定窗口与处理线程。需要全局手势时，用系统提供的手势排除或无障碍服务，不要自己复制一条 normal 通道；复制出来的通道既抢事件，又不受窗口生命周期管理，是漏 fd 与漏点击的常见来源。把它当成有生命周期的句柄来管理，泄漏与丢事件会一起减少，关闭要幂等，重复关闭不应抛异常。",
      },
    ],
    interview: [
      {
        q: "InputChannel 为什么用 socketpair 而不是 Binder 传事件？",
        level: "高频",
        a: "Binder 每次调用都有线程池、权限检查与 Parcel 开销，触摸这种高频小消息走 Binder 会把 system_server 拖住。socketpair 建立一次之后，事件写入就是一次内存拷贝，延迟低、吞吐高，还能用非阻塞写判断拥塞。代价是通道要自己管理生命周期，fd 泄漏与对端关闭都得手动处理，这也是输入类问题的常见根因。",
      },
      {
        q: "normal 通道与 monitor 通道的本质区别是什么？",
        level: "高频",
        a: "normal 参与命中，是事件的最终去处，应用必须回传 handled，dispatcher 才能继续后续事件；monitor 只拿副本，不参与命中、不阻塞分发、不消费，也不会收到回执。所以 monitor 可以安全地做全局观察，normal 一旦被非窗口的组件持有，就会改变真实的分发结果。两者不是优先级差异，而是职责差异。",
      },
      {
        q: "输入 ANR 的 5 秒是怎么来的？",
        level: "进阶",
        a: "dispatcher 把事件写进通道后开始计时，超过阈值仍未收到 finishInputEvent，就判定目标窗口无响应。阈值按事件类型区分，按键与触摸不同，且受系统属性影响。关键是归因：只有事件确实送达目标通道、应用没有回执，才归到应用；如果通道写失败或连接 broken，那是分发侧的问题，不该记到应用头上。",
      },
      {
        q: "应用把 InputChannel 缓存起来复用，会发生什么？",
        level: "进阶",
        a: "通道与 WindowState 的 InputWindowHandle 绑定，窗口销毁后 handle 失效，缓存下来的 fd 仍指向一条已被清理的连接。复用时事件要么写入失败，要么被投递到重排后的错误窗口。正确做法是每次窗口创建都拿新通道，销毁时关闭，绝不在 View 或单例里长期持有。",
      },
      {
        q: "怎么证明一次点击丢失发生在应用侧而不是分发侧？",
        level: "系统",
        a: "先看 dumpsys input 的连接状态与 dropped 计数，再看应用是否收到 onInputEvent、是否调用了 finishInputEvent。连接 broken 说明分发侧没送达；有 onInputEvent 没有 finishInputEvent 说明应用侧没回执；两者都有但界面没反应，则是 View 树命中或消费的问题，与通道无关。三段证据链能把责任边界划清楚。",
      },
      {
        q: "注入事件在自动化测试里为什么经常点不中？",
        level: "系统",
        a: "注入按当前焦点与坐标重新命中，坐标系是显示坐标，而脚本里的坐标常来自截图或控件树，两者在旋转、分屏、letterbox 与多显示下不一致。另外注入需要权限，被拒时往往静默失败。稳妥的做法是先用 uiautomator 的控件坐标换算，再校验 displayId 与 rotation，最后用一次真实点击对比。",
      },
    ],
    quiz: [
      {
        q: "InputChannel 两端传递事件依赖的是？",
        options: [
          "每次事件一次 Binder 调用",
          "一对 AF_UNIX、SOCK_SEQPACKET 的 socketpair",
          "共享内存加信号量",
          "文件锁加 mmap",
        ],
        answer: 1,
        explanation:
          "通道在窗口添加时建立，之后事件直接写入 socketpair；SEQPACKET 保证消息边界，避免粘包与半条事件。",
      },
      {
        q: "应用收到事件后没有调用 finishInputEvent，后果是？",
        options: [
          "事件被自动视为已处理",
          "dispatcher 认为未完成，超时后触发输入 ANR",
          "通道立刻断开",
          "下一帧自动重发同一条事件",
        ],
        answer: 1,
        explanation:
          "回执是分发闭环的一部分。没有回执，dispatcher 无法判断事件是否处理完，只能等到超时并记一次输入无响应。",
      },
      {
        q: "要让无障碍服务观察所有触摸又不影响业务，应该？",
        options: [
          "注册 normal 通道并转发事件",
          "注册 monitor 通道，只观察不消费",
          "用 injectInputEvent 回放事件",
          "修改目标窗口的 touchableRegion",
        ],
        answer: 1,
        explanation:
          "monitor 通道拿的是副本，不参与命中也不阻塞分发；normal 通道会抢走真实事件，注入则会额外产生事件。",
      },
    ],
  },
  {
    id: "wms-touchable-region",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 16,
    title: "可触摸区域：一个窗口能被点到的确切形状",
    subtitle: "InputWindowInfo 的区域集合、裁剪与穿透，以及 split touch 与手势排除的边界。",
    minutes: 44,
    difficulty: 3,
    tags: ["touchableRegion", "InputWindowInfo", "split touch", "手势排除", "点击穿透"],
    keyPoints: [
      "命中用 touchableRegion 而不是窗口 frame：frame 是绘制边界，区域是输入边界。",
      "区域在 relayout 后由 WMS 重算，受父容器裁剪、不可触摸标志、挖孔与圆角影响。",
      "alpha 为 0 的窗口仍然接收触摸，关闭命中要靠 FLAG_NOT_TOUCHABLE 或裁空区域。",
      "split touch 决定多指是否重新命中，关闭后所有手指归第一根手指的窗口。",
      "手势排除是声明式的区域让位，注册过大等于关掉系统返回手势。",
    ],
    sections: [
      {
        type: "p",
        text: "用户按下的位置只有一个，系统却要在一棵窗口树里决定把它交给谁：先按显示过滤，再按 z-order 从顶到底找第一个区域包含该点且可触摸的窗口。决定这件事的不是窗口的 frame，而是 InputWindowInfo 里的 touchableRegion。frame 是绘制边界，区域是命中边界，两者在圆角、阴影、裁剪、透明区域与不可触摸标志上分叉。理解区域计算，才能解释按钮边缘点不到、悬浮窗挡住下层列表、圆角处点击穿透这些看起来矛盾的现象。窗口的形状由应用绘制，命中却由系统按矩形裁决，这个落差是所有点击类问题的起点。",
      },
      {
        type: "h",
        text: "区域从哪来：frame、裁剪与标志位",
      },
      {
        type: "p",
        text: "WMS 在 relayout 之后计算 InputWindowInfo：以 frame 为基础，先减去父容器的裁剪，再根据透明度与标志位决定是否置空。FLAG_NOT_TOUCHABLE 直接让区域为空；FLAG_NOT_FOCUSABLE 不影响命中但影响焦点；alpha 为 0 的窗口仍然可命中，除非同时声明不可触摸。区域是 Region，可以是不相交矩形的并集，窗口被裁成 L 形时区域也是 L 形。圆角不参与区域计算，系统仍按矩形命中，圆角外侧的点击由应用自己忽略，这就是圆角按钮外面也能触发点击的原因。SurfaceControl 的 crop 与 InputWindowInfo 的区域是两套数据，改一个不会自动改另一个。如果应用自己绘制了非矩形内容，最好同时把可点击范围缩到视觉范围内，而不是依赖系统裁剪。",
      },
      {
        type: "p",
        text: "区域随窗口状态变化。分屏拖动时 frame 每帧变，区域跟着变；窗口动画期间如果只更新 SurfaceControl 的矩阵、没有同步更新区域，点击会落在动画前的位置，这是动画期间点不准的典型成因。窗口被标记为不可触摸时区域为空，dispatcher 直接跳过它，事件落到下层：这既是悬浮球只显示不挡点击的实现方式，也是误设标志导致整块区域失灵的根源。刘海与挖孔也会被系统从区域里减去，避免点击落在被遮挡的部分。所以窗口在哪与哪里能点是两个问题，必须分别验证。区域还会随窗口的可见比例变化：全屏窗口被拖出屏幕一半时，剩下一半仍然可点，而日志里 frame 仍是完整矩形。",
      },
      {
        type: "code",
        title: "查看区域、裁剪与标志位",
        language: "bash",
        code: "adb shell dumpsys input | grep -A 8 touchableRegion\nadb shell dumpsys window windows | grep -E \"mFrame|mAttrs|isOnScreen\"\nadb shell dumpsys window displays | grep -E \"mDisplayId|mRotation\"",
      },
      {
        type: "h",
        text: "split touch：多指该归谁",
      },
      {
        type: "p",
        text: "默认开启 split touch 时，第一根手指决定目标窗口，后续手指各自重新命中，可以落到不同窗口；关闭时所有手指强制发给第一根手指的窗口。这个行为由 dispatcher 按窗口标志处理，与应用是否支持多点触控无关。分屏或悬浮窗场景下，split touch 会造成两根手指分别拖动两个窗口；绘图与游戏希望所有手指归一，就不要声明该标志。同一窗口内事件仍按 pointer id 追踪；跨窗口切换时，dispatcher 先给旧窗口发 cancel，再给新窗口发 down，所以不会出现半个手势。取证看 dispatcher 的 split 日志与窗口标志。监视通道与手势排除常被混为一谈，前者是事件观察，后者是手势让位，解决的是不同问题。",
      },
      {
        type: "table",
        headers: ["因素", "作用点", "典型误判"],
        rows: [
          ["frame", "区域计算的基础矩形", "以为它等于可见区域"],
          ["裁剪与 crop", "减去父容器与图层裁剪", "圆角外侧仍能点"],
          ["不可触摸标志", "区域直接置空", "整窗都点不到"],
          ["alpha 为 0", "仍可命中，除非声明不可触摸", "透明层挡住下层"],
          ["split touch", "多指的目标分配", "两指操作两个窗口"],
          ["手势排除", "系统手势避让区域", "返回手势抢事件"],
          ["挖孔与圆角", "被遮挡部分从区域减去", "刘海下点不到"],
          ["窗口动画", "矩阵与区域需同步更新", "动画期间点偏"],
          ["显示归属", "坐标系按显示分域", "副屏点错窗口"],
          ["touch slop", "命中后的容错半径", "边缘手感异常"],
        ],
      },
      {
        type: "p",
        text: "系统手势，包括返回与回主屏，与应用的滑动区域会冲突。从 Android 10 起提供手势排除：应用把自己要处理的矩形注册给系统，系统在这些区域内不抢返回手势。它是声明式的，注册区域过大等于关掉系统返回，可能被系统提示或应用商店拦截。让点击穿透的正确做法是把窗口标记为不可触摸，或者把区域裁小，而不是把 alpha 设成 0 或用透明 View 盖住，后两者仍然吃掉事件。悬浮窗、字幕与录屏控制条都应该用区域而不是可见性来管理命中。",
      },
      {
        type: "h",
        text: "手势排除与穿透的业务边界",
      },
      {
        type: "p",
        text: "最后一个坑是两套坐标的同步。区域用窗口坐标，SurfaceControl 用图层坐标；一次事务里改了位置却没改区域，就会有一帧看到的位置和能点的位置不一致。排查时先 dump 出窗口 frame、clip 与 touchableRegion，再和屏幕上实际看到的位置对照；如果区域正确但仍然点不到，往上找是不是被更高层的窗口盖住，或者被显示的挖孔减掉了。最后记得在布局变化后重新注册手势排除区域，旧区域留在系统里会继续吞掉返回手势。反过来，如果一片区域意外失灵，先看它的父容器是否不可见、区域是否为空、窗口是否被标记为不可触摸。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "区域与可见性解耦",
        text: "alpha 为零的窗口照样能接收触摸，不可见标志只影响绘制，不一定影响命中。要关闭命中就用不可触摸标志或空区域；要排查点不到，先确认区域是否为空，再看是否被上层窗口的区域覆盖。",
      },
    ],
    interview: [
      {
        q: "为什么圆角按钮的外侧仍然可以点击？",
        level: "高频",
        a: "触摸命中用矩形区域，圆角只影响绘制，不参与区域计算。系统不会为每个圆角生成弧形区域，因为那会让命中变得昂贵且难以与裁剪对齐。所以圆角外侧的点击仍会命中按钮，是否忽略由应用自己判断。如果确实需要非矩形命中，只能在 View 层做自定义命中测试。",
      },
      {
        q: "split touch 开启与关闭，行为差异在哪里？",
        level: "高频",
        a: "开启时第一根手指决定初始目标，后续手指各自按坐标重新命中，可能落到不同窗口；关闭时所有手指都发给第一根手指的窗口，即使坐标已经在别的窗口上。差异体现在多窗口与悬浮窗场景，单窗口全屏时几乎无感。绘图与游戏通常希望关闭，避免一根手指画到别的窗口。",
      },
      {
        q: "FLAG_NOT_TOUCHABLE 与把窗口设成不可见，有什么区别？",
        level: "进阶",
        a: "不可触摸直接让输入区域为空，窗口还在合成与布局里，只是不接收事件；不可见则停止绘制并可能触发上层重新布局，输入通常也不再命中。要只显示不挡点击，用不可触摸；要彻底不参与，用不可见或移除窗口。把 alpha 设成 0 是最容易误用的做法，它既不停止绘制也不关闭命中。",
      },
      {
        q: "动画期间点击位置偏移，根因是什么？",
        level: "进阶",
        a: "动画通常改的是 SurfaceControl 的矩阵，输入命中用的是 InputWindowInfo 的区域。两者不在一次事务里同步更新时，画面已经移动而区域还在旧位置，点击就落在旧坐标。修复是让区域与矩阵在同一帧提交，或者在动画期间把命中降到动画后的最终位置。转场动画由 Shell 托管时，这类同步由系统负责，应用自定义动画要自己保证。",
      },
      {
        q: "手势排除为什么不能随便注册一大片区域？",
        level: "系统",
        a: "手势排除告诉系统这片区域内的返回手势交给应用处理。注册过大，用户在整屏边缘都无法触发返回，等于削弱系统导航；系统会有提示，部分渠道也会拦截。正确做法是贴着实际可滑动控件注册，随布局变化更新，并在控件不可见时撤销。",
      },
      {
        q: "拿到一个点不到的窗口，你的排查顺序是什么？",
        level: "系统",
        a: "先确认窗口可见且区域非空，再看是否被更高层窗口的区域覆盖，最后看坐标系与显示归属。工具上先 dumpsys input 看 touchableRegion 与 flags，再 dumpsys window 看 frame 与层级，必要时用 dispatcher 的命中日志验证目标。三步能覆盖绝大多数点不到，剩下的是应用自己的命中测试问题。",
      },
    ],
    quiz: [
      {
        q: "决定触摸命中哪个窗口的数据是？",
        options: [
          "窗口的 frame",
          "InputWindowInfo 的 touchableRegion",
          "SurfaceControl 的 crop",
          "View 的可见性",
        ],
        answer: 1,
        explanation:
          "frame 是绘制边界，命中用区域；两者在裁剪、圆角、透明与不可触摸标志上会分叉。",
      },
      {
        q: "alpha 为 0 且未声明不可触摸的窗口会？",
        options: [
          "不参与命中",
          "仍然接收触摸",
          "被系统自动移除",
          "自动变成不可触摸",
        ],
        answer: 1,
        explanation:
          "透明度只影响绘制。要关闭命中必须显式声明不可触摸，或把区域裁空。",
      },
      {
        q: "要让悬浮字幕可见但不挡下层点击，正确做法是？",
        options: [
          "把 alpha 设为 0",
          "设置不可触摸标志或把区域裁到文字范围",
          "把窗口层级降到最低",
          "把字幕改成 Toast",
        ],
        answer: 1,
        explanation:
          "命中由区域决定。裁小区域或关闭触摸，既保留显示又不抢事件；降层级会让字幕被盖住。",
      },
    ],
  },
  {
    id: "wms-rotation-letterbox",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 17,
    title: "旋转与 letterbox：窗口尺寸变化背后的三套坐标",
    subtitle: "方向请求、fixed-to-user-rotation 与兼容模式黑边，以及转屏时的配置与输入换算。",
    minutes: 48,
    difficulty: 3,
    tags: ["DisplayRotation", "letterbox", "Configuration", "screenOrientation", "折叠屏"],
    keyPoints: [
      "方向由应用请求、系统策略与传感器共同决定，WMS 只执行最终 rotation，不保证满足请求。",
      "转屏会改 DisplayInfo 与 Configuration，窗口 frame、insets 与触摸区域全部重算。",
      "fixed-to-user-rotation 让窗口不随传感器转，内容按用户方向渲染，坐标要应用自己处理。",
      "letterbox 是应用尺寸与显示不匹配时的兼容容器，黑边不属于应用，点不到是设计。",
      "转屏偏移多来自应用补偿与系统换算叠加，取证看 rotation、Configuration 与窗口 frame 三者。",
    ],
    sections: [
      {
        type: "p",
        text: "转屏看起来是画面转了一下，实际是三套坐标系同时变化：显示旋转，取值 0、90、180、270；应用请求的方向；以及窗口的 frame 与 insets。WMS 在 DisplayContent 上做旋转决策，把结果写进 Configuration 下发给应用；应用如果按旧尺寸缓存布局，就会出现转屏后一半空白。letterbox 是这条链路的兼容产物：应用不接受新尺寸时，系统保留它的窗口大小，用黑边填满屏幕。理解这三层，才能解释转屏黑屏、Activity 重建、相机预览拉伸与折叠屏展开后的错位。三套坐标各自有独立的更新时机，任何一套滞后一帧，用户看到的就是错位；其中应用唯一能完全控制的，是自己窗口内部的布局。",
      },
      {
        type: "h",
        text: "谁决定方向：请求、策略与传感器",
      },
      {
        type: "p",
        text: "应用通过 setRequestedOrientation 声明倾向，WMS 把它记在窗口上；系统策略，包括是否允许旋转、是否锁定、是否分屏、是否车载，与传感器数据一起参与决策，最后由 DisplayRotation 算出 rotation。决策不是应用单方面能定的：unspecified 表示交给系统，locked 表示锁当前，sensor 表示跟随传感器但受用户自动旋转开关约束。用户设置里的自动旋转开关优先级高于应用的请求，关掉后请求会被降级为当前方向。fixed-to-user-rotation 是另一条路：窗口不随传感器转，而是把内容按用户方向渲染，用于视频通话与相机，代价是应用自己处理坐标。多窗口下每个 task 的方向可能不同，系统只能选一个兼容方向，其余应用进入 letterbox 或重建。系统在决策时还会参考当前显示的尺寸与折叠状态，同一份请求在不同设备上可能得到不同结果。",
      },
      {
        type: "p",
        text: "旋转发生时 WMS 做四件事：更新 DisplayInfo 与 Configuration、重算容器与窗口 frame、重新计算 insets 与触摸区域、发起一次转场。应用侧收到配置回调或重建 Activity。转屏期间如果应用在 onPause 里做重活，动画会卡住；系统用截图掩盖重建空窗，截图与真实内容不一致时表现为转完先看到旧画面。把 Configuration.orientation 当成物理方向也是常见错误：它描述窗口可用区域的方向，分屏下可能恒为横向，只有窗口尺寸跨过阈值时才会变。如果应用在配置回调里又设置一次内容视图，重建与回调会叠加，转屏耗时翻倍。",
      },
      {
        type: "code",
        title: "观察旋转、窗口与配置",
        language: "bash",
        code: "adb shell dumpsys window displays | grep -E \"mRotation|init=|cur=\"\nadb shell dumpsys activity top | grep -E \"mRequestedOrientation|screenOrientation\"\nadb shell settings put system accelerometer_rotation 0\nadb shell settings put system user_rotation 1",
      },
      {
        type: "h",
        text: "letterbox：兼容模式的容器",
      },
      {
        type: "p",
        text: "当应用声明的最大宽高比或不可调整大小与当前显示不匹配，WMS 把它放进一个小于显示的容器，剩余区域用黑边填充，这就是 letterbox。窗口坐标仍以应用容器为原点，触摸事件也按容器换算，因此黑边区域点不到是设计而不是缺陷。Android 12 起 letterbox 支持圆角与背景色，Android 13 起对不兼容应用默认强制 letterbox，Android 15 进一步收紧 edge-to-edge。适配方向是让布局真正响应尺寸变化，而不是靠黑边维持旧比例。判断是否 letterbox，看窗口 frame 与 display frame 的差，以及 Configuration 的 screenLayout 与最小宽度。黑边的颜色与圆角由系统主题决定，定制系统可以改，普通应用改不了，只能选择接受或适配。",
      },
      {
        type: "table",
        headers: ["层", "数据", "变化时机", "应用可见性"],
        rows: [
          ["显示", "DisplayInfo.rotation 与模式", "传感器、策略、用户设置", "部分可见"],
          ["配置", "Configuration 的方向与尺寸", "重建或配置回调", "可见"],
          ["窗口", "frame、insets、触摸区域", "每帧与每次布局", "不可见"],
          ["容器", "Task 与 letterbox 边界", "任务迁移与兼容判定", "不可见"],
          ["输入", "坐标换算与命中区域", "旋转与区域更新", "间接"],
          ["转场", "旋转截图与动画", "旋转瞬间", "不可见"],
          ["折叠", "显示增减或尺寸变化", "折叠动作", "配置回调"],
          ["兼容声明", "最大宽高比与可调整大小", "清单或运行期", "部分"],
        ],
      },
      {
        type: "p",
        text: "旋转 90 度后，屏幕坐标到窗口坐标不再是简单平移：dispatcher 先把原始事件按显示的 rotation 转到显示坐标系，再按窗口的变换转到窗口坐标系；如果应用又做了一次旋转补偿，就会出现点击偏移 90 度。相机预览、视频播放器与地图是三类高发场景。SurfaceControl 的变换与 InputWindowInfo 的变换必须一致，只改一个会让画面与触摸错位。折叠屏展开时尺寸变化而 rotation 不变，这是配置变化而不是旋转，只监听 rotation 会漏掉。转屏还是内存抖动的高发时刻：重建、大图重载与动画并发，卡顿往往不在 WMS。相机预览还多一层传感器方向与显示方向的差，补偿写错时画面正了、触摸仍然偏。",
      },
      {
        type: "h",
        text: "坐标换算与工程处理",
      },
      {
        type: "p",
        text: "工程上把转屏当成一次完整的配置变更来处理：布局用响应式约束而不是固定 dp，图片按目标尺寸加载，动画用属性动画而不是逐帧图片，状态保存走 ViewModel 与 SavedStateHandle。测试要覆盖旋转、分屏、折叠、字体缩放与语言切换的组合，其中旋转加多窗口最容易暴露假设。若必须固定方向，用 requestedOrientation 明确声明，并在大屏上提供替代布局；直接禁用旋转会在大屏与折叠设备上触发兼容模式，反而引入黑边。固定方向在大屏上往往触发兼容容器，这类黑边看起来是显示问题，根因却是方向锁定。把这三类变化分别打点，转屏问题基本能在一次复现内定位。",
      },
      {
        type: "callout",
        tone: "info",
        title: "先分清三种变化",
        text: "rotation 变化说明显示转了；Configuration 变化说明应用可用尺寸变了；窗口 frame 与显示 frame 不一致说明应用被放进了兼容容器。三者对应三个不同的问题，混在一起排查会走弯路。",
      },
    ],
    interview: [
      {
        q: "setRequestedOrientation 能保证应用按指定方向显示吗？",
        level: "高频",
        a: "不能保证。它只是表达倾向，最终方向由 WMS 的 DisplayRotation 结合系统策略、传感器、多窗口与用户设置决定。系统可能忽略请求、延迟满足，或让应用进入 letterbox。要判断实际结果，读 Configuration 与窗口 frame，不要假设请求已生效。",
      },
      {
        q: "letterbox 是 bug 还是设计？",
        level: "高频",
        a: "是兼容机制。应用声明了不可调整大小或最大宽高比，系统既不强行改变它的尺寸，也不让它铺满屏幕，而是给它一个保持比例的容器，其余区域填黑。触摸按容器换算，所以黑边点不到。要消除黑边，只能让应用真正支持尺寸变化。",
      },
      {
        q: "fixed-to-user-rotation 解决了什么问题？",
        level: "进阶",
        a: "它让窗口不随设备旋转，而是按用户握持方向渲染内容，适合相机、视频通话这类需要稳定画面的场景。代价是传感器方向与屏幕方向解耦，应用要自己做坐标映射，输入事件的方向也要额外处理，写错就会出现预览正了但触摸偏了。",
      },
      {
        q: "转屏后点击偏移 90 度，怎么定位？",
        level: "进阶",
        a: "先看是否同时存在系统换算与应用补偿。系统按显示 rotation 与窗口变换换算一次，应用如果再对坐标做一次旋转，就会叠加。取证时打印 MotionEvent 的原始坐标、窗口坐标与 View 坐标，对照 rotation 与 SurfaceControl 的变换，看哪一步多转了一次。",
      },
      {
        q: "折叠屏展开为什么容易漏适配？",
        level: "系统",
        a: "因为展开常常只改变窗口尺寸，rotation 不变，配置回调里方向字段也没变。只监听方向变化的应用会以为什么都没发生。正确做法是监听尺寸与最小宽度变化，用窗口尺寸类做布局决策，并在 onConfigurationChanged 里重新计算。",
      },
      {
        q: "多窗口下 Configuration.orientation 为什么不可靠？",
        level: "系统",
        a: "它描述的是窗口可用区域的方向，不是设备方向。分屏时应用窗口可能是横向而设备是竖向，全屏时又反过来。把方向用于判断设备姿态会出错，应该用窗口尺寸与最小宽度做布局决策，设备姿态需要传感器数据。",
      },
    ],
    quiz: [
      {
        q: "letterbox 出现的直接原因是？",
        options: [
          "应用窗口比显示小，系统用黑边补齐",
          "显示分辨率过低",
          "应用没有声明主题",
          "输入法遮挡了内容",
        ],
        answer: 0,
        explanation:
          "letterbox 是兼容容器：应用不接受目标尺寸，系统保持它的比例，剩余区域填黑。",
      },
      {
        q: "fixed-to-user-rotation 的含义是？",
        options: [
          "窗口跟随传感器旋转",
          "窗口不随传感器转，内容按用户方向渲染",
          "锁定应用为竖屏",
          "禁止应用进入分屏",
        ],
        answer: 1,
        explanation:
          "它与传感器解耦，画面按用户方向稳定渲染，代价是应用自己处理坐标与输入方向。",
      },
      {
        q: "折叠屏展开后布局错位，但 rotation 没变，应该先查？",
        options: [
          "只监听 rotation 的逻辑漏掉了配置变化",
          "传感器采样率",
          "屏幕刷新率",
          "合成模式",
        ],
        answer: 0,
        explanation:
          "展开常常只改窗口尺寸，rotation 不变。只监听方向会漏掉尺寸变化，需要用配置回调或窗口尺寸监听。",
      },
    ],
  },
  {
    id: "wms-window-hierarchy",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 18,
    title: "DisplayArea 层级：窗口树之上的容器树",
    subtitle: "RootDisplayArea、feature、TaskDisplayArea 与 Stage，以及 z-order、可见性与迁移的代价。",
    minutes: 50,
    difficulty: 3,
    tags: ["DisplayArea", "TaskDisplayArea", "Stage", "z-order", "容器迁移"],
    keyPoints: [
      "WMS 是两层结构：DisplayArea 容器树决定区域与顺序，窗口挂在容器里的 task 与 Activity 上。",
      "窗口类型只决定默认进入哪个 feature，绝对层级由容器在树中的顺序决定。",
      "可见性与裁剪从容器向下传递，父容器不可见时子窗口即使自身可见也不显示。",
      "task 迁移移动的是容器，会触发整个 task 的 reparent、重新布局与 Surface 重建。",
      "取证看 dumpsys window 的容器树、每个容器的顺序与可见性，再看窗口自身状态。",
    ],
    sections: [
      {
        type: "p",
        text: "窗口树这个说法容易让人以为 WMS 只有一棵树，实际是两层：上层是 DisplayArea 容器树，下层才是每个容器里的窗口。DisplayArea 把屏幕切成有语义的区域，状态栏、导航栏、应用区、输入法、气泡、放大镜，每个区域有自己的顺序、可见性与裁剪。应用窗口不是直接挂在 DisplayContent 上，而是挂在某个 TaskDisplayArea 里某个 task 的 Activity 上。这层容器决定三件事：谁能盖住谁、谁跟着谁动、task 迁移时哪些图层要重建。不理解容器树，就只能靠试错调标志位来让它显示在上面。容器树不是实现细节，它直接决定了应用能看见什么、能点到什么。它也让「为什么我的窗口看不见」从窗口属性问题变成容器问题，无障碍与截图的可见范围同样由这层结构决定。",
      },
      {
        type: "h",
        text: "容器树的分层",
      },
      {
        type: "p",
        text: "根是 RootDisplayArea，下面按 feature 划分：系统窗口、输入法、默认应用区、放大镜等。feature 之间的顺序在 WMS 初始化时确定，运行期不随意调整，应用无法把自己的窗口放进系统 feature。TaskDisplayArea 是默认应用区下承载 task 的容器，可以有多个，对应分屏、多用户与多显示。Stage 是 Android 13 引入的 task 组织层，用于分屏与桌面模式，先分组再放进 TaskDisplayArea。层级越深，一次布局遍历的节点越多，但语义越清晰：可见性、输入与动画都以容器为单位结算。每个 feature 之下还可以继续分层，例如默认应用区里再分 task 容器与画中画容器。feature 的增删通常发生在系统启动阶段，运行期变化意味着有系统组件在动态注册。",
      },
      {
        type: "code",
        title: "打印容器树与窗口状态",
        language: "bash",
        code: "adb shell dumpsys window | sed -n '/DisplayArea/,/Window #/p' | head -60\nadb shell dumpsys window windows | grep -E \"mAttrs|isVisible|mHasSurface\"",
      },
      {
        type: "h",
        text: "z-order 是怎么算出来的",
      },
      {
        type: "p",
        text: "每个容器有基础层级与顺序值；同一父容器内，子节点按插入顺序与层级值排序，最终映射到 SurfaceControl 的 layer。窗口类型只决定它默认进哪个 feature，不直接决定绝对层级；两个应用窗口谁在上，取决于它们所在 task 的顺序与容器内的位置。系统窗口能盖住应用，是因为它所在的 feature 在更上层，不是因为类型数值更大。这也解释了为什么用应用悬浮窗类型也盖不住状态栏：feature 顺序是固定的。同一 feature 内调整层级需要权限，否则会被拒绝或静默忽略。顺序值不是窗口类型，改类型不会改变容器位置，这是最常见的误判。同一容器内的窗口还会受到子层级容器的影响，例如画中画容器里的窗口整体位于该容器所在的层。容器顺序在系统启动时就确定，应用能做的只有选择合适的类型与容器。",
      },
      {
        type: "table",
        headers: ["容器", "承载内容", "顺序来源", "谁能调整"],
        rows: [
          ["RootDisplayArea", "整块显示的根", "初始化顺序", "系统"],
          ["系统窗口 feature", "状态栏、导航栏、通知", "feature 顺序", "SystemUI"],
          ["输入法 feature", "输入法窗口", "feature 顺序", "输入法服务"],
          ["TaskDisplayArea", "task 列表", "容器定义", "ATMS 与 WMS"],
          ["Stage", "分屏与桌面分组", "分组配置", "Shell"],
          ["Activity 容器", "应用窗口", "task 内顺序", "应用间接触发"],
          ["放大镜容器", "无障碍放大内容", "feature 顺序", "无障碍服务"],
          ["气泡与画中画", "独立浮层", "策略与分组", "Shell"],
          ["壁纸容器", "壁纸图层", "最底层", "系统"],
          ["覆盖层容器", "调试与系统覆盖", "顶层", "系统"],
        ],
      },
      {
        type: "h",
        text: "可见性与裁剪的传递",
      },
      {
        type: "p",
        text: "容器的可见性向下传递：父容器不可见，子窗口即使自身可见为真也不会显示；裁剪同理，父容器的裁剪与子窗口的裁剪取交集。这就是把窗口加进一个被隐藏的容器后日志显示可见、屏幕却没有内容的原因。动画期间系统用 leash 把容器或窗口临时挂到另一个父节点，绕过正常顺序，转场结束再挂回。应用感知到的窗口突然消失，多半是容器被隐藏或迁移，而不是窗口被移除。排查先看容器的可见性与透明度，再看窗口自身。容器隐藏时它的输入区域也一并失效，事件会落到下层容器，这也是弹窗关闭瞬间误点下层的原因。leash 只是临时父节点，转场结束后必须挂回，否则窗口会一直留在错误的层级上。容器的透明度也会向下传递，父容器半透明时子窗口整体变淡，但命中区域不受影响。",
      },
      {
        type: "h",
        text: "迁移的代价",
      },
      {
        type: "p",
        text: "task 迁移，例如从分屏到全屏、从副屏到主屏，移动的是容器而不是单个窗口：TaskDisplayArea 变化会触发整个 task 的图层 reparent 与重新布局，代价包括一次完整测量与布局、Surface 重建、以及输入通道的显示归属更新。频繁迁移会掉帧并丢状态；分屏拖动时系统尽量只改 frame，松手后才做真正的容器调整。应用不应假设自己一直在同一个 DisplayArea 下，也不该缓存 displayId 或容器标识。多显示与虚拟显示各有独立的容器树，跨树移动窗口需要重建而不是 reparent。迁移还会触发配置变化，应用可能收到一次尺寸回调，不能假设迁移是无声的。分屏拖动时如果每帧都迁移容器，掉帧几乎不可避免，这也是系统把迁移推迟到松手后的原因。多显示场景下每个显示有自己的根容器，跨显示移动等价于在新树上重建。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "层级的两个来源",
        text: "窗口类型决定默认 feature，容器顺序决定绝对层级。调不到期望的层级时，先确认窗口进了哪个容器、该容器在树里的位置，再谈标志位与类型。用错容器，改多少标志位都没用。把根到窗口的路径画出来，比逐条读日志快得多。",
      },
    ],
    interview: [
      {
        q: "为什么系统窗口总能盖住应用窗口？",
        level: "高频",
        a: "因为系统窗口所在的 feature 在容器树中位于应用区之上，顺序在初始化时就固定，与窗口类型的数值大小无关。应用即使使用系统类型的悬浮窗，也只能进入允许的容器，无法越过 feature 边界。这层设计保证了状态栏、导航栏与输入法不会被普通应用遮挡。",
      },
      {
        q: "TaskDisplayArea 与 Stage 分别解决什么问题？",
        level: "高频",
        a: "TaskDisplayArea 是承载 task 的容器，一个显示可以有多个，用来支持分屏、多用户与多显示。Stage 是分屏与桌面模式下的 task 分组层，先把 task 分成组，再放进 TaskDisplayArea，便于整组移动与统一动画。前者是摆放位置，后者是组织方式。",
      },
      {
        q: "父容器不可见时，子窗口的可见状态是什么？",
        level: "进阶",
        a: "子窗口自身的可见标志可能仍为真，但实际合成时会被父容器裁掉，因为可见性与裁剪从容器向下传递。日志里看到可见而无画面，多半就是这种情况。排查要先看容器的可见性、透明度与裁剪，再往下看窗口。",
      },
      {
        q: "task 从分屏迁移到全屏，为什么可能掉帧？",
        level: "进阶",
        a: "迁移会改变 TaskDisplayArea，触发整个 task 的图层 reparent 与重新布局，可能伴随 Surface 重建、缓冲区重新分配与输入通道更新。这些都不是一帧能完成的工作。分屏拖动时系统尽量只改窗口 frame，松手后才做容器迁移，就是为了把重活推迟到手势结束。",
      },
      {
        q: "应用能把自己的窗口放进系统窗口的容器吗？",
        level: "系统",
        a: "不能。容器与 feature 的归属由 WMS 按窗口类型、调用者身份与权限决定，应用只能选择允许的类型，无法指定容器。想实现覆盖状态栏的效果，要么由 SystemUI 承载，要么申请系统级权限并由系统放置，普通应用没有这条路径。",
      },
      {
        q: "如何确认一个窗口到底挂在哪个容器下？",
        level: "系统",
        a: "dump 容器树，沿窗口节点向上找到所属的 DisplayArea 与 task，再对照 feature 顺序判断层级。同时看容器的可见性与裁剪，确认它是否被父节点影响。只看窗口自己的属性无法回答层级问题，因为顺序是容器给的。",
      },
    ],
    quiz: [
      {
        q: "应用窗口在 WMS 中的挂载位置是？",
        options: [
          "直接挂在 DisplayContent 上",
          "挂在 TaskDisplayArea 里 task 的 Activity 上",
          "挂在状态栏容器上",
          "挂在 RootDisplayArea 上",
        ],
        answer: 1,
        explanation:
          "应用窗口属于 Activity，Activity 属于 task，task 放在 TaskDisplayArea 中，层级由容器树决定。",
      },
      {
        q: "决定系统窗口盖住应用窗口的因素是？",
        options: [
          "窗口类型数值更大",
          "所在 feature 在容器树中更靠上",
          "窗口的标志位更多",
          "窗口的 frame 更大",
        ],
        answer: 1,
        explanation:
          "类型只决定默认进入哪个 feature，绝对层级由 feature 与容器顺序决定，顺序在初始化时固定。",
      },
      {
        q: "task 从分屏迁移到全屏，实际移动的是？",
        options: [
          "单个窗口的 frame",
          "整个容器，触发 reparent 与重新布局",
          "只改 Surface 的缓冲区",
          "只改输入通道",
        ],
        answer: 1,
        explanation:
          "迁移以容器为单位，代价包含图层 reparent、重新布局、Surface 重建与输入归属更新。",
      },
    ],
  },
  {
    id: "wms-screen-recording",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 19,
    title: "录屏链路：MediaProjection 背后的一条虚拟显示",
    subtitle: "VirtualDisplay、合成镜像与安全窗口，以及录屏黑屏、绿屏与泄漏的取证。",
    minutes: 45,
    difficulty: 3,
    tags: ["MediaProjection", "VirtualDisplay", "FLAG_SECURE", "SurfaceControl", "录屏"],
    keyPoints: [
      "MediaProjection 创建的是 VirtualDisplay，内容由合成器镜像到应用的输出 Surface。",
      "虚拟屏的生命周期由创建者负责，release 顺序错或漏掉会持续占用合成与内存。",
      "FLAG_SECURE 窗口在镜像与截图两条路径上都被排除，应用无法绕过。",
      "分辨率、dpi 与帧率决定合成与编码成本，是发热与掉帧的主要旋钮。",
      "取证看 dumpsys display 的虚拟屏、dumpsys media_projection 的活跃会话与图层列表。",
    ],
    sections: [
      {
        type: "p",
        text: "系统级录屏不是截取屏幕像素这么简单：应用通过 MediaProjection 拿到授权，MediaProjectionManager 用这个授权创建一个 VirtualDisplay，SurfaceFlinger 把目标显示的内容合成到虚拟屏的缓冲区上，应用再从输出 Surface 读取。整条链路跨三个进程：应用、system_server 与 SurfaceFlinger。黑屏、绿屏、只录到一层窗口、录到一半卡住，分别对应链路上的不同环节。理解虚拟显示与安全窗口的关系，才能解释为什么录不到支付页面，以及为什么自己的悬浮窗也没了。这条链路的每一段都有独立的失败模式，分开验证比整体重试有效。录屏的稳定性取决于最弱的一环，而不是分辨率。",
      },
      {
        type: "h",
        text: "一次录屏的建立与释放",
      },
      {
        type: "p",
        text: "申请时系统弹授权框，用户同意后应用拿到结果 Intent，用 getMediaProjection 得到 MediaProjection，再 createVirtualDisplay 传入宽高、dpi、标志位与输出 Surface。系统内部创建逻辑显示与合成图层，合成器把目标显示镜像过来。标志位决定是否镜像、是否公开、是否只录自身内容；公开的虚拟屏对其他应用可见。分辨率与 dpi 直接影响合成成本：4K 镜像比 1080p 贵得多，缩放由合成器完成。输出 Surface 通常来自编码器的输入 Surface 或 ImageReader。虚拟屏的宽高比必须与目标显示一致，否则镜像会被拉伸，编码器还要多做一次缩放。",
      },
      {
        type: "p",
        text: "停止时按顺序释放：先 release 虚拟屏，再释放输出 Surface，最后 stop 掉 projection。漏掉任何一步，虚拟屏会留在 dumpsys 里持续被合成、持续耗电；授权令牌还可能被系统回收，导致下次创建直接失败。Android 14 起前台服务类型与录屏权限更严格，后台启动会被拒绝。进程被杀时系统会清理虚拟屏，但进程存活而对象泄漏不会，这也是长时间运行后发热的常见原因。授权令牌有有效期，长时间后台录制后重新创建可能失败，需要重新走一次授权流程。录制期间被切到后台时，部分版本会暂停镜像，回到前台后要检查会话是否仍然有效。",
      },
      {
        type: "code",
        title: "创建与按序释放",
        language: "java",
        code: "MediaProjectionManager manager =\n        (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);\nMediaProjection projection = manager.getMediaProjection(resultCode, data);\n\nVirtualDisplay display = projection.createVirtualDisplay(\n        \"capture\", width, height, densityDpi,\n        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,\n        encoderSurface, null, handler);\n\n// 顺序：虚拟屏 -> 输出 Surface -> projection\ndisplay.release();\nencoderSurface.release();\nprojection.stop();",
      },
      {
        type: "h",
        text: "安全窗口与两条取帧路径",
      },
      {
        type: "p",
        text: "FLAG_SECURE 的窗口不会出现在任何截屏或录屏输出里：合成时安全图层被排除，虚拟屏上对应区域是黑的。这是系统级保证，应用无法绕过，用 SurfaceControl 截图也一样。取帧有两条路径：虚拟屏镜像适合连续录制，SurfaceControl 截图适合单帧，且可以指定区域、缩放或特定图层。Android 14 起部分设备支持单个 task 的录制，由 Shell 提供，权限更高。两条路径的权限模型不同，混用会得到意料之外的黑块或空图。安全窗口是系统级约定，绕过的尝试既不合法也不稳定，产品设计应直接接受这一限制。对安全内容的处理只能放在产品层，例如提前提示用户此页面不会被录制。取帧路径选错，会让本该清晰的截图变成压缩后的视频帧。",
      },
      {
        type: "table",
        headers: ["维度", "虚拟屏镜像", "SurfaceControl 截图"],
        rows: [
          ["用途", "连续录屏", "单帧截图"],
          ["数据源", "合成后的显示", "指定图层或显示"],
          ["安全窗口", "黑块", "黑块"],
          ["帧率", "受合成与编码限制", "单次"],
          ["权限", "MediaProjection 授权", "系统或特殊权限"],
          ["缩放", "由虚拟屏参数决定", "由请求参数决定"],
          ["典型问题", "黑屏、卡顿、绿屏", "空图、区域不对"],
          ["生命周期", "显式释放", "单次调用"],
          ["多显示", "每个显示独立创建", "可指定显示"],
          ["隐私边界", "用户授权", "系统授权"],
        ],
      },
      {
        type: "p",
        text: "黑屏先分三类：权限没拿到，创建返回空或抛异常；安全内容，局部黑而不是全黑；输出 Surface 配置错，全黑或绿屏，多为格式与宽高不匹配。绿屏常见于编码器的颜色格式与虚拟屏输出不一致。卡顿看合成耗时与编码耗时：镜像分辨率过高、码率过大，或者同时在做别的图形工作都会拖慢。dumpsys display 能看到虚拟屏尺寸与状态，dumpsys media_projection 能看到活跃会话与包名，图层列表能看到虚拟屏图层是否存在。定位只录到一层窗口时，检查虚拟屏标志是否设了只录自身内容，以及是否有另一个录屏在占用。权限看授权结果，会话看 projection 状态，图层看是否存在，编码看首帧回调。如果 dumpsys 里连虚拟屏都没有，问题在授权之前，不必继续查合成。录制内容如果包含系统界面，通知栏与导航栏也会进入画面，需要在产品上说明。",
      },
      {
        type: "h",
        text: "隐私与工程约束",
      },
      {
        type: "p",
        text: "隐私与合规是这条链路的硬约束：每次录制都要有明确授权与可见提示，前台服务类型声明正确，不要把授权令牌传给其他进程。企业应用还要考虑录制内容的水印与留存期限。技术上能做到的事不代表产品上可以做，这条边界比任何性能优化都重要。工程上建议把录屏封装成带状态机的组件：申请、创建、录制、停止、异常清理各有明确入口，任何一步失败都能回到初始状态，避免出现半开半关的虚拟屏。状态机之外，还要给用户一个随时停止的入口。温度与电量是长录制的隐性成本，按需录制与分段保存比一次录到底更稳。多用户与工作资料下，录屏会话归属于发起者，切换用户会让虚拟屏失效。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "录制是隐私边界",
        text: "FLAG_SECURE 是系统级保护，不要试图绕过，也不要把授权令牌跨进程传递。每次录制都要有可见提示与明确授权，异常路径也要释放虚拟屏，否则泄漏的是电量与用户的信任。信任一旦失去，功能做得再好也补不回来。",
      },
    ],
    interview: [
      {
        q: "MediaProjection 录屏的完整链路是什么？",
        level: "高频",
        a: "应用申请授权，拿到 MediaProjection，创建 VirtualDisplay 并绑定输出 Surface；system_server 侧的显示服务创建逻辑显示，合成器为它建图层并把目标显示镜像过来，编码器把缓冲区编成视频。停止时依次释放虚拟屏、输出 Surface 与 projection。任一环节缺失都会表现为黑屏或资源泄漏。",
      },
      {
        q: "为什么支付页面录出来是黑的？",
        level: "高频",
        a: "支付类窗口通常设置了安全标志，合成时该图层被排除，虚拟屏上对应区域就是黑的。这是系统级保护，普通应用无法绕过，截图与录屏两条路径都一样。看到局部黑块而不是全黑，基本可以确定是安全窗口，而不是权限或配置问题。",
      },
      {
        q: "虚拟屏泄漏有什么症状？",
        level: "进阶",
        a: "dumpsys 里能看到创建者早已退出页面的虚拟屏仍处于开启状态，设备持续发热、帧率下降，甚至出现莫名的配置变化。原因是创建者没有 release，合成器仍在为它工作。修复是保证生命周期成对，异常路径也要清理，并在页面销毁时检查会话是否还活着。",
      },
      {
        q: "录屏卡顿应该先调什么？",
        level: "进阶",
        a: "先降镜像分辨率与帧率，再降码率。合成成本与像素数近似线性，编码成本与分辨率、帧率、码率都相关。很多卡顿不是编码器慢，而是同时在做高负载的图形工作，或虚拟屏尺寸设成了显示的原生 4K。用合成与编码的耗时切片确认瓶颈再调参数，比盲目降码率有效。",
      },
      {
        q: "单个 task 录制与整屏录制有什么不同？",
        level: "系统",
        a: "整屏录制通过虚拟屏镜像整个显示，包含所有可见窗口；单 task 录制由系统 Shell 提供，只合成指定 task 的内容，权限更高，普通应用拿不到。前者受安全窗口与系统 UI 影响，后者更适合应用内取证，但可用性取决于系统版本与厂商实现。",
      },
      {
        q: "如何验证录屏功能在异常路径下也能正确清理？",
        level: "系统",
        a: "覆盖授权拒绝、创建失败、编码器异常、页面销毁、进程被回收与息屏等场景，每次之后检查 dumpsys 中是否还有该包的虚拟屏，以及 fd 与线程是否回落。再叠加长时间录制与前后台切换，确认没有半开半关的会话。清理逻辑要幂等，重复调用不报错。",
      },
    ],
    quiz: [
      {
        q: "MediaProjection 录屏实际创建的显示对象是？",
        options: [
          "物理显示",
          "VirtualDisplay",
          "Presentation",
          "SurfaceView",
        ],
        answer: 1,
        explanation:
          "录屏通过虚拟显示镜像目标显示的内容，再把缓冲区交给编码器；Presentation 是副屏展示，不是录屏机制。",
      },
      {
        q: "录屏停止时正确的释放顺序是？",
        options: [
          "先 stop projection，再释放虚拟屏与 Surface",
          "先释放虚拟屏，再释放输出 Surface，最后 stop projection",
          "只 stop projection 即可",
          "任意顺序都可以",
        ],
        answer: 1,
        explanation:
          "先停掉内容源，再释放输出，最后结束授权。顺序颠倒可能让合成器继续往已释放的 Surface 写。",
      },
      {
        q: "FLAG_SECURE 窗口在录屏中的表现是？",
        options: [
          "正常录制",
          "对应区域为黑块",
          "整个虚拟屏黑屏",
          "录制进程崩溃",
        ],
        answer: 1,
        explanation:
          "安全图层在合成阶段被排除，虚拟屏上只剩黑块；整屏黑更可能是权限或输出配置问题。",
      },
    ],
  },
  {
    id: "wms-embedded-window",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 20,
    title: "嵌入式窗口：SurfaceControlViewHost 与跨进程的视图层级",
    subtitle: "把一棵 View 树嵌进别人的窗口，渲染、输入、坐标与生命周期怎么对齐。",
    minutes: 52,
    difficulty: 3,
    tags: ["SurfaceControlViewHost", "SurfacePackage", "嵌入式窗口", "跨进程渲染", "InputChannel"],
    keyPoints: [
      "SurfaceControlViewHost 把渲染与摆放拆到两个进程：一方出图层，一方管位置。",
      "宿主拿到 SurfaceControl 与 InputChannel，必须 reparent 并注册通道，否则白屏或点不到。",
      "坐标以宿主窗口为基准，被嵌入端只在自己的画布坐标里布局，不该知道绝对位置。",
      "输入通过通道反向传给被嵌入进程，焦点需要显式传递，宿主焦点不等于嵌入视图焦点。",
      "生命周期由双方共同负责，宿主销毁要先释放 SurfacePackage，否则图层与通道泄漏。",
    ],
    sections: [
      {
        type: "p",
        text: "有些界面天然属于另一个进程：网页的渲染进程、系统界面的快捷设置、跨应用浮层、车机的仪表与中控。Android 12 引入 SurfaceControlViewHost，把渲染与摆放分开：被嵌入进程用自己的 View 树画到一块 SurfaceControl 上，宿主进程拿到 SurfaceControl 与 InputChannel，把它挂进自己的窗口。它比 SurfaceView 轻，因为不需要独立窗口令牌；又比 RemoteViews 强，因为它是真正的 View 树。代价是坐标、输入、焦点与生命周期全部跨进程，任何一方理解错都会出现画上去了但点不到、位置对但被裁掉。这种拆分的关键收益是隔离：被嵌入进程崩溃不会带走宿主，宿主重建也不必重启对方。它把两边的崩溃域与重建节奏解耦，但接口必须显式，任何跨进程的隐式约定都要写清楚。",
      },
      {
        type: "h",
        text: "两端的对象与传递",
      },
      {
        type: "p",
        text: "被嵌入端创建 SurfaceControlViewHost，得到视图宿主，把根视图交给它，渲染结果写入一块 SurfaceControl。宿主端通过 SurfacePackage 拿到 SurfaceControl 与 InputChannel，用事务把它 reparent 到自己的容器，再把通道注册到自己的输入接收器或交给窗口的视图根。宿主令牌来自宿主窗口，它让嵌入的图层获得正确的显示与权限。两端通过 Binder 传递 SurfacePackage，fd 的所有权随之转移，谁释放谁负责，重复释放会抛异常。视图宿主内部仍然走正常的测量、布局与绘制，只是输出目标从窗口换成了图层。",
      },
      {
        type: "p",
        text: "坐标以宿主为世界。被嵌入的 View 只在自己的画布坐标里布局，宿主决定画布放在哪、多大、是否裁剪、是否随动画移动；被嵌入端不知道自己在屏幕上的绝对位置，也不该知道。输入反过来：宿主把事件通过通道交给被嵌入端，被嵌入端用 View 的命中测试决定谁消费，再把处理结果回传。焦点同理，宿主窗口获得焦点不代表嵌入的 View 获得焦点，需要显式传递，否则键盘与无障碍都会失效。宿主令牌出错时，图层可能可见但不接收输入，因为显示归属与输入归属是两套数据。坐标换算要经过宿主的图层变换，不能直接拿屏幕坐标做命中测试。",
      },
      {
        type: "code",
        title: "宿主侧挂载 SurfacePackage",
        language: "java",
        code: "SurfacePackage pkg = remoteView.getSurfacePackage();\nSurfaceControl layer = pkg.getSurfaceControl();\nInputChannel channel = pkg.getInputChannel();\n\ntry (SurfaceControl.Transaction t = new SurfaceControl.Transaction()) {\n    t.reparent(layer, hostContainer)\n     .setPosition(layer, x, y)\n     .setCrop(layer, cropRect)\n     .setVisibility(layer, true);\n    t.apply();\n}\n// channel 必须注册到带 Looper 的接收器，否则嵌入内容收不到触摸",
      },
      {
        type: "h",
        text: "渲染与合成的边界",
      },
      {
        type: "p",
        text: "被嵌入的 View 树由独立进程渲染，合成由系统完成。它的图层是宿主窗口层级里的子节点，因此宿主窗口的透明度、裁剪与圆角会作用到它；反过来，它不能超出宿主窗口，也不能独立于宿主做转场。层级由宿主决定：reparent 到哪个容器、在容器内什么位置，决定了它与其他子节点的先后。宿主窗口的转场会带着嵌入图层一起动，被嵌入端无法单独动画。跨显示嵌入要重新创建，因为显示与令牌绑定。嵌入多块图层会增加合成层数，超过硬件层数会退化为图形合成，掉帧随之出现。裁剪用图层的裁剪矩形而不是 View 的裁剪，后者只影响绘制，不影响合成范围。",
      },
      {
        type: "table",
        headers: ["方式", "渲染进程", "输入路径", "坐标基准", "典型场景"],
        rows: [
          ["SurfaceControlViewHost", "独立进程", "通道回传", "宿主窗口", "系统界面与跨进程浮层"],
          ["SurfaceView", "同进程", "窗口内分发", "窗口", "视频与相机预览"],
          ["TextureView", "同进程", "窗口内分发", "窗口", "需要变换的动画"],
          ["Presentation", "独立窗口", "独立通道", "显示", "副屏展示"],
          ["RemoteViews", "宿主进程", "宿主", "宿主", "通知与小组件"],
          ["VirtualDisplay", "独立显示", "独立", "显示", "录屏与投屏"],
          ["独立 Activity", "独立窗口", "独立", "显示", "跨应用跳转"],
          ["WebView", "渲染进程", "宿主", "宿主", "网页内容"],
        ],
      },
      {
        type: "p",
        text: "生命周期由双方共同负责。宿主销毁时必须先释放 SurfacePackage 并移除图层，否则被嵌入进程的 View 会继续渲染，通道也不会关闭；被嵌入端要监听宿主分离并释放宿主对象。常见故障三类：白屏，图层未挂载或尺寸为零；点不到，通道未注册或区域为空；位置漂移，变换与裁剪没有同步更新。多显示下宿主令牌必须与显示匹配，否则图层会落到错误的屏幕。如果宿主窗口被裁剪，嵌入内容也会跟着被裁，这是预期的合成行为。宿主与嵌入端的 dpi 不一致时，内容会被整体缩放，创建时就要统一。多个嵌入会话共存时，图层顺序由宿主统一管理，被嵌入端之间互不可见。释放顺序与创建相反：先移除图层，再释放 SurfacePackage，最后释放视图宿主。",
      },
      {
        type: "h",
        text: "选型与常见故障",
      },
      {
        type: "p",
        text: "选型时先问三个问题：内容是否需要真正的 View 能力、是否需要跨进程隔离、宿主是否愿意承担生命周期管理。如果只是展示静态内容，RemoteViews 或位图更便宜；如果需要独立窗口与独立转场，用 Presentation 或独立 Activity；只有别人的 View 必须画在我的窗口里时，才用嵌入式窗口。它是系统级能力的下放，不是通用组件方案，滥用会让合成与调试复杂度一起上升。如果宿主进程先退出，被嵌入端要能感知分离并自行清理，否则会留下孤儿会话。调试时先确认图层在不在、位置对不对，再确认通道有没有事件，最后才看被嵌入端的视图。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "两块画布，一条通道",
        text: "渲染与被嵌入端分离后，位置、大小与可见性的改动都要在宿主侧完成，被嵌入端改自己的 View 不会改变屏幕位置。反过来，输入只在被嵌入端消费，宿主不能替它判断。任何一方单方面改状态，都会出现画面与交互不一致。",
      },
    ],
    interview: [
      {
        q: "SurfaceControlViewHost 解决了什么问题？",
        level: "高频",
        a: "它让一个进程的 View 树渲染到图层上，由另一个进程决定摆放与合成，兼顾真正的 View 能力与跨进程隔离。传统做法要么用独立窗口，成本高且难嵌入；要么用 RemoteViews，能力受限。它把渲染与摆放拆开，正好适合系统界面与跨进程浮层。",
      },
      {
        q: "宿主拿到 SurfacePackage 后必须做哪几件事？",
        level: "高频",
        a: "取出图层与输入通道，把图层 reparent 到自己的容器，设置位置、裁剪与可见性并提交事务，再把通道注册到带 Looper 的输入接收器。少任何一步都会出问题：不挂载是白屏，不设尺寸是零大小，不注册通道是点不到，不提交事务是看不到变化。",
      },
      {
        q: "嵌入内容的坐标基准是什么？",
        level: "进阶",
        a: "宿主窗口。被嵌入端只在自己的画布坐标里布局，不知道也不该知道自己被放在屏幕的哪里。宿主负责定位、缩放、裁剪与动画。因此嵌入视图里读到的屏幕坐标、触摸坐标都需要宿主侧换算，不能直接当作全局坐标使用。",
      },
      {
        q: "为什么嵌入内容能看见却点不到？",
        level: "进阶",
        a: "最常见是输入通道没有注册，或注册到了没有 Looper 的线程；其次是宿主的容器不可触摸、区域为空，或者图层被别的子节点盖住。画面走合成，输入走通道，两条路径独立，任何一条断了都只表现为一半功能。排查要分别验证图层可见性与通道是否收到事件。",
      },
      {
        q: "宿主重建后嵌入内容白屏，怎么处理？",
        level: "系统",
        a: "宿主重建意味着原来的图层与容器都失效，必须重新获取 SurfacePackage 并重新挂载，旧对象显式释放。不能假设被嵌入端会自动跟过来，也不能复用旧的 SurfaceControl。正确做法是把嵌入关系建模成会话，宿主重建时先销毁旧会话，再建立新会话。",
      },
      {
        q: "什么时候不该用嵌入式窗口？",
        level: "系统",
        a: "内容简单到用 RemoteViews 或位图就够时不该用；需要独立窗口、独立转场与独立生命周期时，应该用 Presentation 或独立 Activity；同进程内的视频与相机，SurfaceView 更成熟。嵌入式窗口的价值在跨进程隔离加真正的 View 树，缺一条就不划算。",
      },
    ],
    quiz: [
      {
        q: "SurfaceControlViewHost 传递给宿主的两个核心对象是？",
        options: [
          "位图与 Binder",
          "SurfaceControl 与 InputChannel",
          "View 与窗口令牌",
          "纹理与 Looper",
        ],
        answer: 1,
        explanation:
          "图层负责画面，通道负责输入；宿主必须把两者分别挂载与注册，缺一不可。",
      },
      {
        q: "嵌入内容超出宿主窗口时会？",
        options: [
          "正常显示在窗口外",
          "被宿主窗口裁剪，不会超出",
          "自动扩大宿主窗口",
          "触发宿主重建",
        ],
        answer: 1,
        explanation:
          "嵌入图层是宿主窗口的子节点，受宿主的裁剪与透明度约束，不能画到宿主之外。",
      },
      {
        q: "宿主销毁时漏掉释放会导致？",
        options: [
          "没有影响",
          "被嵌入端继续渲染，图层与通道泄漏",
          "系统自动回收",
          "宿主进程崩溃",
        ],
        answer: 1,
        explanation:
          "图层与通道的所有权在宿主侧，宿主不释放，另一端会继续渲染并持有通道，形成泄漏。",
      },
    ],
  },
];
export const FRAMEWORK_PLUS2_WMS_B_CHECKS = {
  "wms-input-channel": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "InputChannel 在窗口添加之后如何传递事件？",
      options: [
        "每条事件调用一次 Binder，把 MotionEvent 序列化过去",
        "写入一对预先建立的 socketpair，fd 在建立时已经分发到两端",
        "通过共享内存加信号量通知",
        "通过文件锁加 mmap 轮询",
      ],
      answer: 1,
      explanation:
        "通道在窗口添加时建好，之后事件直接写入 socketpair，避免每条事件一次 IPC；SEQPACKET 保证消息边界，输入侧不会读到半条事件。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "同一窗口的 monitor 通道收到事件后，正确的行为是？",
      options: [
        "必须调用 finishInputEvent，否则会输入 ANR",
        "不能消费，也不参与命中与阻塞分发",
        "可以抢占 normal 通道的事件",
        "会替换 normal 通道成为唯一目标",
      ],
      answer: 1,
      explanation:
        "monitor 通道拿的是副本，只用于观察，不参与命中、不阻塞分发、不消费，也不会收到回执；能消费的只有 normal 通道。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "应用收到 onInputEvent 后没有调用 finishInputEvent，会发生什么？",
      options: [
        "事件被自动标记为已处理",
        "dispatcher 认为未完成，超时后触发输入 ANR",
        "通道立刻断开",
        "下一帧自动重发同一条事件",
      ],
      answer: 1,
      explanation:
        "回执是分发闭环的一部分。没有回执，dispatcher 无法判断事件是否处理完，只能等超时并记一次输入无响应，后续事件也会被拖住。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "injectInputEvent 与真实触摸的关键区别是？",
      options: [
        "注入事件的优先级更高",
        "注入需要 INJECT_EVENTS 权限，按当前焦点重新命中，且不改变真实设备状态",
        "注入会绕过窗口直接送给应用",
        "注入事件不能携带坐标",
      ],
      answer: 1,
      explanation:
        "注入是第三方构造的事件，仍走 dispatcher 的命中逻辑，因此受权限、显示、旋转与坐标系约束；它不会改变真实设备的状态。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "dumpsys input 中某条连接显示 broken，最可能的原因是？",
      options: [
        "应用主线程繁忙",
        "窗口已移除或对端 fd 被关闭",
        "屏幕发生了旋转",
        "输入法刚刚弹出",
      ],
      answer: 1,
      explanation:
        "broken 表示通道的一端已经关闭，通常对应窗口销毁或进程退出。主线程繁忙只会表现为没有回执，不会让连接直接断开。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "某页面滑动列表偶发第一下没反应、第二下正常，且 fd 数量随页面开关单调增长。最可能的根因是？",
      options: [
        "InputEventReceiver 注册在了错误的 Looper 上",
        "InputChannel 被缓存复用，窗口销毁时没有关闭",
        "split touch 被关闭",
        "触摸区域被裁空",
      ],
      answer: 1,
      explanation:
        "fd 数量增长说明通道没有被释放。缓存通道会让 dispatcher 侧持有失效句柄，事件写不进去，表现为首击丢失；Looper 错会表现为所有事件都不回调。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要给无障碍服务做「读出所有触摸位置」的能力，同时不影响业务，正确做法是？",
      options: [
        "注册 normal 通道并转发事件",
        "注册 monitor 通道，只观察不消费",
        "用 injectInputEvent 回放事件",
        "修改目标窗口的 touchableRegion",
      ],
      answer: 1,
      explanation:
        "monitor 通道旁路观察，不参与命中也不阻塞业务；normal 通道会抢走真实事件，注入会额外产生事件并改变交互。",
    },
  ],
  "wms-touchable-region": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "决定一次触摸命中哪个窗口的数据是？",
      options: [
        "窗口的 frame",
        "InputWindowInfo 的 touchableRegion",
        "SurfaceControl 的 crop",
        "View 的可见性",
      ],
      answer: 1,
      explanation:
        "frame 是绘制边界，命中用区域。二者在裁剪、圆角、透明与不可触摸标志上会分叉，只看 frame 会误判。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "alpha 为 0、未声明不可触摸的窗口会？",
      options: [
        "不参与命中",
        "仍然接收触摸",
        "被系统自动移除",
        "自动变成不可触摸",
      ],
      answer: 1,
      explanation:
        "透明度只影响绘制，不影响区域计算。要关闭命中必须显式声明不可触摸，或把区域裁空。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "关闭 split touch 后，多指事件会？",
      options: [
        "每根手指各自命中一个窗口",
        "全部发给第一根手指命中的窗口",
        "被全部丢弃",
        "直接触发输入 ANR",
      ],
      answer: 1,
      explanation:
        "关闭后所有手指都归第一根手指的窗口，即使坐标已经落在别的窗口上；开启时才会各自重新命中。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "手势排除的作用是？",
      options: [
        "让应用吞掉系统的返回手势",
        "声明不希望被系统手势拦截的区域",
        "禁止其他窗口覆盖自己",
        "提升触摸采样率",
      ],
      answer: 1,
      explanation:
        "手势排除是声明式的区域让位，告诉系统这片区域内不抢返回手势；它不是权限，也不能改变层级与采样率。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "悬浮球要求「显示但不挡下层点击」，应该？",
      options: [
        "把 alpha 设为 0",
        "设置不可触摸标志或把区域裁空",
        "把窗口设为不可见",
        "把窗口层级降到最低",
      ],
      answer: 1,
      explanation:
        "命中由区域决定。关闭触摸或裁空区域既保留显示又不抢事件；alpha 为零仍会吃掉点击。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "圆角按钮四个角的外侧仍然可以点击，原因是？",
      options: [
        "View 的点击区域按圆角裁剪了",
        "触摸区域按矩形计算，圆角不参与",
        "SurfaceControl 的 crop 没有生效",
        "touch slop 设得过大",
      ],
      answer: 1,
      explanation:
        "圆角只影响绘制，区域仍是矩形，所以外侧点击会命中；要忽略只能由应用自己做命中测试。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "窗口动画期间点击位置偏移，最可能的原因是？",
      options: [
        "动画改了图层矩阵，但没有同步更新触摸区域",
        "窗口的 displayId 错了",
        "split touch 被开启",
        "挖孔区域被减去了",
      ],
      answer: 0,
      explanation:
        "画面与命中走两套数据。只改矩阵不改区域，画面已经移动而命中还在旧位置，点击就落在旧坐标。",
    },
  ],
  "wms-rotation-letterbox": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "setRequestedOrientation 的作用是？",
      options: [
        "直接设置显示旋转",
        "表达方向倾向，最终由系统策略与传感器决定",
        "锁定传感器不再上报",
        "改变 Configuration 的密度",
      ],
      answer: 1,
      explanation:
        "它只是请求。WMS 会结合策略、多窗口与传感器做决策，可能忽略、延迟或让应用进入兼容容器。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "fixed-to-user-rotation 的含义是？",
      options: [
        "窗口跟随传感器旋转",
        "窗口不随传感器转，内容按用户方向渲染",
        "锁定应用为竖屏",
        "禁止应用进入分屏",
      ],
      answer: 1,
      explanation:
        "它与传感器解耦，画面按用户方向稳定渲染，代价是应用自己处理坐标与输入方向。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "letterbox 出现的直接原因是？",
      options: [
        "应用窗口比显示小，系统用黑边补齐",
        "显示分辨率过低",
        "应用没有声明主题",
        "输入法遮挡了内容",
      ],
      answer: 0,
      explanation:
        "letterbox 是兼容容器：应用不接受目标尺寸，系统保持它的比例，剩余区域填黑。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "letterbox 黑边区域内的触摸会？",
      options: [
        "正常命中应用窗口",
        "按容器坐标换算，黑边不属于应用，因而点不到",
        "被系统直接忽略且不产生事件",
        "触发返回手势",
      ],
      answer: 1,
      explanation:
        "应用窗口只占容器，黑边不在其区域内。事件按容器坐标换算，落在黑边上就不会命中应用。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "旋转 90 度后点击整体偏移 90 度，最可能的原因是？",
      options: [
        "应用又做了一次旋转补偿，与系统换算叠加",
        "窗口被标记为不可触摸",
        "density 发生了变化",
        "输入法弹出改变了 insets",
      ],
      answer: 0,
      explanation:
        "系统已按显示旋转与窗口变换换算一次，应用再补一次就会多转 90 度。打印各坐标系的值即可确认。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "折叠屏展开后布局错位，但 rotation 没有变化，应该先查？",
      options: [
        "只监听 rotation 的逻辑漏掉了配置变化",
        "传感器的采样率",
        "屏幕的刷新率",
        "合成器的后端",
      ],
      answer: 0,
      explanation:
        "展开常表现为同一旋转下的尺寸变化。只监听方向会漏掉配置回调，需要用尺寸或窗口指标驱动布局。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "多窗口下把 Configuration.orientation 当作物理方向，会导致？",
      options: [
        "分屏时方向判断错误",
        "density 计算错误",
        "insets 全部丢失",
        "窗口无法获得焦点",
      ],
      answer: 0,
      explanation:
        "该字段描述窗口可用区域的方向，不是设备姿态。分屏时窗口方向可能与设备相反，据此判断会出错。",
    },
  ],
  "wms-window-hierarchy": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "应用窗口在 WMS 中的挂载位置是？",
      options: [
        "直接挂在 DisplayContent 上",
        "挂在 TaskDisplayArea 里 task 的 Activity 上",
        "挂在状态栏容器上",
        "挂在 RootDisplayArea 上",
      ],
      answer: 1,
      explanation:
        "应用窗口属于 Activity，Activity 属于 task，task 放在 TaskDisplayArea 中，层级由容器树逐层决定。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "决定系统窗口能盖住应用窗口的因素是？",
      options: [
        "窗口类型数值更大",
        "所在 feature 在容器树中更靠上",
        "窗口的标志位更多",
        "窗口的 frame 更大",
      ],
      answer: 1,
      explanation:
        "类型只决定默认进入哪个 feature，绝对层级由 feature 与容器顺序决定，顺序在初始化时固定。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "在同一 feature 内调整窗口层级，需要什么条件？",
      options: [
        "任意应用都可以调整",
        "需要相应权限，否则被拒绝或静默忽略",
        "只要窗口可见即可",
        "只要窗口是系统类型即可",
      ],
      answer: 1,
      explanation:
        "层级调整涉及权限与容器约束，普通应用无法越过 feature 边界，同 feature 内也要看调用者身份。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "父容器不可见时，子窗口会怎样？",
      options: [
        "仍然正常显示",
        "不显示，可见性从容器向下传递",
        "自动迁移到别的容器",
        "被系统移除",
      ],
      answer: 1,
      explanation:
        "可见性与裁剪由容器向下传递。子窗口自身标志为真也没用，父容器隐藏后它不会出现在合成结果里。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "task 从分屏迁移到全屏，实际移动的是？",
      options: [
        "单个窗口的 frame",
        "整个容器，触发 reparent 与重新布局",
        "只改 Surface 的缓冲区",
        "只改输入通道",
      ],
      answer: 1,
      explanation:
        "迁移以容器为单位，代价包含图层 reparent、重新布局、Surface 重建与输入归属更新，不只改一个尺寸。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "把窗口加进一个被隐藏的容器后，日志显示可见但屏幕没有内容，根因是？",
      options: [
        "窗口的 alpha 为 0",
        "容器不可见，可见性向下传递",
        "窗口没有 Surface",
        "输入通道 broken",
      ],
      answer: 1,
      explanation:
        "容器隐藏会连带隐藏子窗口，窗口自身的可见标志不决定最终结果。先查容器可见性再看窗口。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "在多个显示之间移动窗口，为什么不能只做 reparent？",
      options: [
        "跨显示需要重新创建图层与通道，容器树不同",
        "reparent 会丢失缓冲区内容",
        "事务不支持跨进程调用",
        "每个显示没有独立的合成器",
      ],
      answer: 0,
      explanation:
        "每个显示有独立的容器树与显示归属，图层、通道与配置都要跟着换。跨树移动需要重建而不是简单换父节点。",
    },
  ],
  "wms-screen-recording": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "MediaProjection 录屏实际创建的显示对象是？",
      options: [
        "物理显示",
        "VirtualDisplay",
        "Presentation",
        "SurfaceView",
      ],
      answer: 1,
      explanation:
        "录屏通过虚拟显示镜像目标显示，再把缓冲区交给编码器；Presentation 是副屏展示，不是录屏机制。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "录屏停止时正确的释放顺序是？",
      options: [
        "先 stop projection，再释放虚拟屏与输出 Surface",
        "先释放虚拟屏，再释放输出 Surface，最后 stop projection",
        "只 stop projection 即可",
        "任意顺序都可以",
      ],
      answer: 1,
      explanation:
        "先停内容源，再释放输出，最后结束授权。顺序颠倒可能让合成器继续往已释放的 Surface 写。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "FLAG_SECURE 窗口在录屏中的表现是？",
      options: [
        "正常录制",
        "对应区域为黑块",
        "整个虚拟屏黑屏",
        "录制进程崩溃",
      ],
      answer: 1,
      explanation:
        "安全图层在合成阶段被排除，虚拟屏上只剩黑块；整屏黑更可能是权限或输出配置问题。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "虚拟屏镜像与 SurfaceControl 截图的关键区别是？",
      options: [
        "前者连续取帧，后者单帧",
        "前者不需要任何授权",
        "后者不能指定区域",
        "后者不受安全窗口限制",
      ],
      answer: 0,
      explanation:
        "镜像适合连续录制，截图适合单帧且可指定区域与图层。两者都受安全窗口限制，权限模型不同。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "dumpsys 里发现有虚拟屏一直存在，最先怀疑？",
      options: [
        "编码器码率过高",
        "创建者没有释放，虚拟屏泄漏",
        "合成器重启过",
        "权限被系统回收",
      ],
      answer: 1,
      explanation:
        "虚拟屏由创建者负责释放。残留通常意味着停止路径没走到，合成与内存会一直为它付出成本。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "录屏全黑，但系统界面显示正常，最可能的原因是？",
      options: [
        "虚拟屏输出 Surface 的格式或宽高配置错误",
        "用户没有授权",
        "FLAG_SECURE 生效",
        "设备不支持录屏",
      ],
      answer: 0,
      explanation:
        "授权失败会创建不出虚拟屏，安全窗口是局部黑。全黑且系统正常，多半是输出 Surface 的格式、宽高或 dpi 配错。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "只录到一层窗口，最可能的原因是？",
      options: [
        "虚拟屏标志设成只录自身内容，或有另一个录屏会话占用",
        "镜像分辨率太高",
        "编码器不支持该格式",
        "dpi 设置错误",
      ],
      answer: 0,
      explanation:
        "只录自身内容的标志会排除其他图层，多个录屏会话也会互相影响。分辨率与格式影响画质与性能，不会只留一层。",
    },
  ],
  "wms-embedded-window": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SurfaceControlViewHost 传递给宿主的两个核心对象是？",
      options: [
        "位图与 Binder",
        "SurfaceControl 与 InputChannel",
        "View 与窗口令牌",
        "纹理与 Looper",
      ],
      answer: 1,
      explanation:
        "图层负责画面，通道负责输入。宿主必须分别挂载与注册，任何一条缺失都只表现为一半功能。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "宿主令牌的作用是？",
      options: [
        "加密图层内容",
        "让嵌入的图层获得正确的显示与权限",
        "决定 View 的布局方向",
        "绑定编码器",
      ],
      answer: 1,
      explanation:
        "宿主令牌把嵌入图层与宿主的窗口、显示关联起来，缺少或错配会让图层落到错误的显示或无法参与合成。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "嵌入图层在宿主窗口中的层级由谁决定？",
      options: [
        "被嵌入进程",
        "宿主的 reparent 位置与事务顺序",
        "合成器随机分配",
        "输入通道",
      ],
      answer: 1,
      explanation:
        "reparent 的目标容器与同一事务内的顺序决定它与其他子节点的先后；被嵌入端只负责画自己的内容。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "嵌入内容超出宿主窗口时会？",
      options: [
        "正常显示在窗口外",
        "被宿主窗口裁剪，不会超出",
        "自动扩大宿主窗口",
        "触发宿主重建",
      ],
      answer: 1,
      explanation:
        "嵌入图层是宿主窗口的子节点，受宿主裁剪与透明度约束，不能画到宿主之外。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "宿主销毁时漏掉释放会导致？",
      options: [
        "没有影响",
        "被嵌入端继续渲染，图层与通道泄漏",
        "系统自动回收",
        "宿主进程崩溃",
      ],
      answer: 1,
      explanation:
        "图层与通道的所有权在宿主侧，不释放会让另一端继续渲染并持有通道，形成资源与画面残留。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "嵌入后出现白屏，最应该先查？",
      options: [
        "图层是否已挂载且尺寸非零",
        "设备亮度",
        "编码器码率",
        "输入法状态",
      ],
      answer: 0,
      explanation:
        "白屏首先怀疑没挂载、尺寸为零或事务没提交；亮度与编码器与嵌入式图层无关。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "嵌入内容能看到但点不到，最可能的原因是？",
      options: [
        "输入通道未注册，或触摸区域为空",
        "图层的裁剪过大",
        "宿主窗口透明",
        "displayId 不匹配",
      ],
      answer: 0,
      explanation:
        "画面走合成、输入走通道，两条路径独立。通道没注册或容器不可触摸时，画面正常但事件进不来。",
    },
  ],
};
export const FRAMEWORK_PLUS2_WMS_B_CAPSTONES = {
  "wms-input-channel": {
    title: "场景：打卡页首击失效",
    scenario:
      "考勤应用的打卡按钮在冷启动后第一次点击经常无效，第二次才弹出确认框，线上还收到偶尔整页点不动、锁屏再解锁又恢复的反馈。该页面自定义了一个全屏容器承载网页，并用自建输入接收器处理手势，测试发现进程 fd 数量随进入次数增长。团队有人怀疑网页视图抢焦点，也有人认为是主线程卡顿导致的输入 ANR。",
    questions: [
      {
        q: "要区分事件没发到应用与应用没有回执，最直接的证据是？",
        options: [
          "dumpsys input 的连接状态与 finishInputEvent 记录",
          "应用的冷启动耗时",
          "屏幕刷新率",
          "网页视图的版本号",
        ],
        answer: 0,
        explanation:
          "连接状态说明分发侧是否送达，回执记录说明应用是否处理完。两者组合才能把责任划到具体一侧，其余指标都回答不了这个问题。",
      },
      {
        q: "fd 随进入次数增长说明什么？",
        options: [
          "正常的缓存行为",
          "通道随页面创建但没有关闭，存在泄漏",
          "网页视图的内存增长",
          "系统 fd 上限太小",
        ],
        answer: 1,
        explanation:
          "通道建立时分配 fd，销毁时必须关闭。单调增长说明释放路径没走到，泄漏的通道还会让后续事件写入失效句柄。",
      },
      {
        q: "修复与回归的正确组合是？",
        options: [
          "提高主线程优先级",
          "通道随窗口成对关闭，去掉自建接收器，并用自动化覆盖冷启动首击",
          "禁用网页视图改用原生页面",
          "把点击监听到 native 层",
        ],
        answer: 1,
        explanation:
          "根因是通道生命周期与接收器归属，修复要成对释放并让框架管理通道；回归必须覆盖冷启动首击与反复进入退出，才能验证泄漏与首击同时消失。",
      },
    ],
  },
  "wms-touchable-region": {
    title: "场景：悬浮字幕挡住了播放器",
    scenario:
      "视频应用的悬浮字幕窗口在播放器上显示弹幕，用户反馈字幕区域内的点击全部失效，包括播放器中央的暂停按钮，把字幕改成半透明后问题依旧。另有用户反馈分屏时两根手指分别拖动两个窗口，导致播放器被拖到一半。团队一度认为是对字幕窗口设置不可获取焦点标志引起的。",
    questions: [
      {
        q: "字幕挡住点击的直接原因是？",
        options: [
          "字幕窗口的触摸区域覆盖了播放器，且自身可触摸",
          "字幕窗口获得了焦点",
          "字幕窗口的透明度太高",
          "播放器被标记为不可触摸",
        ],
        answer: 0,
        explanation:
          "命中按区域从顶层往下找，字幕区域覆盖播放器就会先吃掉事件。焦点与透明度都不改变命中顺序。",
      },
      {
        q: "要让字幕可见但不挡点击，正确做法是？",
        options: [
          "把透明度设为 0",
          "设置不可触摸标志，或把触摸区域裁到文字范围",
          "把字幕窗口层级降到最低",
          "把字幕改成短暂提示",
        ],
        answer: 1,
        explanation:
          "关闭触摸或缩小区域都保留显示而去掉命中；降层级会让字幕被播放器盖住，透明仍然吃掉事件。",
      },
      {
        q: "分屏下两指分别拖动两个窗口，与哪个机制有关？",
        options: [
          "split touch",
          "手势排除",
          "letterbox",
          "事务提交",
        ],
        answer: 0,
        explanation:
          "split touch 让后续手指按坐标重新命中，因此可能落到另一个窗口；关闭后所有手指归第一根手指的窗口。",
      },
    ],
  },
  "wms-rotation-letterbox": {
    title: "场景：相机页转屏后预览错位",
    scenario:
      "相机应用在部分机型上从竖屏转到横屏后，预览画面被拉伸，点击快门的位置向右偏移约一个快门宽度；折叠屏展开时方向没变，但预览被裁掉一截。日志显示 rotation 从 0 变到 90，Activity 没有重建，应用自己在预览控件上做了一次旋转补偿，且该问题在相邻两个系统版本上表现不同。",
    questions: [
      {
        q: "点击偏移最可能的原因是？",
        options: [
          "应用补偿旋转与系统坐标换算叠加",
          "快门按钮尺寸太小",
          "density 发生了变化",
          "insets 丢失",
        ],
        answer: 0,
        explanation:
          "系统已经把事件换算到窗口坐标，应用再补一次就多转一次。打印原始坐标、窗口坐标与视图坐标即可确认叠加发生在上游还是应用侧。",
      },
      {
        q: "折叠屏展开后预览被裁，应该检查？",
        options: [
          "只监听 rotation 的逻辑漏掉了配置变化",
          "传感器精度",
          "屏幕刷新率",
          "相机硬件",
        ],
        answer: 0,
        explanation:
          "展开改变了窗口尺寸却没有改变旋转。只按方向处理布局的应用会继续用旧尺寸，预览因此被裁。",
      },
      {
        q: "验证修复最有效的组合是？",
        options: [
          "只测竖屏",
          "覆盖旋转、折叠、分屏与不同系统版本，断言预览比例与点击命中",
          "只看日志有无异常",
          "随机点击跑一轮",
        ],
        answer: 1,
        explanation:
          "问题同时涉及旋转、尺寸变化与版本差异，回归必须覆盖这三类组合并断言比例与命中位置，否则只能验证其中一条路径。",
      },
    ],
  },
  "wms-window-hierarchy": {
    title: "场景：全局提示盖不住导航栏",
    scenario:
      "定制系统里新增了一个全局提示窗口，用应用悬浮窗类型添加，期望盖住导航栏与状态栏，实际总被系统栏压住，把类型调大后仍然无效。另一个问题是横屏游戏时提示窗口跟着 task 迁移后消失，日志显示窗口自身仍然可见。团队打算用反射修改窗口管理器的内部字段。",
    questions: [
      {
        q: "窗口压不住系统栏的根本原因是？",
        options: [
          "类型数值不够大",
          "所在 feature 在容器树中低于系统窗口 feature",
          "窗口没有获得焦点",
          "缺少布局越界标志",
        ],
        answer: 1,
        explanation:
          "绝对层级由 feature 顺序决定，类型只决定默认进哪个 feature。应用无法把自己的窗口放进系统 feature，调类型与标志都没用。",
      },
      {
        q: "task 迁移后窗口消失，最可能是？",
        options: [
          "窗口被移到了不可见的容器",
          "窗口被销毁",
          "图层泄漏",
          "输入通道断开",
        ],
        answer: 0,
        explanation:
          "迁移移动的是容器，容器被隐藏或替换时子窗口跟着不可见，但窗口对象仍然存在，所以日志里仍显示可见。",
      },
      {
        q: "正确的修复方向是？",
        options: [
          "反射修改内部字段",
          "把窗口放进正确的系统 feature，或由系统界面承载",
          "继续提高层级数值",
          "禁用导航栏",
        ],
        answer: 1,
        explanation:
          "层级由容器顺序决定，正确路径是换容器或由有权限的进程承载；反射改内部字段在版本升级时会失效，也可能被系统校验拒绝。",
      },
    ],
  },
  "wms-screen-recording": {
    title: "场景：客服录屏上线后投诉不断",
    scenario:
      "客服应用加入屏幕录制用于工单取证，上线后出现三类投诉：部分用户录出来全黑；录支付页面时只有一块黑；长时间录制后手机发烫、帧率下降。日志显示授权成功、虚拟屏创建成功，dumpsys 里能看到多个虚拟屏同时存在，其中一些的创建者早已退出页面。产品还希望把录屏内容用于质检抽查。",
    questions: [
      {
        q: "支付页面录成黑块，原因是？",
        options: [
          "安全标志使该图层不进入录屏输出",
          "编码器不支持该分辨率",
          "用户拒绝了授权",
          "虚拟屏参数设错",
        ],
        answer: 0,
        explanation:
          "安全窗口在合成阶段被排除，录屏上对应区域为黑。这是系统级保护，整屏黑才是权限或输出配置问题。",
      },
      {
        q: "dumpsys 里多个虚拟屏残留说明？",
        options: [
          "系统缺陷",
          "创建者未释放，存在泄漏",
          "编码器复用",
          "权限被回收",
        ],
        answer: 1,
        explanation:
          "虚拟屏由创建者释放。页面退出后仍存在，说明停止路径没走完，合成与内存会持续为它付出成本。",
      },
      {
        q: "降低发热与掉帧最有效的组合是？",
        options: [
          "提高码率保证清晰度",
          "降低镜像分辨率与帧率、及时释放虚拟屏，并按需录制",
          "改用截图轮询",
          "关闭硬件编码",
        ],
        answer: 1,
        explanation:
          "合成与编码成本都随像素与帧率上升，及时释放避免后台空转，按需录制减少总时长，三者叠加才有明显效果。",
      },
    ],
  },
  "wms-embedded-window": {
    title: "场景：把第三方地图嵌进车机主界面",
    scenario:
      "车机项目要把导航组件的地图视图嵌进主界面，同时保持主界面自己的转场与裁剪。团队用嵌入式窗口把地图进程的视图嵌进来，结果地图显示在左上角、超出卡片的部分没有被裁掉、点击地图没有反应；息屏再亮屏后地图白屏。地图进程与主界面进程生命周期不同，主界面重建时地图进程仍然存活。",
    questions: [
      {
        q: "地图显示在左上角且未被裁剪，最可能的原因是？",
        options: [
          "reparent 后没有设置位置与裁剪，或事务没有提交",
          "地图进程的 dpi 不对",
          "宿主窗口没有焦点",
          "图层不支持裁剪",
        ],
        answer: 0,
        explanation:
          "位置、裁剪与可见性都由宿主在事务里设置。缺一步就停在默认位置与默认大小，与地图进程无关。",
      },
      {
        q: "点击地图无反应，应优先检查？",
        options: [
          "输入通道是否注册到宿主的输入接收器",
          "地图的缩放级别",
          "宿主窗口的透明度",
          "屏幕刷新率",
        ],
        answer: 0,
        explanation:
          "画面走合成、输入走通道。通道没注册或注册到没有 Looper 的线程时，画面正常但事件进不来。",
      },
      {
        q: "息屏后白屏、宿主重建后地图仍在，正确的处理是？",
        options: [
          "让地图进程重启",
          "宿主重建时重新获取 SurfacePackage 并重建视图宿主，旧对象显式释放",
          "把地图改成截图",
          "提高图层的像素格式",
        ],
        answer: 1,
        explanation:
          "图层与容器属于宿主会话，重建后旧图层失效必须重新建立。被嵌入端要监听分离并释放，否则地图进程会一直渲染旧会话。",
      },
    ],
  },
};
