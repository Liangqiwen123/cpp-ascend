// Native Atlas · Android Framework 深挖（WMS 与显示 / PMS 与安装）
// 与 framework.js 同一套 schema：sections 只用 p / h / code / callout / table / list 六种块。
// 这一组主题聚焦「一次准入、一次提交、一次扫描」内部的因果链，
// 只描述稳定架构与版本差异，不绑定具体行号。

export const FRAMEWORK_WMS_PMS_TOPICS = [
  {
    id: "wms-window",
    domainId: "framework",
    module: "WMS 与显示",
    title: "WMS 的窗口账本：WindowToken、addWindow 与 relayout 的三次裁决",
    subtitle: "窗口不是一个矩形，而是一份被 token 担保、被 z-order 排序、被权限过滤的系统资源。",
    minutes: 48,
    difficulty: 3,
    tags: ["WindowManagerService", "WindowToken", "addWindow", "relayout", "z-order"],
    keyPoints: [
      "WindowManagerGlobal 是进程侧的唯一入口，WMS 是系统侧的权威，两者通过 IWindowSession 与 IWindow 双向绑定，窗口状态因此有两份副本。",
      "WindowToken 是窗口的担保人：它证明这块显示区域归某个 Activity、输入法或系统组件管理，token 失效后名下窗口必须一起消失。",
      "addWindow 是一次准入审查：type、权限、token、display 与 session 逐项校验，任何一项失败都返回错误码而不是创建半个窗口。",
      "relayout 只在首帧、参数变化或尺寸可能变化时发生，它把应用的期望尺寸与 WMS 的策略合成最终 frame，并顺带返回 Surface。",
      "z-order 不是单一数字，而是 type 决定的基准层加父子树上的相对位置；被盖住、点不动的根因通常在这棵树里，而不在绘制。",
    ],
    sections: [
      {
        type: "p",
        text: "WMS 管理的不是 View，而是「谁可以在哪块屏幕上、以什么层级、接收什么输入」的许可。应用进程里看到的是 WindowManagerGlobal 与 ViewRootImpl，系统进程里看到的是 WindowState、WindowToken 与一棵 DisplayArea 树，SurfaceFlinger 里看到的则是一组 SurfaceControl 图层。三份状态通过 binder 调用与 transaction 保持同步，任何一份落后，用户看到的就是黑屏、错位或点不动。把这三份状态分开看，才能理解为什么「addView 成功」不等于「窗口可见」，也才能解释为什么 Activity 已经销毁，悬浮窗还能留在屏幕上。这条链上的每个判断都应以某份状态为依据，而不是靠猜。",
      },
      {
        type: "h",
        text: "三份状态：进程侧、系统侧与图层侧",
      },
      {
        type: "p",
        text: "WindowManagerGlobal 在每个进程里是单例，持有 mViews、mRoots、mParams 与 mDyingViews 四个数组，分别对应根 View、ViewRootImpl、LayoutParams 与待销毁窗口。addView 时它创建 ViewRootImpl 并把三元组追加进去；removeView 时先把窗口移入 mDyingViews，等下一帧确认 Surface 释放后再真正删除。这个延迟删除是很多 WindowLeaked 误报的来源：removeView 已经调用，但 ViewRootImpl 还没走完 die，dumpsys 里仍能看到窗口。系统侧的账本由 WMS 维护：mWindowMap 以窗口的 client binder 为键保存 WindowState，RootWindowContainer 之下是按显示区组织的树。WindowState 记录 attrs、frame、mBaseLayer、mHasSurface、mViewVisibility 与 mClient；图层侧则是 WMS 通过 SurfaceSession 创建的 SurfaceControl，应用拿到 Surface 后往里画。WindowState 是权威副本，WindowToken 是生命周期锚点，SurfaceControl 是像素载体。三份状态之间没有事务性同步，只有先后顺序，短暂的不一致是常态，取证要抓稳定态。",
      },
      {
        type: "p",
        text: "WindowToken 的本质是「显示区域的经营权」。Activity 的 token 来自 ActivityRecord，Dialog 与 PopupWindow 必须挂到所属 Activity 的 token 上；输入法、状态栏、Wallpaper 各有自己的 token 类型。WMS 在 addWindow 时先按 attrs.token 找到 WindowToken，找不到就返回 ADD_BAD_APP_TOKEN，子窗口挂错父窗口则返回 ADD_BAD_SUBWINDOW_TOKEN，应用侧看到的就是 BadTokenException。token 还承担级联清理：Activity 的 token 被移除时，WMS 会把名下所有子窗口一起摘掉，所以「Activity 退了但窗口还在」通常不是 token 泄漏，而是窗口压根没挂在这个 token 上，比如用了 application context 或系统窗口类型。用 application context 加系统窗口能成功，但窗口会活到进程死亡，生命周期责任完全落在开发者身上。Android 11 之后 WindowContext 把「一块显示区域」抽象成可查询的上下文，但 token 的归属规则没有变。token 的类型还决定窗口能否跨显示区移动，系统窗口与 Activity 窗口在这方面的规则并不相同。",
      },
      {
        type: "code",
        title: "系统窗口：权限、token 与生命周期的边界",
        language: "java",
        code: `// 悬浮窗的 token 由 WMS 分配，不随 Activity 销毁，必须自己管生命周期
if (!Settings.canDrawOverlays(context)) {
    Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
    intent.setData(Uri.parse("package:" + context.getPackageName()));
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    context.startActivity(intent);
    return;
}

WindowManager wm = (WindowManager) context.getSystemService(WINDOW_SERVICE);
WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT);
lp.gravity = Gravity.TOP | Gravity.START;

wm.addView(overlayView, lp);
// 页面或进程退出时必须显式移除，否则窗口一直存在
wm.removeViewImmediate(overlayView);`,
      },
      {
        type: "h",
        text: "addWindow：一次准入审查",
      },
      {
        type: "p",
        text: "addWindow 的顺序决定了错误码的含义。WMS 先做 checkAddPermission：窗口 type 落在应用区间就要求调用方是应用自身，落在系统区间就检查 INTERNAL_SYSTEM_WINDOW 或对应的 signature 权限；TYPE_APPLICATION_OVERLAY 走 SYSTEM_ALERT_WINDOW 的 appop 通道，用户没授权时返回 ADD_PERMISSION_DENIED。接着解析 displayId，找不到显示设备返回 ADD_INVALID_DISPLAY，然后才是 token 校验、session 绑定、输入通道创建与 WindowState 挂载。每一步失败都会在返回前清掉已分配的资源，所以不会出现「窗口加了一半」的状态。真正容易忽略的是「权限通过但策略拒绝」：企业设备可能禁用 overlay，系统可能在锁屏或分屏限制新窗口，后台启动限制会让没有可见 Activity 的应用加窗口失败。这些拒绝不一定抛异常，有时只是窗口不可见或立即被移除。",
      },
      {
        type: "table",
        headers: ["现象", "WMS 侧原因", "确认方式"],
        rows: [
          ["BadTokenException", "token 为空、已失效或类型不匹配", "看该 token 下是否还有窗口"],
          ["窗口存在但不可见", "viewVisibility 为 GONE、被裁切或策略隐藏", "看 isVisible、mHasSurface 与父链"],
          ["addView 成功没显示", "Surface 未创建、frame 为 0 或被遮挡", "看 mFrame、mHasSurface 与图层列表"],
          ["WindowLeaked", "Activity 销毁时窗口未 remove", "logcat 里带 token 的泄漏栈"],
          ["点不动", "touchable region 为空或被 NOT_TOUCHABLE", "看 input 的 touchableRegion"],
        ],
      },
      {
        type: "h",
        text: "relayout：把期望尺寸变成最终 frame",
      },
      {
        type: "p",
        text: "relayout 是应用与 WMS 之间最频繁的同步调用。ViewRootImpl.performTraversals 先 measure/layout，得到期望的宽高，再把 LayoutParams、viewVisibility、insets 与 frame 号一起交给 IWindowSession.relayout。WMS 侧由 WindowState.relayout 调 WindowLayout.computeFrames，综合 gravity、fitInsetsTypes、layoutInDisplayCutoutMode、父子约束与显示区边界，算出最终 frame 与 contentInsets，然后创建或更新 SurfaceControl，把 Surface 与结果一起返回。应用拿到 Surface 后才开始 draw，所以「布局完成」与「有内容」之间还隔着一次跨进程往返。",
      },
      {
        type: "p",
        text: "relayout 不是每帧都发生。首帧、LayoutParams 变化、窗口尺寸可能变化、insets 变化时才会走完整 relayout，普通动画帧只更新 Surface 的 buffer 或 transform。这个区别很重要：如果在动画里反复改 LayoutParams，每一帧都会触发一次同步 binder，WMS 一忙，应用主线程就卡在 relayout 上，表现为掉帧但 CPU 不高。更隐蔽的是 relayout 与 SurfaceFlinger 的 transaction 竞争：WMS 持锁提交 transaction，如果 SF 主线程正忙，提交会被推迟，窗口内容就晚一帧。relayout 的返回值还带 first layout、insets changed、surface size changed 等状态位，应用据此决定是否重新测量或重建 layer；忽略它们，转屏后就可能按旧尺寸绘制。mRelayoutSeq 则用来丢弃过期结果，避免一次慢 relayout 覆盖掉更新的布局。",
      },
      {
        type: "code",
        title: "窗口状态、焦点与图层的分层取证",
        language: "bash",
        code: `# 窗口是否存在、是否有 Surface、frame 与 token 归属
adb shell dumpsys window windows | grep -E "Window #|mToken|mHasSurface|isVisible|mFrame"

# 当前焦点窗口与输入目标
adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp"

# 显示区、窗口层级与屏幕参数
adb shell dumpsys window displays | grep -E "Display:|DisplayArea|mBaseDisplay"
adb shell wm size; adb shell wm density`,
      },
      {
        type: "h",
        text: "z-order 与焦点：树上的位置",
      },
      {
        type: "p",
        text: "z-order 常被说成「谁的 layer 大谁在上」，但 layer 只是结果，真正决定顺序的是树。每个窗口的 type 决定一个基准层：应用窗口在下，子窗口居中，系统窗口在上；同一父节点下的兄弟再按 mSubLayer 与添加顺序排序。Android 12 之后 DisplayArea 把这棵树显式化，Shell 的转场动画通过 reparent 把窗口临时挂到动画容器下，所以「被盖住」可能不是 layer 算错，而是父节点换了或裁切变了。焦点是另一套规则：每个显示区同时只有一个焦点窗口，FLAG_NOT_FOCUSABLE 让窗口退出焦点竞争但不影响触摸，FLAG_NOT_TOUCHABLE 才让它从输入目标里消失。分屏下两个窗口都可见，但只有 top-resumed 的那个有焦点。版本与厂商策略还会决定哪些窗口类型可用、哪些窗口能获得焦点，这是同一段代码在不同设备上表现不同的原因之一。这些状态与规则共同决定窗口能否被看见、被点击，任何一层缺失都会以不同形式暴露。",
      },
      {
        type: "p",
        text: "版本与失败模式值得单独拆开。Android 8 之后，TYPE_SYSTEM_ALERT 等老类型对普通应用关闭，TYPE_APPLICATION_OVERLAY 成为主要出口，并且要过 SYSTEM_ALERT_WINDOW 的 appop；Android 11 引入 WindowContext，让窗口拥有独立于 Activity 的配置；Android 12 引入 DisplayArea 与 Shell 转场，窗口的父子关系在动画期间会被临时改写；Android 13 之后后台启动与 overlay 的限制更严。于是同一个 addView 在不同版本上的结果可能完全不同：老代码在新系统上「成功但永远不可见」，往往不是布局写错，而是权限、appop 或后台策略拒绝。排查顺序应当是先确认窗口是否进入 WMS 的可见列表，再确认 Surface 是否创建，最后才看 View 树与绘制。WindowLeaked 也要分开看：removeView 已调用但 ViewRootImpl 未 die 是延迟删除，不是泄漏；Activity 销毁后窗口仍在，才是真的没 remove。还有一种失败是 relayout 成功但 frame 为 0，通常是父容器不可见或显示区边界算错。窗口问题的取证要抓稳定态，动画中间帧的层级与 frame 并不可信。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "BadTokenException 不是「token 过期」这么简单",
        text: "它可能意味着 token 为空（在 Activity attach 之前 addView）、token 类型不匹配（拿 Activity token 去加系统窗口）、或者 token 已经被 WMS 移除。前两种是代码顺序问题，第三种是生命周期问题。修复方式不是 catch 异常，而是把 addView 放到 onResume 之后、在 onDestroy 里 remove，并确保 Dialog 使用 Activity 的 context。用 application context 能绕过异常，但会把窗口生命周期从 Activity 转移到进程，泄漏风险更高。",
      },
    ],
    interview: [
      {
        q: "WindowManagerGlobal、WindowState 与 WindowToken 三者的关系是什么？",
        level: "高频",
        a: "WindowManagerGlobal 是应用进程里的单例，维护本进程所有根 View、ViewRootImpl 与 LayoutParams，是 addView 的入口。WindowState 是 WMS 在 system_server 里为每个窗口建立的权威记录，保存 attrs、frame、层级与 Surface 状态。WindowToken 则是窗口挂靠的「经营权凭证」，通常来自 ActivityRecord 或系统组件，WMS 用它在 addWindow 时判断这个窗口有没有资格占用目标显示区域。三者通过 IWindowSession 与 IWindow 双向绑定：应用发起请求，WMS 更新 WindowState 并把结果回传，token 失效时整串窗口一起失效。",
      },
      {
        q: "为什么在 Activity 销毁后 addView 会抛 BadTokenException？",
        level: "高频",
        a: "WMS 要求每个窗口挂在有效的 WindowToken 上，Activity 的 token 在 ActivityRecord 被移除时一并失效，WMS 会清理它名下的窗口。此后再拿这个 token 调 addWindow，token 查找失败或类型校验不通过，就返回 ADD_BAD_APP_TOKEN，应用侧转成 BadTokenException。常见触发点是在异步回调里 show Dialog、在 onDestroy 之后弹 PopupWindow，或者持有已经 finish 的 Activity 引用。修复不是 catch，而是把窗口操作收敛到明确的生命周期窗口内，并在销毁时 remove。",
      },
      {
        q: "relayout 什么时候发生？为什么频繁改 LayoutParams 会卡顿？",
        level: "进阶",
        a: "完整 relayout 只在首帧、LayoutParams 变化、窗口尺寸可能变化、insets 变化时发生，普通绘制帧只更新 buffer 或 transform。每次 relayout 都是一次同步 binder 到 system_server，WMS 要在全局锁下计算 frame、更新 SurfaceControl 并提交 transaction。如果在动画的每一帧都改宽高或 gravity，就会把一次动画变成几十次跨进程布局，WMS 一忙，应用主线程就阻塞在 relayout 上。表现是掉帧但 CPU 不高，因为时间花在等锁和等 binder 上。正确做法是动画期间只改 transform 或 alpha，把布局变更留到动画结束。",
      },
      {
        q: "FLAG_NOT_FOCUSABLE 与 FLAG_NOT_TOUCHABLE 的差别在哪里？",
        level: "进阶",
        a: "NOT_FOCUSABLE 让窗口退出焦点竞争：不接收按键、不弹输入法、不影响下层窗口的焦点，但触摸仍然可以命中它，所以悬浮球、歌词窗常用它保留点击。NOT_TOUCHABLE 则把窗口从输入目标里摘掉，触摸会穿透到下层窗口，适合纯展示的 overlay。两者都不改变可见性与 z-order，只影响输入策略。若同时设置，窗口既不能点也不能获得焦点，基本只剩显示作用。判断点击问题时，先看这两个 flag，再看 touchable region 是否被裁成空。",
      },
      {
        q: "分屏下两个应用都可见，为什么只有一个能接收输入？",
        level: "系统",
        a: "输入焦点是显示区级别的唯一资源，WMS 在每个显示区只维护一个 focused window，InputDispatcher 按它派发按键与触摸。分屏下两个 Activity 都可以处于 RESUMED（multi-resume），但只有 top-resumed 的那个获得焦点，另一个虽然可见却收不到输入。点击另一个分屏时，系统会先切换焦点窗口，再派发这次触摸，所以第一次点击可能只完成聚焦而不触发业务回调。把「可见」当成「可交互」，就会出现「明明在屏幕上却点不动」的误判；排查时看 dumpsys input 的 FocusedWindow，而不是只看 Activity 状态。",
      },
      {
        q: "如果让你排查一个「窗口被盖住」的问题，你会按什么顺序取证？",
        level: "系统",
        a: "先确认窗口是否真的存在且可见：dumpsys window 里看 WindowState、mHasSurface、isVisible 与 frame，排除窗口根本没加上或尺寸为 0。再看层级：确认它的父节点、mBaseLayer 与兄弟顺序，Android 12 之后还要看 DisplayArea 树，因为转场期间窗口可能被临时 reparent 到动画容器。然后看 SurfaceFlinger 的图层列表，确认 SurfaceControl 存在且 buffer 有内容。最后才看输入区域与 View 树。这个顺序的依据是「先证明东西存在，再证明位置对，最后才怀疑内容」，可以避免一上来就贴全量 dumpsys。",
      },
    ],
    quiz: [
      {
        q: "下面哪个对象是 WMS 在 system_server 里为单个窗口保存的权威记录？",
        options: ["ViewRootImpl", "WindowState", "WindowManagerGlobal", "DecorView"],
        answer: 1,
        explanation:
          "WindowState 是 WMS 侧的窗口记录，保存 attrs、frame、层级与 Surface 状态。ViewRootImpl 与 WindowManagerGlobal 在应用进程，DecorView 是 View 树的根，三者都不是系统侧的窗口账本。",
      },
      {
        q: "一次完整的 relayout 最不可能由下面哪种情况触发？",
        options: [
          "窗口首次添加后的第一帧",
          "LayoutParams 的宽高发生变化",
          "屏幕旋转导致窗口尺寸可能变化",
          "同一帧内只是修改了 View 的 alpha",
        ],
        answer: 3,
        explanation:
          "改 alpha 只影响绘制，不需要重新向 WMS 申请 frame。首帧、LayoutParams 变化、尺寸可能变化与 insets 变化才会走完整 relayout；普通动画帧只更新 buffer 或 transform。",
      },
      {
        q: "关于 WindowToken，下面哪句是正确的？",
        options: [
          "它由应用进程创建，用来标识自己的窗口",
          "它只影响窗口的 z-order，与生命周期无关",
          "它代表显示区域的经营权，失效时名下窗口会被一起清理",
          "系统窗口不需要任何 token 或权限",
        ],
        answer: 2,
        explanation:
          "WindowToken 由 WMS 侧维护，代表某块显示区域归谁管理。Activity 的 token 失效时，名下窗口会被级联移除；系统窗口走另一套权限校验，但同样需要合法的窗口归属，不能理解为完全不需要 token。",
      },
    ],
  },
  {
    id: "wms-surface-control",
    domainId: "framework",
    module: "WMS 与显示",
    title: "SurfaceControl 与 Transaction：图层树、BLAST 与一次原子提交",
    subtitle: "Surface 是句柄，Layer 是节点，Transaction 是把一组修改压进同一帧的容器。",
    minutes: 50,
    difficulty: 3,
    tags: ["SurfaceControl", "Transaction", "BLAST", "Layer", "BufferState"],
    keyPoints: [
      "Surface 是生产者句柄，SurfaceControl 是 SurfaceFlinger 里图层的遥控器，二者通过 BLASTBufferQueue 把 buffer 与属性变更绑在一起。",
      "Layer 组成一棵树，position 与 matrix 在父坐标系里解释，crop 在图层自身坐标系里解释，reparent 改变的是解释坐标系而不是绝对位置。",
      "Transaction 是一组原子修改：apply 之后在下一个 vsync 生效，setBuffer 与 setGeometry 同批提交才能避免撕裂与跳变。",
      "BLAST 用 BufferStateLayer 取代传统 BufferQueue 路径，把 buffer 与 transaction 合并，减少一次 IPC 与一帧等待，也让同步事务成为可能。",
      "图层问题的取证顺序是：先确认 layer 是否存在，再看父子与 transform，最后看 buffer 与 fence；多数「黑屏」是 buffer 没来，而不是合成失败。",
    ],
    sections: [
      {
        type: "p",
        text: "SurfaceFlinger 眼里的世界只有图层：每个图层有父节点、相对层级、变换、裁切、透明度与一个 buffer。应用眼里的世界是 Surface 与 Canvas，中间的翻译层就是 SurfaceControl 与 Transaction。把 Surface 当成「画布」会漏掉关键事实：它只是生产者端的句柄，真正的状态在 SF 的 Layer 里；把 Transaction 当成「setter 集合」也会漏掉它最重要的性质——原子性。理解了这两点，才能解释为什么改 alpha 和改 buffer 必须同批提交，为什么 reparent 会让窗口跳一下，以及为什么 BLAST 之后「buffer 已经到了但画面没变」这类问题变少了。",
      },
      {
        type: "h",
        text: "Surface 与 SurfaceControl：句柄与遥控器",
      },
      {
        type: "p",
        text: "Surface 实现了 Parcelable，可以在进程间传递，但它传的是「生产 buffer 的能力」，不是图层本身。SurfaceControl 则是 SF 图层的远程句柄，能 setPosition、setMatrix、setAlpha、reparent、setLayer，但不能直接画。Android 10 之后，应用可以通过 new Surface(surfaceControl) 从图层创建 Surface，内部会建立一条 BLASTBufferQueue：应用 dequeueBuffer 拿到 GraphicBuffer，画完 queueBuffer，BBQ 把它与同一批 transaction 一起推给 SF。WMS 创建的窗口图层、SurfaceView 的独立图层、应用的 child layer，走的都是这套模型。",
      },
      {
        type: "p",
        text: "这里有一个常被混淆的归属问题：SurfaceControl 由谁创建，谁就拥有它的生命周期。WMS 创建的窗口图层归 WMS 管，应用只是拿到一个副本；应用自己 new 出来的 child SurfaceControl 归应用管，进程死亡时如果没有 release，图层会残留到 SF 检测到 binder 死亡。Surface 释放不代表图层释放，图层释放也不代表 buffer 立刻回收，三者由不同的引用计数管理。排查「退出后还有图层」时，要看 SurfaceControl 的创建者，而不是看 Surface 有没有 release。另一个细节是线程：SurfaceControl 的创建与 transaction 提交可以在任意线程，但同一个图层的 set 顺序由调用方自己保证，跨线程交错提交会让最终状态取决于 apply 顺序。因此同一个图层最好固定在一个线程上提交，跨线程只通过 transaction 队列串行化。",
      },
      {
        type: "code",
        title: "创建子图层并用一次 transaction 提交",
        language: "kotlin",
        code: `// 在已有窗口图层下挂一个子图层，用于独立渲染的内容
val child = SurfaceControl.Builder()
    .setName("video-overlay")
    .setParent(parentSurfaceControl)
    .setBufferSize(width, height)
    .setFormat(PixelFormat.TRANSLUCENT)
    .build()

SurfaceControl.Transaction()
    .setPosition(child, left.toFloat(), top.toFloat())
    .setLayer(child, 1)
    .setVisibility(child, true)
    .apply()

// 子图层拥有独立 buffer；position 在父坐标系里解释，crop 对应图层自身
val surface = Surface(child)
// 不再使用时按 surface -> child 的顺序释放
surface.release()
child.release()`,
      },
      {
        type: "h",
        text: "Transaction：一组修改，一帧生效",
      },
      {
        type: "p",
        text: "Transaction 是 SF 的写时复制状态机：所有 set 操作先写进 transaction 的临时状态，apply 时才与当前状态做 diff，生成一批 layer 变更，在下一个 vsync 随合成一起生效。这个设计带来两个后果。第一，同一批里的修改是原子的：setBuffer 与 setPosition 一起提交，不会出现「新 buffer 出现在旧位置」的中间态。第二，apply 是异步的，调用返回不代表已经上屏；需要确认时得用 commit 或 frame timeline，而不是 apply 之后立刻截图。commit 会等 SF 确认，适合需要在提交后立即读取状态的场景，但不要在渲染线程上频繁使用，否则会把合成延迟反向传导成应用卡顿。",
      },
      {
        type: "p",
        text: "Transaction 可以 merge，也可以 clear。合并发生在 BLASTBufferQueue 内部：应用 queueBuffer 时把 buffer 与自己的 transaction 合并，再统一 submit。这解释了为什么「先 setAlpha 再 queueBuffer」有时看起来没生效——两次调用如果落在不同的 transaction 批次里，SF 会按 apply 顺序执行，而不是按代码顺序。正确的做法是把相关修改放进同一个 transaction，或者明确接受它们分两帧生效。另一个坑是 transaction 的体量：一次提交太多图层会撞上 binder 事务上限，SF 侧表现为部分修改丢失或整批失败，所以批量操作要拆分，并对失败做兜底。",
      },
      {
        type: "table",
        headers: ["操作", "作用域", "常见误用"],
        rows: [
          ["setPosition / setMatrix", "父坐标系里的位置与变换", "reparent 后仍用旧坐标，导致跳变"],
          ["setCrop / setGeometry", "图层裁切与几何映射", "crop 超出 buffer 导致内容被拉伸"],
          ["setAlpha / setColor", "透明度与颜色矩阵", "与 buffer 的 premultiplied alpha 冲突"],
          ["reparent / setLayer", "改变父节点或兄弟顺序", "父节点为空或形成环，transaction 被拒"],
          ["setBuffer", "提交新的 GraphicBuffer 与 fence", "buffer 已 abandon 仍提交，停在旧帧"],
          ["setVisibility", "图层是否参与合成", "隐藏后忘记恢复，误判为黑屏"],
        ],
      },
      {
        type: "h",
        text: "BLAST：把 buffer 与属性绑在一起",
      },
      {
        type: "p",
        text: "BLAST 的核心是把「buffer 提交」从 BufferQueue 的隐式队列搬到 transaction 的显式状态。传统 BufferQueueLayer 里，生产者 queue 一个 buffer，SF 在下一次合成时去队列取，buffer 与图层属性的时序由队列和 vsync 间接对齐。BufferStateLayer 则只保留一个 pending buffer，由 setBuffer 显式写入，和 setGeometry 同批生效。BLASTBufferQueue 在应用侧承担了「收集 buffer、合并 transaction、在正确时机 submit」的角色，于是 buffer 与属性变更天然同帧。收益有三点。第一，IPC 次数减少：一次 submit 携带 buffer 与属性，而不是 queueBuffer 加若干次 transaction。第二，同步事务成为可能：应用可以在 resize、旋转、进入画中画时，让新旧 buffer 与几何变更在同一帧切换，避免中间态。第三，frame timeline 更准确：每个 buffer 带 frame timeline info，SF 能把生产者与合成者的耗时对上。代价是调试路径变长：buffer 不再老实躺在队列里，而是挂在 layer 的 pending state 上，看 dumpsys 时要同时看 BLASTBufferQueue 与 layer 两侧。版本差异也要记住：Android 10 引入 BufferStateLayer 与 BLAST，Android 12 之后应用窗口的 buffer 提交普遍经 BLASTBufferQueue，但具体路径随版本与厂商实现而变，老代码里直接操作 BufferQueue 的残留仍可能存在。",
      },
      {
        type: "code",
        title: "图层、buffer 与帧时序的取证",
        language: "bash",
        code: `# 图层是否存在、父子关系、z 序与 buffer 状态
adb shell dumpsys SurfaceFlinger --list | grep -i "com.example"
adb shell dumpsys SurfaceFlinger --layers | grep -E "Layer|parent|z=|buffer"

# 帧时序与合成延迟，确认是生产者慢还是合成慢
adb shell dumpsys SurfaceFlinger --latency "com.example/com.example.MainActivity#0"
adb shell dumpsys gfxinfo com.example framestats`,
      },
      {
        type: "h",
        text: "Layer 树与 reparent：坐标系的迁移",
      },
      {
        type: "p",
        text: "Layer 是一棵树，每个节点只存相对于父节点的变换。position 是父坐标系里的偏移，crop 是图层自身坐标系里的裁切矩形，matrix 把子节点内容映射到父节点空间。reparent 把一个节点从旧父移到新父，它的绝对位置由新父的变换链重新计算，所以如果不同时调整 position 或 matrix，视觉上就会跳一下。做转场动画时，系统通常在同一次 transaction 里同时改 parent、position 与 alpha，把跳变藏在动画的第一帧里；手写 reparent 时如果只改 parent，就会看到「闪一下」。还有两个约束。第一，不能把节点 reparent 到自己的子孙下，SF 会检测环并拒绝整个 transaction；第二，父节点的 crop 与 alpha 会作用到子节点，把一个图层挂到正在做圆角裁切的容器下，它也会被裁。这就是为什么「把 SurfaceView 塞进圆角卡片」很难做对：图层不在 View 树里，圆角是 View 的绘制属性，两者不在同一个坐标系。需要圆角时要么用 TextureView 把内容合成进应用 buffer，要么在 SF 侧给图层设置 corner radius 并接受版本差异，Android 12 之后这类能力才逐步完整。",
      },
      {
        type: "p",
        text: "失败模式可以按「图层、buffer、事务」三层归类。图层层：SurfaceControl 创建失败、父节点被判成环、reparent 到不可见容器，表现为「没有 layer」或「layer 在但不可见」。buffer 层：生产者没有 queue、buffer 被 abandon、acquire fence 不 signal、尺寸与 crop 不匹配，表现为「有 layer 但停在旧帧」或「内容被拉伸」。事务层：apply 了但被后来的 transaction 覆盖、批量提交撞上 binder 上限、在错误的线程交错提交，表现为「改了但没生效」或「只生效了一半」。三层里，buffer 问题最常见，事务问题最难复现。版本差异也影响判断：Android 10 之前没有 BufferStateLayer，BLAST 之后 buffer 挂在 pending state 上，Android 12 之后应用窗口普遍走 BLASTBufferQueue，Android 14 的 frame timeline 信息更完整。排查时先看 dumpsys SurfaceFlinger --layers 里的 layer 类型、buffer 状态与父子关系，再用 --latency 看 present 时间，最后才回到应用的提交代码。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "apply 成功不等于上屏",
        text: "Transaction.apply 只保证修改被提交，不保证在下一帧被合成。图层可能因为父节点不可见、crop 为空、buffer 缺失、display 关闭而没有出现在屏幕上。判断时要看 SF 的 layer 状态与合成结果，而不是看 apply 的返回值。另一个常见误区是 apply 之后立刻 screencap：截屏走的是另一条合成路径，可能拿到的是上一帧。要验证时序，用 frame timeline 或 dumpsys SurfaceFlinger --latency，不要用「看起来变了」当证据。",
      },
    ],
    interview: [
      {
        q: "Surface 与 SurfaceControl 分别是什么？为什么要有两个对象？",
        level: "高频",
        a: "Surface 是生产者端的句柄，封装 BufferQueue 的生产接口，应用通过 lockCanvas 或 dequeueBuffer 往里面写像素。SurfaceControl 是 SurfaceFlinger 图层的远程句柄，用来控制位置、层级、变换、裁切、透明度与父子关系。两者分离的原因是职责不同：像素生产与图层属性管理是两条生命周期，应用可以只画不改变换，也可以在不重新分配 buffer 的情况下移动图层。Android 10 之后两者通过 BLASTBufferQueue 关联，new Surface(surfaceControl) 会把 buffer 提交与图层属性变更绑到同一条事务路径上。",
      },
      {
        q: "为什么 setBuffer 和 setPosition 应该放在同一个 transaction 里？",
        level: "高频",
        a: "Transaction 的原子性保证同一批修改在同一个 vsync 一起生效。如果先提交 buffer 再提位置，中间会有一帧「新内容出现在旧位置」，视觉上就是闪一下或跳变；反过来先改位置再提交 buffer，也会看到旧内容先移过去。把两者合并，SF 在合成时看到的是新 buffer 加新几何，用户感知不到中间态。BLASTBufferQueue 在应用侧做的就是这件事：queueBuffer 时把 buffer 与当前 transaction 合并再 submit。需要分步生效时，才刻意拆成两次 apply。",
      },
      {
        q: "reparent 之后窗口为什么会跳？怎么避免？",
        level: "进阶",
        a: "Layer 的位置是相对父节点解释的，reparent 改变父节点后，原来的 position 会被放到新父的坐标系里重新计算，绝对位置因此变化。如果新旧父节点的 transform 不同，还会叠加缩放或旋转。避免方式是在同一个 transaction 里同时 redo position、matrix 与 crop，让视觉结果保持不变；做转场动画时，则刻意在新的坐标系里设置起始值与结束值，把跳变藏进动画。还要避免 reparent 到自己的子孙，SF 会拒绝形成环的 transaction。",
      },
      {
        q: "BLAST 相比传统 BufferQueue 路径解决了什么问题？",
        level: "进阶",
        a: "传统路径里 buffer 通过 queueBuffer 进入队列，图层属性通过另一条 transaction 提交，两者的时序由 vsync 与队列间接对齐，容易出现 buffer 与几何不同步、IPC 次数多、帧时序难对齐的问题。BLAST 用 BufferStateLayer 把 pending buffer 放进图层状态，由 setBuffer 与 setGeometry 同批提交，BLASTBufferQueue 在生产者侧合并后一次性 submit。收益是少一次 IPC、buffer 与属性同帧、支持同步事务与更准确的 frame timeline。代价是调试时要同时看 BBQ 与 layer 两侧的状态。",
      },
      {
        q: "一个 SurfaceView 播放视频时黑屏，但音频正常，你怎么分层排查？",
        level: "系统",
        a: "先确认图层是否存在：dumpsys SurfaceFlinger --list 里找 SurfaceView 的 layer，没有就说明 Surface 没创建或被提前 release。再看 layer 状态与 buffer：有 layer 但 buffer 为空，问题在生产者，可能是 decoder 没输出、Surface 被 abandon 或 fence 没 signal。然后看父子与 crop：layer 存在且有 buffer 但不可见，可能是父节点不可见、crop 为空、z 序被盖或 transform 把它移出屏幕。最后才看应用侧的生命周期与 SurfaceHolder 回调。这个顺序把「没图层」「没内容」「没显示」三类问题分开，避免一上来就怀疑 SF。",
      },
      {
        q: "事务提交是异步的，线上如何确认某一帧真的上屏了？",
        level: "系统",
        a: "不要用 apply 返回或立刻截图来判断，应该用 frame timeline 与 SF 的合成记录。SurfaceControl 提交时可以带 frame timeline info，Perfetto 里能把生产者的 queueBuffer、SF 的 composite 与 display 的 present 串起来；dumpsys SurfaceFlinger --latency 则给出每个 buffer 的 desired present、actual present 与 frame 完成时间。如果只是调试，可以临时用 commit 等 SF 确认，但它会阻塞调用线程，不适合线上高频路径。最终判据是 display 的 present 时间，而不是 SF 收到 transaction 的时间。",
      },
    ],
    quiz: [
      {
        q: "下面哪个对象直接对应 SurfaceFlinger 里的一个图层？",
        options: ["Surface", "SurfaceControl", "Canvas", "GraphicBuffer"],
        answer: 1,
        explanation:
          "SurfaceControl 是 SF 图层的远程句柄，控制位置、层级、变换与父子关系。Surface 是 buffer 生产句柄，Canvas 是绘制接口，GraphicBuffer 是一块像素内存，都不等同于图层。",
      },
      {
        q: "Transaction 的原子性主要体现在哪里？",
        options: [
          "同一批修改在同一个 vsync 一起生效",
          "apply 之后立刻上屏",
          "它会自动把 buffer 转成 bitmap",
          "它会阻塞到下一次触摸事件",
        ],
        answer: 0,
        explanation:
          "Transaction 把一组 set 操作累积起来，apply 时统一提交，在下一个 vsync 随合成生效。apply 是异步的，不保证立刻上屏；它也不做格式转换或与输入事件同步。",
      },
      {
        q: "把子图层 reparent 到新父节点时，最容易被忽略的是什么？",
        options: [
          "必须先销毁 Surface",
          "需要同时调整 position 或 matrix，否则会跳变",
          "reparent 只能由 system_server 执行",
          "reparent 会自动重置 buffer",
        ],
        answer: 1,
        explanation:
          "Layer 的坐标相对父节点解释，换父之后原 position 会落到新坐标系里，绝对位置改变。要在同一 transaction 里重设 position、matrix 与 crop 才能保持视觉连续。reparent 不要求销毁 Surface，也不重置 buffer。",
      },
    ],
  },
  {
    id: "wms-insets-multiwindow",
    domainId: "framework",
    module: "WMS 与显示",
    title: "Insets 与多窗口：让窗口在刘海、输入法与分屏之间重新排版",
    subtitle: "系统给的从来不是「状态栏多高」，而是一组会随时间变化的区域约束。",
    minutes: 46,
    difficulty: 3,
    tags: ["WindowInsets", "DisplayCutout", "IME", "multi-window", "Configuration"],
    keyPoints: [
      "Insets 是按类型分组的区域集合，可见性与大小都随系统栏、IME、刘海与手势区变化，不能当成固定高度缓存。",
      "WindowInsetsAnimation 把 IME 与系统栏的动画交给应用同步，Android 11 之后 inset 动画不再是一次性的跳变。",
      "多窗口把「屏幕尺寸」拆成「窗口尺寸」，DisplayMetrics 描述的是物理屏，WindowMetrics 才是当前窗口的边界。",
      "Configuration 变化会触发资源重载与组件重建，分屏、折叠、转屏都走同一条路径，configChanges 只是把重建责任交回应用。",
      "焦点在显示区级别唯一，多窗口下可见不等于可交互；insets、焦点与配置三者不同步，就会出现留白、错位与点不动。",
    ],
    sections: [
      {
        type: "p",
        text: "窗口排版最容易被低估的部分是「系统占了多少地方」。开发者习惯把状态栏高度写成一个 dp 常量，把导航栏当成永远 48dp，把 IME 当成一次性的 resize，然后在刘海屏、手势导航、分屏与折叠屏上逐个翻车。Insets 就是系统用来回答这个问题的协议：它不告诉你「状态栏多高」，而是告诉你「这块区域被系统占用了，类型是状态栏，现在可见」。类型、可见性与动画三者组合，才构成完整的约束。多窗口又把问题放大一层：同一个应用可能同时有两个窗口，尺寸不同、insets 不同、配置也不同。",
      },
      {
        type: "h",
        text: "Insets 是区域集合，不是四个数字",
      },
      {
        type: "p",
        text: "WindowInsets 按 type 组织，每个 type 是一个位掩码：statusBars、navigationBars、captionBar、systemBars、systemGestures、mandatorySystemGestures、tappableElement、displayCutout、ime、waterfall 等。getInsets(type) 返回当前可见部分的区域，getInsetsIgnoringVisibility(type) 返回「即使现在隐藏也仍然存在」的最大区域，isVisible(type) 告诉你这一组现在是否参与布局。三者不能混用：用 getInsets 去算常驻 padding，键盘一收就会留白；用 ignoringVisibility 去算内容区，又会在手势导航下多让出一块。insets 的坐标系是窗口，不是屏幕，分屏上半部分与下半部分拿到的值可能完全不同。",
      },
      {
        type: "table",
        headers: ["类型", "典型来源", "处理建议"],
        rows: [
          ["statusBars / navigationBars", "系统栏，可随沉浸模式隐藏", "内容区避开，背景可延伸"],
          ["displayCutout", "刘海、挖孔、瀑布屏", "读取 safeInset，不要用固定高度"],
          ["ime", "软键盘，大小随输入法变化", "用 animation 同步，不只靠 adjustResize"],
          ["systemGestures", "左右返回、底部 home 手势", "可交互控件离边缘留安全距离"],
          ["tappableElement", "系统可点击区域（如手势条）", "避免把关键按钮放在其下"],
        ],
      },
      {
        type: "p",
        text: "自定义容器里还有一个 consumption 问题：一个 View 消费了 insets，它的子 View 默认拿不到，除非显式 dispatch。父布局让出了状态栏，子布局又叠上去，就会出现「双重留白」或「内容被挡」。正确做法是只在真正需要避让的那一层调用 getInsets 并更新 padding，其余层继续把 insets 往下传；用 fitSystemWindows 时要清楚它是全局消费语义，和手动 listener 混用很容易互相抵消。判断是否重复消费，可以临时给每层加背景色，或者打印每层收到的 inset 值。重复消费在 Compose 与 View 混排时更常见，边界容器要明确谁负责避让。",
      },
      {
        type: "h",
        text: "动画：从跳变到同步",
      },
      {
        type: "p",
        text: "Android 11 之前，IME 弹出基本是一次布局跳变：insets 从 0 变成键盘高度，应用在下一帧重新 layout，视觉上就是「闪一下」。Android 11 引入 WindowInsetsAnimation，把 inset 的变化拆成随时间推进的进度，应用可以在 onProgress 里按当前 inset 调整 padding 或平移内容，让动画与键盘同步。系统还提供 InsetsAnimationControl，允许应用接管整个动画，但接管意味着你要负责结束状态与取消逻辑，做不好会比默认动画更糟。动画曲线由输入法与服务共同决定，应用只能跟随进度，不能假设固定时长。",
      },
      {
        type: "p",
        text: "实现上有三个坑。第一，动画回调运行在帧回调里，里面不能做耗时操作，也不能触发 requestLayout，否则会在动画期间反复测量。第二，动画结束后的最终 insets 仍要落一次布局，不能只靠 onProgress 的最后一帧。第三，AndroidX 的 WindowInsetsAnimationCompat 在不同版本上行为有差异，低版本会退化成一次回调，业务代码要能接受「没有动画」的情况。判断是否真的同步，用 Perfetto 看 IME 的 relayout 与应用的 frame，而不是凭感觉。",
      },
      {
        type: "code",
        title: "用 compat 版本同时兼容新旧系统",
        language: "kotlin",
        code: `// 动画期间只改 translation，避免触发 requestLayout
val composeBar = root.findViewById<View>(R.id.compose_bar)
ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
    val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
    val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
    view.updatePadding(bottom = maxOf(bars.bottom, ime.bottom))
    insets
}

ViewCompat.setWindowInsetsAnimationCallback(root,
    object : WindowInsetsAnimationCompat.Callback(
        WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE
    ) {
        override fun onProgress(
            insets: WindowInsetsCompat,
            running: List<WindowInsetsAnimationCompat>
        ): WindowInsetsCompat {
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            composeBar.translationY = -ime.toFloat()
            return insets
        }
    })`,
      },
      {
        type: "h",
        text: "多窗口：窗口尺寸不等于屏幕尺寸",
      },
      {
        type: "p",
        text: "分屏（split-screen）、自由窗口（freeform）、画中画与多显示器把「屏幕」拆成了「窗口」。Activity 通过 isInMultiWindowMode 感知，onMultiWindowModeChanged 在进入与退出时回调；Configuration 里的 screenWidthDp、screenHeightDp 描述的是窗口，smallestScreenWidthDp 描述的是设备。Android 11 之后推荐用 WindowManager.getCurrentWindowMetrics() 拿 bounds 与 insets，而不是 Display.getSize，后者返回的是物理屏，分屏下会算大。Android 11 的 WindowContext 进一步让每个窗口拥有自己的配置，createWindowContext 创建的 context 才能拿到正确的 metrics。窗口尺寸与屏幕尺寸的差异，在多显示器与折叠态下还会进一步放大。",
      },
      {
        type: "p",
        text: "多窗口下 Activity 的生命周期也变了。Android 10 引入 multi-resume：分屏里两个 Activity 都可以处于 RESUMED，但只有 top-resumed 的那个有焦点、能接收输入。另一个窗口可能收到 onPause 而不是 onStop，也可能完全不回调，取决于设备与窗口管理策略。把「可见」当成「可交互」，就会出现「明明在屏幕上却点不动」的误判。更麻烦的是 onConfigurationChanged：分屏拖动分割线会连续触发尺寸变化，如果每次都在回调里重建整个 View 树，拖动会非常卡；正确做法是只更新与尺寸相关的布局参数，把重活延后到拖动结束。",
      },
      {
        type: "p",
        text: "Configuration 变化是资源重载的触发器。语言、密度、夜间模式、窗口尺寸、折叠状态都会改变 Configuration，系统默认销毁并重建 Activity，让资源按新配置重新解析。android:configChanges 可以阻止重建，改为回调 onConfigurationChanged，但它只是把重建责任交给应用，不改变资源已经切换的事实。常见错误是声明了 screenSize 或 orientation 却在回调里什么都不做，结果布局仍按旧尺寸。折叠屏的折叠态还会带来「同一窗口尺寸突变」的场景，配置与 insets 可能不同步到达，布局要能容忍中间态。如果必须自己处理，至少要在回调里重新读取 WindowMetrics，而不是沿用 onConfigurationChanged 的参数。",
      },
      {
        type: "code",
        title: "显示区、窗口 frame 与配置的取证",
        language: "bash",
        code: `# 当前显示区、窗口 frame 与 insets 来源
adb shell dumpsys window displays | grep -E "Display:|mDisplayFrames|mBaseDisplay|Insets"

# 模拟尺寸与密度变化（部分设备/版本可用）
adb shell wm size 1080x1200
adb shell wm density 420

# Activity 的多窗口状态与配置
adb shell dumpsys activity activities | grep -E "mInMultiWindowMode|mConfiguration"`,
      },
      {
        type: "p",
        text: "失败模式可以按「谁没跟上谁」分类。insets 没跟上：键盘收起后底部留白、刘海区内容被裁、手势条压住按钮。配置没跟上：分屏拖动后布局仍按旧尺寸、折叠展开后资源没重载。焦点没跟上：多窗口下另一个窗口看起来可点，实际事件仍发给 top-resumed。三者还会互相掩盖：insets 触发 requestLayout，配置变化又触发重建，重建后的第一帧用了旧 insets，于是「转屏后闪一下」。定位时用 dumpsys 看当前 frame、insets 与 configuration，再对照应用收到的回调顺序，比单看布局代码有效。版本差异也集中在这里：Android 11 之前没有真正的 inset 动画，Android 11 之后 WindowContext 让每个窗口有独立配置，Android 15 又用 edge-to-edge 强制应用自己处理 insets。理解「哪个版本把责任交给了应用」，才能解释为什么同一段布局代码在不同系统上表现不同。还有一个常被忽略的失败是「双重避让」：主题里的 windowSoftInputMode 已经让系统 resize，代码里又按 ime inset 加了一层 padding，键盘弹出时内容被顶得太高。判断方法是把两层分别关掉做对照，而不是继续叠加间距。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "edge-to-edge 不是「把状态栏设透明」",
        text: "Android 15 起，targetSdk 35 的应用默认强制 edge-to-edge：窗口扩展到系统栏后面，内容是否被遮挡完全由 insets 决定。只把状态栏颜色设成透明，内容会直接压在状态栏图标下面。正确做法是用 WindowInsets 给可滚动内容加 padding，同时让背景延伸到边缘；列表底部还要处理 navigation bar 与手势条，否则最后一项会被挡住。更旧的目标版本可以提前用 WindowCompat.setDecorFitsSystemWindows(false) 适配，避免升级 targetSdk 时集中爆雷。",
      },
    ],
    interview: [
      {
        q: "getInsets 与 getInsetsIgnoringVisibility 应该怎么选？",
        level: "高频",
        a: "getInsets 返回当前实际可见的系统区域，适合算「这一刻内容要被遮住多少」，比如给列表加底部 padding、给输入框让出键盘。getInsetsIgnoringVisibility 返回即使隐藏也仍然存在的最大区域，适合算「布局上必须长期留出的安全区」，比如全屏播放器的控制条位置。混用会出问题：用 getInsets 算常驻 padding，键盘一收就留白；用 ignoringVisibility 算内容区，手势导航下会多让一块。选择的标准是「这个间距应该随系统栏显示隐藏而变化吗」。",
      },
      {
        q: "IME 弹出时布局跳变，怎么做到跟手动画？",
        level: "高频",
        a: "Android 11 之后用 WindowInsetsAnimationCompat 监听 ime 类型的动画进度，在 onProgress 里按当前 inset 平移或调整内容，动画期间只改 translation 这类绘制属性，不要 requestLayout。最终状态仍要在动画结束后落一次布局，保证静态时 padding 正确。不要只依赖 adjustResize：它由系统在动画结束后改窗口大小，中间过程仍然是跳的。低版本没有真正的 inset 动画，只能退化成一次回调，业务要接受这种差异并用固定时长的过渡动画兜底。",
      },
      {
        q: "分屏下用 DisplayMetrics 算出来的宽高为什么不对？",
        level: "进阶",
        a: "DisplayMetrics 来自 Display，描述的是物理屏幕或显示区，而不是当前 Activity 的窗口。分屏时窗口只占屏幕的一部分，Display.getSize 仍返回整屏尺寸，按它算布局就会偏大。Android 11 之后应该用 WindowManager.getCurrentWindowMetrics() 拿 bounds 与 insets，它对应的是当前窗口；如果要算最大可用区域，用 getMaximumWindowMetrics。多显示器与画中画下同样适用。还要注意 density 与 fontScale 仍可能来自全局配置，窗口级配置要用对应 WindowContext 读取。",
      },
      {
        q: "multi-resume 下两个 Activity 都是 RESUMED，为什么只有一个能收输入？",
        level: "进阶",
        a: "multi-resume 只表示多个 Activity 可以同时处于 RESUMED 生命周期，不表示它们同时拥有输入焦点。显示区的焦点窗口是唯一的，InputDispatcher 只把按键与触摸派发给 focused window，另一个窗口虽然可见、虽然 RESUMED，但不在焦点上。点击另一个分屏时，系统先切换焦点，再处理这次触摸，所以第一次点击可能只完成聚焦。业务不能把 onResume 当成「用户正在和我交互」，真正的交互信号是 onWindowFocusChanged 与输入事件。",
      },
      {
        q: "刘海屏上内容被裁，你会怎么改？",
        level: "系统",
        a: "先看窗口的 layoutInDisplayCutoutMode：默认模式下，非全屏窗口的内容不会进入刘海区域，全屏窗口可能进入但需要自己避让。需要沉浸式内容时用 SHORT_EDGES 或 ALWAYS 让绘制延伸到刘海，同时用 WindowInsets 的 displayCutout 类型读取 safeInsetTop 等值，把文字与按钮放进安全区。不要用固定的状态栏高度代替 cutout inset，因为不同设备、横竖屏的刘海位置不同。改完要在横屏、分屏与折叠态各验证一次，cutout 与系统栏的 inset 可能同时存在。",
      },
      {
        q: "targetSdk 升到 35 后界面被状态栏压住，根因是什么？",
        level: "系统",
        a: "Android 15 对 targetSdk 35 的应用默认强制 edge-to-edge，窗口会扩展到系统栏后面，DecorView 不再自动为状态栏与导航栏留出空间。过去靠 fitsSystemWindows 或主题里的状态栏颜色「看起来正常」，升级后这层自动避让消失，内容就压到图标下面。修复不是把状态栏设成不透明，而是显式处理 insets：给根布局设置 listener，按 systemBars 与 displayCutout 加 padding，同时让背景延伸到边缘。列表、输入框与悬浮按钮要分别验证，底部还要叠加 navigation bar 与手势条的高度。",
      },
    ],
    quiz: [
      {
        q: "想给列表加一个「键盘弹出时才存在」的底部间距，应该用哪个值？",
        options: [
          "getInsetsIgnoringVisibility(ime)",
          "getInsets(ime)",
          "displayCutout 的 safeInsetBottom",
          "固定的 48dp",
        ],
        answer: 1,
        explanation:
          "getInsets 返回当前可见的 IME 区域，键盘收起时为 0，正好对应「弹出时才存在」的间距。ignoringVisibility 会保留最大区域，固定 dp 与 cutout 都不随键盘变化。",
      },
      {
        q: "分屏下想拿到当前 Activity 窗口的宽高，应该用？",
        options: [
          "Display.getSize",
          "DisplayMetrics 的 widthPixels",
          "WindowManager.getCurrentWindowMetrics 的 bounds",
          "Resources 的 displayMetrics",
        ],
        answer: 2,
        explanation:
          "WindowMetrics 描述当前窗口的边界与 insets，分屏、画中画下都正确。Display 与 DisplayMetrics 描述的是显示区或物理屏，分屏时会返回整屏尺寸，导致布局偏大。",
      },
      {
        q: "关于 multi-resume，下面哪句正确？",
        options: [
          "分屏下两个 Activity 都能同时接收触摸",
          "只有 top-resumed 的窗口拥有输入焦点",
          "multi-resume 会让两个 Activity 共享同一个 ViewRootImpl",
          "进入分屏一定会销毁并重建两个 Activity",
        ],
        answer: 1,
        explanation:
          "multi-resume 允许多个 Activity 同时处于 RESUMED，但显示区的焦点窗口唯一，只有 top-resumed 的那个接收输入。两个 Activity 各有自己的 ViewRootImpl，进入分屏也不必然重建。",
      },
    ],
  },
  {
    id: "pms-package-scan",
    domainId: "framework",
    module: "PMS 与安装",
    title: "PMS 开机扫描：从分区遍历到 packages.xml 的一致性账本",
    subtitle: "包不是「被找到」的，而是被解析、校验、去重、分配 uid 后写进账本的。",
    minutes: 52,
    difficulty: 3,
    tags: ["PackageManagerService", "PackageParser", "packages.xml", "sharedUserId", "多用户"],
    keyPoints: [
      "PMS 启动分三步：读 Settings、按分区扫描、与已安装状态对账；任何一步不一致都可能让设备停在开机阶段。",
      "PackageParser 把二进制 manifest 变成 ParsedPackage，split、overlay、uses-sdk 与权限声明都在这一层展开。",
      "packages.xml 与 packages.list 是包状态的持久账本，写入必须原子，损坏后只能靠备份或重扫恢复。",
      "sharedUserId 把多个包合并成一个 uid，权限取并集、数据共享，但签名必须一致，否则整组安装失败。",
      "多用户让「已安装」变成按用户的状态，PMS 保存 installed、hidden、stopped，数据目录则按 userId 分开。",
    ],
    sections: [
      {
        type: "p",
        text: "开机时 PMS 面对的不是「一堆 APK」，而是一个必须自洽的状态机：哪些包存在、每个包的 uid 是多少、哪些权限已授予、哪个用户能看到它。扫描是把这个状态从磁盘与分区重新构建出来的过程，settings 是上一次构建留下的账本，两者对不上就要做对账。绝大多数「开机卡住」「应用突然消失」「权限被重置」的问题，都能在这条链上找到位置。理解扫描顺序与账本格式，比记住某个错误码更有用，因为错误码只告诉你哪一步失败，顺序与账本告诉你为什么会走到那一步。",
      },
      {
        type: "h",
        text: "启动：先读账本，再扫分区",
      },
      {
        type: "p",
        text: "PMS 在 SystemServer 的 bootstrap 阶段启动，构造时先加载 Settings：/data/system/packages.xml 记录包名、codePath、versionCode、签名、sharedUserId、已授予权限与各用户状态；packages.list 是给 Zygote 与 ActivityManager 用的轻量视图，包含 uid、gids 与 seinfo；runtime-permissions.xml 按用户保存运行时权限。Settings 读取是容错的：主文件损坏时尝试 backup 文件，再不行就重建，但重建意味着所有运行时权限与用户安装状态丢失。这个过程发生在任何应用启动之前，所以它慢一秒，开机就慢一秒。",
      },
      {
        type: "p",
        text: "扫描按分区顺序进行：system、vendor、product、system_ext、odm、oem，最后是 data/app。顺序不是随意的：system 分区的包先占住包名与 uid，data 分区的升级包再覆盖它；vendor 与 product 的包可能依赖 system 的 shared library；overlay 包要挂在目标包之后。每个分区有自己的 ScanFlags，决定是否标记为 system、privileged、updated system app。扫描可以并行解析，但结果合并必须串行，否则同一个包名在两个分区出现时，谁赢是随机的。判定「重复包」靠签名与 versionCode：同签名高版本覆盖，不同签名直接冲突。冲突不一定会阻止开机，但会让其中一个包不可用，具体取决于分区优先级与扫描标志。",
      },
      {
        type: "code",
        title: "包记录、用户可见性与账本",
        language: "bash",
        code: `# 包记录、uid、sharedUserId 与安装来源
adb shell dumpsys package com.example.app | grep -E "userId=|sharedUser|codePath|versionName|flags="

# 按用户看可见性；10 通常是工作资料
adb shell cmd package list packages --user 0 | grep com.example
adb shell cmd package list packages --user 10 | grep com.example

# 系统里的包账本（需要 root 或 debug 构建）
adb shell ls -l /data/system/packages.xml /data/system/packages.list
adb shell grep -c "<package" /data/system/packages.xml`,
      },
      {
        type: "h",
        text: "PackageParser：把 APK 变成可比较的对象",
      },
      {
        type: "p",
        text: "PackageParser 的工作是把 AndroidManifest.xml 的二进制 XML 解析成 ParsedPackage：包名、versionCode、versionName、sharedUserId、targetSdk、minSdk、installLocation、split 关系、组件、权限声明、uses-permission、queries、overlayable 等。解析不是「读字段」这么简单，它要处理资源引用、manifest 合并、split 的继承关系与 overlay 的目标包。Android 11 之后解析器重写为 PackageParser2 与 ParsingPackageUtils，并引入 package cache：把解析结果按 APK 的元数据缓存到 /data/system/package_cache，下次开机直接命中，避免重复解析几千个包。",
      },
      {
        type: "table",
        headers: ["阶段", "输入", "产物", "失败后果"],
        rows: [
          ["Settings 加载", "packages.xml / packages.list", "包记录与用户状态", "回退备份或重建，状态丢失"],
          ["分区扫描", "各分区目录下的 APK", "待解析文件列表", "分区挂载失败则整段缺失"],
          ["解析", "AndroidManifest 与资源", "ParsedPackage", "单包跳过或开机失败"],
          ["签名校验", "APK 签名块", "签名与 lineage", "拒绝安装或拒绝覆盖"],
          ["uid 分配", "appId 池与 sharedUser", "uid / gids", "冲突则安装失败"],
          ["账本提交", "内存状态", "packages.xml 新版本", "写入失败则回滚"],
        ],
      },
      {
        type: "p",
        text: "解析失败的原因通常不在解析器，而在包本身：manifest 引用了不存在的资源、split 缺少基础包、targetSdk 低于平台下限、native lib 的 ABI 与设备不匹配、签名块损坏。错误会以 INSTALL_PARSE_FAILED_ 开头或扫描日志里的「Failed to parse」出现。要注意的是，系统分区的包解析失败可能直接阻止开机，而 data 分区的包失败只会被跳过并记录。判断一个包是否「真的坏了」，先看 apksigner verify 与 aapt2 dump badging 的结果，再看 logcat 里 PackageManager 的完整堆栈，不要只凭一行错误猜。",
      },
      {
        type: "h",
        text: "Settings：账本的一致性",
      },
      {
        type: "p",
        text: "packages.xml 是 PMS 的持久化状态，结构上按 package、shared-user、permissions 分组。每个 package 节点记录 name、codePath、nativeLibraryPath、version、flags、installer、sharedUserId，以及 sigs、perms、proper-signing-keyset 等子节点。写入不是「覆盖文件」：Settings 先写临时文件，fsync 后 rename，再保留一份 backup。这样断电时要么是新版本，要么是旧版本，不会出现半个 XML。即使如此，逻辑不一致仍可能发生：包目录被删了但账本还在、uid 被复用了但 gids 没更新、sharedUser 的签名列表与成员包不匹配。PMS 启动后要做一次对账：遍历账本里的包，确认 codePath 存在且可解析；扫描到但账本里没有的包，按新装处理；账本里有但磁盘上没有的包，标记为待清理。对账失败的表现很分裂：有时只是某个应用图标消失，有时是开机时 PackageManager 抛异常导致 system_server 重启。线上排查通常从 dumpsys package 的 Package 段与 logcat 的「Couldn't open directory」「Failed to parse」入手，再决定是清数据、重装还是刷机。不要在没有备份的情况下手改 packages.xml，它的 uid 与权限字段一旦写错，影响的是一整组应用。",
      },
      {
        type: "code",
        title: "扫描结果在应用侧的可见面",
        language: "kotlin",
        code: `val pm = context.packageManager
val info = pm.getPackageInfo(context.packageName, PackageManager.GET_META_DATA)
val app = info.applicationInfo
Log.d("PMS", "uid=" + app.uid + " sharedUserId=" + info.sharedUserId)
Log.d("PMS", "sourceDir=" + app.sourceDir)
info.splitSourceDirs?.forEach { Log.d("PMS", "split=" + it) }

// 多用户下查询要带 userId，否则拿到的是当前进程所在用户的状态
val users = context.getSystemService(UserManager::class.java).userProfiles
users.forEach { user ->
    val installed = runCatching {
        pm.getPackageInfo(context.packageName, 0, user.id)
    }.isSuccess
    Log.d("PMS", "user=" + user.id + " installed=" + installed)
}`,
      },
      {
        type: "h",
        text: "sharedUserId 与多用户：一份代码，多份状态",
      },
      {
        type: "p",
        text: "sharedUserId 让多个 APK 共享一个 uid：它们能看到彼此的数据目录、共享权限、运行在同一个进程组里。代价是安全边界合并——任何一个成员被攻破，整组都暴露；签名必须完全一致，否则安装时直接失败；权限取并集，一个成员申请的危险权限会影响整组的授权形象。Android 10 之后 sharedUserId 被标记为 deprecated，新应用不应该再用，但系统应用与老应用仍在用。排查「为什么两个包数据能互读」时，先看它们的 uid 是否相同，而不是先怀疑 SELinux。多用户把「已安装」拆成两层：包本身是全局的，用户状态是局部的。PMS 为每个用户保存 PackageUserState：installed、hidden、stopped、enabled 等。新用户创建时，系统会把已安装的包按策略装到这个用户下；工作资料可以选择只装一部分。uid 也不是全局唯一：uid 等于 userId 乘 100000 加 appId，同一个应用在不同用户下 uid 不同，但 appId 相同。于是「同一应用的两个实例」在 kernel 看来是两个 uid，在 PMS 看来是一个包加两份用户状态。理解这一点，才能解释为什么跨用户共享文件必须走 ContentProvider 或 MediaStore，而不能直接读路径。",
      },
      {
        type: "p",
        text: "版本差异与失败模式集中在扫描与账本两侧。Android 11 引入 PackageParser2 与 package cache，解析更快，但缓存与 APK 元数据不一致时会出现「改了包却没生效」，需要清理缓存或等系统重建；Android 10 之后 sharedUserId 逐步退场，新应用应改用 ContentProvider 或 signature 权限；Android 14 起 targetSdk 低于 23 的包被拒绝安装，扫描阶段就会过滤。失败模式上，系统分区包解析失败、privapp 白名单越权、sharedUser 签名不一致，都会让 PMS 在启动时抛异常，system_server 随之重启；data 分区的包失败通常只跳过单包，表现为图标消失或组件不可用。还有一种隐蔽情况是 uid 复用：旧包的 uid 还没回收，新包被分到同一个 uid，gids 与数据目录却对不上，运行时会以权限拒绝或文件不存在出现。排查时先看扫描日志的完整堆栈与 packages.xml 备份，再对比 APK 签名与白名单，最后才怀疑存储损坏。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "开机扫描失败的代价是整机",
        text: "系统分区的包解析失败、privapp 权限白名单越权、sharedUser 签名不一致，都可能让 PMS 在启动时抛异常，system_server 随之重启，用户看到的是反复开机动画。这类问题不会给应用层错误码，只在 logcat 里留下 PackageManager 与 SystemServer 的堆栈。排查顺序是：先看最后一次正常开机的 packages.xml 备份，再对比新刷入的包与权限白名单，最后才怀疑存储损坏。不要用「清 data」作为第一手段，它会同时清掉运行时权限与用户数据，把可恢复的问题变成不可恢复。",
      },
    ],
    interview: [
      {
        q: "PMS 开机扫描的大致顺序是什么？为什么顺序重要？",
        level: "高频",
        a: "先加载 Settings，把上次的包记录、用户状态与运行时权限读进内存；再按 system、vendor、product、system_ext、odm、oem、data 的顺序遍历 APK；每个 APK 交给 PackageParser 解析、签名校验、权限与 sharedUser 检查；最后做 uid 分配、账本提交与对账。顺序重要是因为包名与 uid 的归属、overlay 的目标、shared library 的依赖都要求「先来后到」，data 分区的升级包必须晚于 system 包才能正确覆盖。并行解析可以提速，但结果合并必须串行，否则重复包谁赢不确定。",
      },
      {
        q: "packages.xml 损坏会怎样？PMS 怎么恢复？",
        level: "高频",
        a: "packages.xml 是包状态的持久账本，损坏后 PMS 无法知道哪些包装过、uid 是多少、权限授予状态如何。启动时 Settings 会先尝试主文件，失败再读 backup 文件；两者都不可用就重建，重建只能从分区与 data/app 重新扫描，用户安装状态与运行时权限会丢失。写账本时先写临时文件、fsync 后 rename，就是为了避免断电产生半个 XML。即便如此，逻辑不一致仍可能出现，所以启动后还要做一次对账，把「账本有、磁盘没有」与「磁盘有、账本没有」的包分别处理。",
      },
      {
        q: "sharedUserId 的收益与代价分别是什么？",
        level: "进阶",
        a: "收益是多个 APK 共享一个 uid：可以直接读彼此的数据目录、共享权限、跑在同一进程组，适合系统应用套件与老式插件架构。代价是安全边界合并，任何一个成员被攻破，整组的数据与权限都暴露；签名必须完全一致，换签名会导致整组安装失败；权限取并集，一个成员申请的危险权限会影响整组的授权。Android 10 之后它被标记为 deprecated，新应用应改用 ContentProvider、signature 权限或独立进程通信。",
      },
      {
        q: "为什么扫描要并行解析，但合并必须串行？",
        level: "进阶",
        a: "解析一个 APK 要读 manifest、资源与签名，涉及大量 IO 与 CPU，串行扫几千个包会让开机时间线性增长，所以用线程池并行解析。但合并阶段要决定包名归属、uid 分配、sharedUser 成员关系与 overlay 顺序，这些都是全局共享状态，并发写会产生竞态：同一个包名在两个分区出现时可能随机胜出，uid 可能被重复分配。因此解析可以并行，提交必须在一把锁下按确定顺序进行。并行度也不是越高越好，IO 饱和后继续加线程只会增加上下文切换。",
      },
      {
        q: "应用突然从桌面消失，但设置里还能看到，可能是什么原因？",
        level: "系统",
        a: "先区分「包没了」与「用户看不到」：dumpsys package 确认包记录、codePath 与 uid 是否还在，再用 pm list packages --user 看当前用户与工作资料的 installed 状态。包还在但桌面没图标，可能是 Launcher 的缓存没刷新、组件被 disabled、或者该用户下 hidden。包记录在但 codePath 不存在，说明 data/app 目录被清或扫描对账失败，需要重装。若是系统分区包，还要看是否被 disable 或 uninstalled for user。判断顺序是先包、再用户、再组件，不要一上来就清 Launcher 数据。",
      },
      {
        q: "OTA 之后开机卡在动画，怀疑 PMS，你会怎么定位？",
        level: "系统",
        a: "先抓 logcat 的 PackageManager、SystemServer 与 installd 三个 tag，看最后一条与包相关的日志停在扫描、解析还是权限校验；如果 system_server 反复重启，找 Watchdog 或 FATAL EXCEPTION 的栈。再看是不是系统分区新增包解析失败、privapp 白名单越权、sharedUser 签名不一致，这三类都会让 PMS 直接抛异常。对比 OTA 前后的 packages.xml 备份与新增 APK 的签名，能快速缩小范围。不要先清 data，那会丢掉运行时权限与用户数据；优先用 adb 侧加载或禁用可疑包验证假设。",
      },
    ],
    quiz: [
      {
        q: "PMS 启动时最先加载的是什么？",
        options: [
          "所有 APK 的 manifest",
          "Settings 里的包记录与用户状态",
          "Launcher 的图标缓存",
          "dex2oat 的编译结果",
        ],
        answer: 1,
        explanation:
          "PMS 先读 /data/system 下的 packages.xml、packages.list 与 runtime-permissions.xml，建立内存账本，再按分区扫描并与账本对账。解析 manifest 发生在扫描阶段，Launcher 缓存与 dex2oat 都不属于 PMS 启动的第一步。",
      },
      {
        q: "同一个包名出现在 system 与 data 分区，且签名一致，通常谁生效？",
        options: [
          "system 分区版本，因为先扫描",
          "data 分区的高版本，作为升级包覆盖",
          "随机一个",
          "两个都生效，形成双份记录",
        ],
        answer: 1,
        explanation:
          "data 分区的同签名高版本会作为 updated system app 覆盖 system 版本，这是应用升级的常规路径。签名不一致才会冲突；两个都生效会破坏包名唯一性。",
      },
      {
        q: "sharedUserId 组内某个成员换了签名，最可能发生什么？",
        options: [
          "只有该成员安装失败，其他成员不受影响",
          "整组共享 uid 的安装或升级失败",
          "系统自动为新签名创建新 uid",
          "只会影响运行时权限，不影响安装",
        ],
        answer: 1,
        explanation:
          "sharedUserId 要求组内所有成员签名一致，PMS 在扫描或安装时会校验共享 uid 的签名集合，不一致会导致整组失败。系统不会自动拆分成新 uid，也不只是权限问题。",
      },
    ],
  },
  {
    id: "pms-permissions",
    domainId: "framework",
    module: "PMS 与安装",
    title: "权限的三道闸门：protectionLevel、appops 与运行时授权",
    subtitle: "权限回答「能不能」，appops 回答「这一次允不允许」，角色回答「默认是谁」。",
    minutes: 47,
    difficulty: 3,
    tags: ["protectionLevel", "runtime permission", "AppOps", "split permission", "RoleManager"],
    keyPoints: [
      "protectionLevel 是「基础级别加标志位」的位掩码，决定权限是安装即得、运行时申请、同签名授予还是仅限特权应用。",
      "运行时权限按用户、按包存储，授予状态有 USER_SET、USER_FIXED、POLICY_FIXED 等标志，撤销会直接影响进程。",
      "appops 是权限之外的第二道闸，按操作而不是按权限控制，支持前台、后台与一次性授权。",
      "split permission 在升级时把旧权限的授予状态迁移到新权限，迁移失败会让老用户突然失去能力。",
      "权限升级、签名变更与 targetSdk 提升都会改变判定结果，兼容问题的根因往往在清单与平台版本的组合。",
    ],
    sections: [
      {
        type: "p",
        text: "Android 的权限系统经常被简化成「危险权限要动态申请」，但真正决定一次调用是否成功的至少有三层：manifest 里声明的 protectionLevel、PMS 记录的用户授权状态、以及服务侧检查的 appops。三层里任何一层拒绝，调用都会失败，而失败的表现各不相同：有的抛 SecurityException，有的返回空数据，有的让相机预览黑屏。再加上角色、签名、共享 uid、多用户与 targetSdk 兼容逻辑，同一段代码在不同设备上可能得到完全不同的结果。把这三层拆开，才能把「权限明明给了」翻译成可验证的假设。",
      },
      {
        type: "h",
        text: "protectionLevel：权限的准入门槛",
      },
      {
        type: "p",
        text: "protectionLevel 由基础级别与标志位按位或组成。基础级别有 normal、dangerous、signature、internal：normal 安装即授予，dangerous 需要运行时申请，signature 只给同签名应用，internal 只给系统组件。标志位补充语义：privileged 表示只给系统分区应用，development 表示可在开发选项中调整，appop 表示同时受 appops 管，pre23 表示对旧 targetSdk 默认授予，installer 表示由安装器授予，verifier 表示需要校验器确认，instant 表示免安装应用可用，restricted 表示受用户限制。判断一个权限能不能拿到，要同时看基础级别与标志位，不能只看名字。基础级别与标志位的组合还会随平台版本调整，清单里的写法要以目标 SDK 的文档为准。",
      },
      {
        type: "table",
        headers: ["声明", "授予时机", "典型用途"],
        rows: [
          ["normal", "安装时自动授予", "网络状态、前台服务等低风险能力"],
          ["dangerous", "运行时弹窗，用户授权", "相机、定位、通讯录、通知"],
          ["signature", "仅同签名应用", "平台内部能力、共享密钥的组件"],
          ["privileged + signature", "系统分区加白名单", "系统 UI、电话、设置等核心应用"],
          ["appop 标志", "权限之外再受 appops 控制", "相机、麦克风、定位的后台限制"],
        ],
      },
      {
        type: "p",
        text: "最容易误解的是 signatureOrSystem。它历史上表示「同签名或系统分区」，但在新版本里已弃用，普通应用几乎拿不到；新代码不应该依赖它。另一个误解是「系统应用自动拥有所有权限」：privileged 权限必须在 /system/etc/permissions 或 /vendor/etc/permissions 的白名单里显式声明，否则开机扫描时 PMS 会拒绝该应用，甚至让设备无法启动。白名单机制把「谁可以拿什么」的决策留在了 ROM 侧，而不是应用自己声明。签名权限同理：声明方与使用方必须在同一签名下，密钥轮换后还要看 lineage 是否连续。",
      },
      {
        type: "h",
        text: "运行时权限：状态比弹窗复杂",
      },
      {
        type: "p",
        text: "运行时权限的状态按用户、按包存储，核心标志有 USER_SET（用户显式设置过）、USER_FIXED（用户选择「不再询问」）、POLICY_FIXED（策略固定，如设备管理）、REVOKE_WHEN_REQUESTED（下次请求时撤销）。系统还会做自动回收：长期不用的应用权限可能被重置，Android 11 的「一次性授权」在应用退到后台后失效。业务代码不能假设「上次授予了，这次一定还在」；每次使用敏感能力前都要 checkSelfPermission，并在被撤销时走降级路径。撤销权限可能直接杀掉应用进程，所以恢复时要重新初始化，而不是只更新一个布尔值。",
      },
      {
        type: "p",
        text: "请求流程也有细节。requestPermissions 是异步的，结果回到 onRequestPermissionsResult；shouldShowRequestPermissionRationale 为 true 表示用户拒绝过但没勾选「不再询问」，为 false 可能是首次请求，也可能是被永久拒绝，二者要靠「是否请求过」自己区分。Android 12 的定位权限把「精确」与「大致」拆成两个开关，用户选大致时 ACCESS_FINE_LOCATION 不会被授予；Android 13 把通知变成运行时权限，并拆分媒体权限；Android 14 又引入「选中的照片」部分访问。这些变化都不是换个常量就能适配的，清单、请求文案与降级逻辑要一起改。",
      },
      {
        type: "code",
        title: "每次使用前检查，不缓存「已授权」",
        language: "kotlin",
        code: `when {
    ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
            == PackageManager.PERMISSION_GRANTED -> openCamera()

    ActivityCompat.shouldShowRequestPermissionRationale(
        this, Manifest.permission.CAMERA
    ) -> {
        // 先解释再请求，具体 UI 由业务决定
        ActivityCompat.requestPermissions(
            this, arrayOf(Manifest.permission.CAMERA), REQ_CAMERA
        )
    }

    else -> ActivityCompat.requestPermissions(
        this, arrayOf(Manifest.permission.CAMERA), REQ_CAMERA
    )
}
// 权限被撤销后进程可能被杀，恢复时要重新走一遍检查`,
      },
      {
        type: "h",
        text: "AppOps：权限之外的第二道闸",
      },
      {
        type: "p",
        text: "appops 按「操作」而不是「权限」建模：OP_CAMERA、OP_RECORD_AUDIO、OP_FINE_LOCATION、OP_READ_CONTACTS 等。每个操作对每个 uid 有一个模式：allow、ignore、deny、foreground、default。服务侧在真正执行前调用 noteOp 或 startOp，前者用于一次性操作，后者用于需要配对的长时间操作。权限给了但 appops 拒绝，调用仍然失败；反过来，某些 appops 允许的操作甚至不需要对应权限。把权限当成唯一开关，就会在「后台定位被限制」「相机黑屏但没有异常」这类问题上卡住。appops 的判定还受 uid 状态影响：前台与后台的模式可以不同，一次性的「仅本次允许」在操作结束后回到 ask，系统还会对闲置应用做限制。厂商与 MDM 可以覆盖单个应用的 appops，用户也能在设置里逐项关闭。因此「同一版本、同一权限，用户 A 能用用户 B 不能用」是正常现象。排查时用 cmd appops get 看当前模式，再对照 dumpsys package 的权限状态；如果两者都正常，才去怀疑服务实现或 SELinux。角色是第三层：默认浏览器、默认短信这类能力由 RoleManager 持有，不是权限能替代的。",
      },
      {
        type: "code",
        title: "权限、appops 与角色的分层确认",
        language: "bash",
        code: `# 权限授予状态与运行时权限标志
adb shell dumpsys package com.example.app | grep -A 40 "runtime permissions"

# appops 当前模式：相机、麦克风、定位
adb shell cmd appops get com.example.app CAMERA
adb shell cmd appops get com.example.app RECORD_AUDIO
adb shell cmd appops get com.example.app FINE_LOCATION

# 手动授予或撤销，仅用于调试
adb shell pm grant com.example.app android.permission.CAMERA
adb shell pm revoke com.example.app android.permission.CAMERA`,
      },
      {
        type: "h",
        text: "split permission 与升级兼容",
      },
      {
        type: "p",
        text: "split permission 是平台在版本升级时拆分权限的机制：旧权限在升级后被拆成若干新权限，PMS 按 targetSdk 与拆分规则把已有授予状态迁移过去。例如存储权限被拆成按媒体类型划分的读权限，后台定位从前景定位中独立出来。迁移只在升级路径上发生，全新安装不会继承旧状态；如果应用的 targetSdk 很低，平台可能仍按旧模型授予，但新权限的检查已经生效，于是出现「旧权限有、新权限没有」的错位。升级兼容还要考虑签名与共享 uid。签名变更会让 signature 权限失效，sharedUserId 组内任何一个成员换签名都会导致整组安装失败；targetSdk 提升会打开新的兼容开关，原本被容忍的行为突然被拒。权限升级不是「用户重新点一次允许」这么简单，它涉及清单声明、运行时请求、appops 模式与角色持有者四条线。排查线上问题时，先确认设备版本、targetSdk、权限声明与 appops 模式，再决定是改代码还是引导用户。",
      },
      {
        type: "p",
        text: "版本差异几乎每一年都在改权限的边界。Android 6 引入运行时权限；Android 10 把权限管理拆到 PermissionManagerService，并开始自动回收闲置权限；Android 11 增加一次性授权；Android 12 拆分精确与大致定位；Android 13 把通知变成运行时权限，并按媒体类型拆分存储读权限；Android 14 引入选中的照片部分访问；Android 15 继续收紧后台与边缘场景。失败模式也随之变化：老代码可能「权限声明了但新系统不认」，或者「用户选了大致定位，应用却按精确坐标处理」。还有一种常见的是「授权状态与 appops 不同步」：用户在设置里撤销了权限，appops 仍是 allow，服务侧可能先过 appops 再查权限，错误因此表现为两种异常。排查时不要只查一个开关，按声明、授予、appops、角色四条线逐层确认，并带上 userId 与 targetSdk 这两个上下文。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "「权限给了」是一个需要拆开的结论",
        text: "它可能指 manifest 声明了、PM 授予了、appops 允许了、角色也持有，四者缺一不可。SecurityException 只覆盖第一层与第二层的一部分；appops 拒绝往往表现为空结果或服务侧静默失败。定位时按「声明、授予、appops、角色」逐层确认，并注意多用户与工作资料：在用户 0 授予不代表在用户 10 生效。把这条链路写进排查手册，比在代码里到处 try-catch 更有效。",
      },
    ],
    interview: [
      {
        q: "protectionLevel 里的基础级别与标志位分别决定什么？",
        level: "高频",
        a: "基础级别决定权限的准入模型：normal 安装即授予，dangerous 需要运行时申请，signature 只给同签名应用，internal 只给系统组件。标志位补充附加条件：privileged 限定系统分区应用，appop 表示还要过 appops，pre23 影响旧 targetSdk 的默认授予，installer 与 verifier 把授予权交给安装器或校验器，restricted 表示受用户限制。PMS 判定时把两者按位组合，所以「signature 加 privileged」比单独 signature 更严。只看权限名或只看基础级别，都会误判。",
      },
      {
        q: "运行时权限的「一次性授权」和普通授权有什么区别？",
        level: "高频",
        a: "一次性授权只在本次前台使用期间有效，应用退到后台一段时间后系统会撤销，下次使用要重新请求。它适合相机、麦克风、定位这类敏感能力，降低用户长期暴露的风险。普通授权在用户明确允许后会一直保留，直到用户手动撤销或系统自动回收闲置权限。两者在 PM 的权限标志与 appops 模式上都不同，业务不能把一次授权当成永久授权，进程被回收后也要重新检查。",
      },
      {
        q: "为什么权限已经授予，相机还是黑屏？",
        level: "进阶",
        a: "权限只是第一层，相机服务在打开设备前还会检查 appops 的 OP_CAMERA 模式，以及该 uid 是否处于前台、是否被厂商策略限制。appops 为 ignore 或 deny 时，CameraService 可能返回一个空设备或直接断开，应用侧看到的是预览黑屏而不是 SecurityException。排查时先 dumpsys package 确认权限，再 cmd appops get 确认模式，然后看 camera 服务的日志与是否有其他应用占用。把「权限给了」当成「一定能用」，就会漏掉后面两道闸。",
      },
      {
        q: "split permission 迁移失败会表现成什么？",
        level: "进阶",
        a: "升级后旧权限仍然显示已授予，但新权限的检查返回拒绝，应用的能力突然消失，比如读取媒体失败或后台定位拿不到。原因是迁移只在满足 targetSdk 与升级路径时发生，低 targetSdk、跨版本升级或用户曾手动撤销都可能让迁移不完整。表现上不会抛「权限不存在」，而是服务返回空数据或 SecurityException。排查时对比升级前后的 runtime-permissions.xml 与 dumpsys package 的权限列表，确认新权限是否被授予，再决定是重新请求还是引导用户设置。",
      },
      {
        q: "角色（Role）和权限是什么关系？为什么需要角色？",
        level: "系统",
        a: "角色是对「默认应用」这类能力的抽象：默认浏览器、默认短信、默认桌面、默认助理。它们不是单一权限能表达的，因为除了能力还需要互斥、用户选择与系统确认。RoleManager 维护每个角色的持有者，持有者自动获得一组权限与 appops，但角色本身可以独立于权限被撤销。把默认应用做成角色，解决了过去「多个应用同时声明同一 intent filter、系统弹选择框」的碎片化问题，也让权限与「用户选择谁是默认」解耦。排查默认应用相关问题时，既要看权限，也要看角色持有者。",
      },
      {
        q: "同一应用在主用户能用相机，在工作资料里却不能，可能是什么原因？",
        level: "系统",
        a: "权限与 appops 都是按用户存储的，主用户授予不代表工作资料也授予；工作资料还受 DevicePolicyManager 的策略限制，管理员可以禁用相机、麦克风或定位。先确认工作资料下该包的运行时权限与 appops 模式，再看设备策略与工作资料的 UserRestrictions。另一个可能是工作资料里的应用版本或 targetSdk 不同，导致权限模型不一致。排查时带上 userId 查询，不要用当前进程的用户状态代替目标用户。",
      },
    ],
    quiz: [
      {
        q: "下面哪种 protectionLevel 表示「只授予同签名应用」？",
        options: ["normal", "dangerous", "signature", "privileged"],
        answer: 2,
        explanation:
          "signature 只给与声明方同签名的应用。normal 安装即授予，dangerous 需要运行时申请，privileged 是标志位，表示只给系统分区应用，通常与 signature 组合使用。",
      },
      {
        q: "权限已授予但操作仍被拒绝，最应该先检查什么？",
        options: [
          "APK 的 versionCode",
          "appops 对该操作的当前模式",
          "设备的屏幕密度",
          "应用的启动模式",
        ],
        answer: 1,
        explanation:
          "appops 是权限之外的第二道闸，按操作控制相机、麦克风、定位等能力。权限授予后 appops 仍可能是 ignore 或 deny，导致调用失败或返回空数据。versionCode、密度与启动模式都不直接决定权限判定。",
      },
      {
        q: "关于 split permission，下面哪句正确？",
        options: [
          "全新安装也会继承旧权限的授予状态",
          "它只影响 normal 权限",
          "升级时按 targetSdk 把旧权限的授予迁移到新权限",
          "它会自动把应用卸载重装",
        ],
        answer: 2,
        explanation:
          "split permission 在版本升级路径上，把旧权限的授予状态按规则迁移到拆分后的新权限，targetSdk 会影响迁移策略。全新安装没有旧状态可继承，它也不限于 normal 权限，更不会卸载应用。",
      },
    ],
  },
  {
    id: "app-data-multiuser",
    domainId: "framework",
    module: "PMS 与安装",
    title: "应用数据的落地：installd、CE/DE 与多用户下的目录账本",
    subtitle: "每个包的数据目录不是 mkdir 出来的，而是由 installd 按 uid、用户与加密状态签发。",
    minutes: 50,
    difficulty: 3,
    tags: ["installd", "FBE", "CE/DE", "多用户", "备份恢复"],
    keyPoints: [
      "installd 是唯一有权操作应用数据目录的进程，system_server 通过 binder 请求它创建、迁移、清理与统计配额。",
      "CE 与 DE 是两套密钥与目录：解锁前只有 DE 可用，directBootAware 组件才能在锁屏前运行。",
      "多用户下 uid 等于 userId 乘 100000 加 appId，同一个包在不同用户下是不同 uid、不同数据目录。",
      "卸载保留数据只删包记录不删目录，重装同签名可恢复；clear data 才是真正的删除。",
      "备份恢复要过签名、版本与配额三关，恢复后的权限与 appops 不一定原样回来，业务要做兜底。",
    ],
    sections: [
      {
        type: "p",
        text: "应用数据看起来只是 /data/data 下的几个文件，实际上每个目录的创建、属主、SELinux 标签、配额与加密密钥都由系统代管。应用进程自己不能 mkdir 一个新包的数据目录，也不能改自己的 uid，它只能在已经签发好的目录里读写。把这条链拆开，才能解释为什么「卸载重装后数据没了」「解锁前读不到 SharedPreferences」「工作资料里的文件和主用户不互通」「备份恢复后权限被重置」。这些现象分别对应 installd 的目录生命周期、FBE 的密钥状态、多用户的 uid 划分与备份的校验规则。",
      },
      {
        type: "h",
        text: "installd：数据目录的唯一签发者",
      },
      {
        type: "p",
        text: "installd 由 init 启动，运行在独立的 SELinux 域里，持有操作 /data 的必要能力。system_server 不直接碰应用目录，而是通过 IInstalld 发起请求：createAppData 创建 CE/DE 目录并设置 uid、gid、模式与 SELinux 标签；migrateAppData 在用户解锁或升级时把数据从旧位置迁移；clearAppData 清空内容但保留目录；destroyAppData 删除目录；getAppSize 统计缓存与数据大小；setAppQuota 设置配额。dexopt 也走 installd，因为它需要写 /data/dalvik-cache 并保证并发安全。配额统计以 project ID 为单位，du 看到的大小与系统统计可能不同。",
      },
      {
        type: "p",
        text: "这种代理设计把特权操作收口到一个受 SELinux 约束的进程里，framework 只负责策略。代价是错误传播变长：installd 失败时，PMS 只能拿到一个错误码，具体原因在 installd 的日志与内核日志里。常见失败包括磁盘满、配额超限、目录已存在但属主不对、SELinux 拒绝、CE 存储未解锁。排查时先看 logcat 的 installd 行，再看 dmesg 的 avc denied，最后才怀疑应用代码。另一个容易忽略的点是并发：同一包的安装、卸载、清数据可能同时到达，installd 用锁与目录重命名保证不会交叉写。",
      },
      {
        type: "code",
        title: "用户、uid 与数据目录的对应关系",
        language: "bash",
        code: `# 用户、当前用户与包的 uid / dataDir
adb shell pm list users
adb shell am get-current-user
adb shell dumpsys package com.example.app | grep -E "userId=|dataDir="

# 目录大小与配额；CE 目录在解锁前不可读
adb shell du -sh /data/user/0/com.example.app 2>/dev/null
adb shell du -sh /data/user_de/0/com.example.app 2>/dev/null
adb shell dumpsys diskstats | grep -i "quota"`,
      },
      {
        type: "h",
        text: "CE 与 DE：两把钥匙，两套目录",
      },
      {
        type: "p",
        text: "FBE 把应用数据分成两类：设备加密与凭据加密。DE 的密钥在设备启动时可用，不需要用户解锁；CE 的密钥由用户的锁屏凭证派生，解锁后才挂载。CE 密钥不是直接由 PIN 派生，而是锁屏校验通过后解开合成密码，再由 vold 安装进内核 keyring；改密码只需重新封装，不必重加密整盘数据。对应目录是 /data/user_de 下的包目录与 /data/user 下的包目录，系统服务的 /data/misc_de 与 /data/misc_ce、/data/system_de 与 /data/system_ce 也是同一套划分。应用默认的数据目录是 CE，只有在 manifest 里声明 directBootAware 的组件才能在解锁前访问 DE。DE 与 CE 不是两个分区，而是同一文件系统上按密钥区分的目录视图。",
      },
      {
        type: "table",
        headers: ["目录", "加密类型", "可用时机", "典型内容"],
        rows: [
          ["/data/user/<userId>/<pkg>", "CE", "用户解锁后", "数据库、SharedPreferences、缓存"],
          ["/data/user_de/<userId>/<pkg>", "DE", "开机后、解锁前", "闹钟、设备标识、锁屏状态"],
          ["/data/misc_ce/<userId>", "CE", "用户解锁后", "系统服务的用户态数据"],
          ["/data/misc_de/<userId>", "DE", "开机后", "系统服务的设备态数据"],
          ["/data/media/<userId>", "CE（媒体）", "解锁后", "共享存储中的照片、下载"],
        ],
      },
      {
        type: "p",
        text: "Direct Boot 不是「应用提前启动」这么简单，它要求组件在没有任何用户上下文的情况下工作：不能读 CE 数据、不能假设账号已登录、不能依赖默认目录里的 SharedPreferences。正确做法是把锁屏前需要的最小状态放进 DE，解锁后再迁移或同步到 CE。迁移本身也有坑：createDeviceProtectedStorageContext 与 createCredentialProtectedStorageContext 返回的是两个不同的 Context，文件不会自动搬家；moveSharedPreferencesFrom 只处理 SharedPreferences，数据库与普通文件要自己复制并校验。密码变更、锁屏方式从无到有，都会触发 CE 密钥重新封装，处理不当会出现「解锁后数据读不出来」。",
      },
      {
        type: "code",
        title: "DE 与 CE 的迁移要显式做",
        language: "kotlin",
        code: `// 锁屏前可用的最小状态放 DE；解锁后再迁移到 CE
val de = context.createDeviceProtectedStorageContext()
val ce = context.createCredentialProtectedStorageContext()

de.getSharedPreferences("boot", Context.MODE_PRIVATE)
    .edit().putLong("last_alarm", alarmAt).apply()

// 只在用户解锁后调用；迁移不是原子的，失败要能重试
val alreadyMoved = ce.getSharedPreferences("boot", Context.MODE_PRIVATE)
    .contains("last_alarm")
if (!alreadyMoved) {
    ce.moveSharedPreferencesFrom(de, "boot")
}`,
      },
      {
        type: "h",
        text: "多用户：同一份代码，多份身份",
      },
      {
        type: "p",
        text: "多用户不是「多开几个桌面」，而是内核层面的 uid 隔离。uid 由 userId 与 appId 组合而成：uid 等于 userId 乘 100000 加 appId。同一个包在主用户与工作资料下 appId 相同、uid 不同，数据目录分别是 /data/user/0 与 /data/user/10 下的同名目录。包状态是全局的，用户状态是局部的：PMS 为每个用户保存 installed、hidden、stopped，新用户创建时按策略安装已有包。工作资料由 DevicePolicyManager 创建，跨资料通信要经过权限与 Intent 过滤，不能直接读对方目录。用户切换与删除也有代价：切换用户时，系统会切换 CE 密钥与存储挂载，后台进程可能被杀；删除用户会删除对应的 /data/user 目录，但共享存储中的媒体要单独清理。应用如果缓存了绝对路径，在用户切换后可能指向已卸载的目录。更隐蔽的是「同一应用多进程多用户」：进程的 uid 决定它能访问哪份数据，Service 在工作资料里启动，读到的是工作资料的数据，而不是主用户的。判断「数据在哪」时，先确认进程的 uid 与 userId，再看路径。",
      },
      {
        type: "h",
        text: "备份、恢复与卸载保留",
      },
      {
        type: "p",
        text: "备份有三条路径：Auto Backup 把应用数据传到云端，配额通常 25 MB；BackupAgent 提供 key-value 或 full backup 的自定义逻辑；设备间迁移走另一套传输通道。三条路径都受 allowBackup、fullBackupContent 或 dataExtractionRules 控制，cache 与 no_backup 目录默认排除。恢复时要过签名校验与版本检查：签名不一致直接拒绝，versionCode 回退要看 restoreAnyVersion。恢复完成后，运行时权限与 appops 不一定原样回来，业务要在首次启动时重新检查，而不是假设「备份过就等于授权过」。卸载保留数据由 -k 或 DELETE_KEEP_DATA 触发：PMS 删除包记录与 APK，但保留 /data/user 下的包目录与 DE 目录；重装同签名应用时，installd 发现目录已存在且属主匹配，就复用而不是重建，数据于是「回来了」。这和 clear data 完全不同：后者保留包，只清空目录内容，并把运行时权限重置。很多「卸载重装数据还在」的困惑，来源就是把 -k 当成了普通卸载；反过来，「明明卸载了存储没释放」通常是多用户下还有其他用户装着，或者媒体目录没清。判断时用 pm list packages --user 与 du 对照，而不是只看设置里的一个条目。备份与恢复还受设备加密状态影响，锁屏前恢复 CE 数据会失败，通常要等用户解锁后重试。",
      },
      {
        type: "p",
        text: "版本差异与失败模式集中在密钥与目录两侧。Android 7 引入 Direct Boot 与 FBE，Android 10 起新设备基本强制 FBE，Android 11 之后增量安装与快照让数据目录出现更多中间态，Android 12 用 dataExtractionRules 取代部分 fullBackupContent 配置。失败模式上，installd 创建目录失败会以错误码回到 PMS，常见原因是磁盘满、配额超限、SELinux 拒绝与 CE 未解锁；迁移失败会让应用在解锁后读到空数据；备份恢复失败通常卡在签名、版本或配额，恢复后的权限与 appops 也可能与备份时不同。还有一种隐蔽情况是「目录存在但属主不对」：旧包卸载不彻底，新包复用了同一个路径，installd 发现 uid 不匹配就拒绝复用，应用表现为无法写文件。排查时先看 installd 与 vold 的日志，再用 ls -ln 确认目录属主与标签，最后才看应用的文件操作。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "CE 数据在解锁前不可读，不是 bug",
        text: "开机后、用户解锁前，CE 密钥不可用，/data/user 下的包目录读出来是空或直接报错。声明了 directBootAware 的组件如果去读 CE 目录，会拿到失败而不是数据；没有声明的组件根本不会在这个阶段启动。把「开机收不到广播」「锁屏前读不到配置」当成系统问题之前，先确认组件是否 directBootAware、数据是否在 DE、用户是否已解锁。另一个常见错误是把账号 token 放进 DE，解锁前就能被读到，安全性反而下降。",
      },
    ],
    interview: [
      {
        q: "为什么应用不能自己创建 /data/data 下的目录？",
        level: "高频",
        a: "应用进程以独立 uid 运行，/data/data 或 /data/user 的父目录属于 system 或 root，SELinux 也不允许应用在顶层创建任意目录。目录的属主、模式、SELinux 标签与配额必须由 installd 按 PMS 的请求签发，否则一个应用就能伪造另一个应用的目录或越权读写。所以应用只能在自己已被分配的目录里 mkdir，卸载、清数据、迁移也必须经由 installd。这个设计把特权操作收口，代价是应用与系统之间多了一层 binder 请求。",
      },
      {
        q: "CE 与 DE 的区别是什么？什么样的数据应该放 DE？",
        level: "高频",
        a: "CE 是凭据加密，密钥由用户锁屏凭证派生，解锁后才可用；DE 是设备加密，密钥在开机时就可用了，不依赖用户解锁。应该放 DE 的是锁屏前就必须工作的最小状态：闹钟、设备标识、锁屏相关配置、需要在 Direct Boot 阶段接收广播的组件所需数据。账号 token、聊天记录、照片这类敏感数据应该留在 CE，否则解锁前就能被读到，失去加密的意义。放错方向的代价要么是开机功能不可用，要么是安全性下降。",
      },
      {
        q: "多用户下 uid 是怎么算的？为什么同一个应用在不同用户下 uid 不同？",
        level: "进阶",
        a: "uid 等于 userId 乘 100000 加 appId，appId 在包级别分配，跨用户复用，userId 区分用户。这样 kernel 可以把不同用户下的同一应用当成不同主体，分别做文件权限、SELinux 与配额控制，数据目录也能按 uid 隔离。同一个应用在主用户与工作资料下因此是两个 uid，互相不能直接读目录。理解这个公式，才能解释为什么 pm list packages --user 与 dumpsys package 的 userId 对不上，以及为什么跨用户共享要走 ContentProvider 或 MediaStore。",
      },
      {
        q: "卸载时保留数据（-k）和 clear data 有什么本质区别？",
        level: "进阶",
        a: "保留数据的卸载会删除包记录与 APK，但留下 /data/user 与 /data/user_de 下的包目录，重装同签名应用时 installd 复用原目录，数据恢复。clear data 不卸载包，只清空目录内容并把运行时权限重置，应用还在但数据没了。前者适合「先卸了以后再装回来」的场景，后者适合「重置应用」。两者都不等于删除用户：删除用户才会清掉该用户下所有应用的数据，而且共享存储要单独处理。",
      },
      {
        q: "备份恢复后应用崩溃，怀疑数据不完整，你怎么查？",
        level: "系统",
        a: "先确认恢复是否真的成功：看 BackupManager 的日志、应用的数据目录大小与关键文件是否存在，再对比备份时的 versionCode 与当前版本。恢复要过签名与版本检查，签名不一致会整包拒绝，versionCode 回退可能只恢复部分数据。然后看应用启动时的异常：数据库 schema 不匹配、SharedPreferences 类型冲突、文件缺失都可能让初始化崩溃。必要时在恢复后先跑一次数据校验与迁移，再放开业务逻辑。不要假设「备份过就等于完整」，备份配额与排除规则会漏掉大文件。",
      },
      {
        q: "工作资料里的应用读不到主用户的文件，是权限问题还是设计如此？",
        level: "系统",
        a: "这是设计如此。工作资料是独立用户，uid 不同、CE 密钥不同、数据目录不同，应用即使有存储权限也只能看到自己用户下的共享存储视图。跨资料访问要经过 DevicePolicyManager 的策略与 Intent、ContentProvider 的显式授权，不能靠绝对路径。把工作资料当成「同一个应用的第二份数据」是常见误解；它更像另一台设备上的同一应用，只是由同一套 PMS 管理。排查时先确认进程的 userId，再确认访问路径属于哪个用户。",
      },
    ],
    quiz: [
      {
        q: "下面哪个进程负责创建应用的数据目录并设置属主与 SELinux 标签？",
        options: ["应用自身", "system_server", "installd", "SurfaceFlinger"],
        answer: 2,
        explanation:
          "installd 接收 system_server 的 IInstalld 请求，创建、迁移、清理应用数据目录并设置 uid、gid、模式与标签。应用没有权限在顶层创建目录，system_server 也不直接操作 /data。",
      },
      {
        q: "用户在解锁前，应用最可能读到哪类数据？",
        options: [
          "CE 目录下的数据库",
          "DE 目录下、由 directBootAware 组件访问的数据",
          "共享存储中的照片",
          "其他用户的 CE 数据",
        ],
        answer: 1,
        explanation:
          "解锁前 CE 密钥不可用，CE 目录、共享存储与其他用户的数据都读不到；只有 DE 目录可用，且需要组件声明 directBootAware 才能在 Direct Boot 阶段运行。",
      },
      {
        q: "同一应用在主用户与工作资料下的 uid 关系是？",
        options: [
          "完全相同，因为 appId 相同",
          "uid 相同但数据目录不同",
          "uid 不同，由 userId 与 appId 组合而成",
          "工作资料使用随机 uid，无法计算",
        ],
        answer: 2,
        explanation:
          "uid 等于 userId 乘 100000 加 appId，appId 跨用户复用，userId 区分用户，因此同一应用在不同用户下 uid 不同。这正是跨用户数据隔离的基础。",
      },
    ],
  },
];
