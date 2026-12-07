// Native Atlas · Android Framework · WMS 与显示 进阶专题 A
// 六个专题：焦点与输入归属、窗口动画事务、重父化迁移、挖孔安全区、折叠姿态、多显示账本。
// 与 framework.js、framework-plus-a.js 同一套 schema：sections 只用 p / h / code / callout / table / list 六种块。
// 写法：先给数据结构与状态机，再给失效模式与取舍，最后给可观测性与验证手段。
// 代码为示意，省略 import 与样板；全部使用普通字符串，不使用模板字面量。

export const FRAMEWORK_PLUS2_WMS_A_TOPICS = [
  {
    id: "wms-window-focus",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 9,
    title: "焦点窗口与输入归属：一次点击到底落在谁身上",
    subtitle: "焦点不是 UI 的高亮状态，而是一份随时可以被撤销的输入租约。",
    minutes: 46,
    difficulty: 3,
    tags: ["WindowManagerService", "InputDispatcher", "焦点", "touchableRegion", "输入 ANR", "FLAG_NOT_FOCUSABLE"],
    keyPoints: [
      "WMS 决定焦点，InputDispatcher 执行分派：窗口的 InputWindowHandle 带着 touchableRegion 与 flags 经 setInputWindows 同步过去，输入系统只认这份契约。",
      "按键、返回、遥控器这类非触摸事件投给 focused window；触摸事件按坐标命中 touchableRegion 的最上层窗口，两条判定独立，所以存在「能点但按键无效」。",
      "同一 display 在同一时刻最多一个焦点窗口，切换走「先发 FOCUS_OUT、置空焦点、再发 FOCUS_IN」，中间的空窗期会丢弃 pending 事件而不是排队等新焦点。",
      "FLAG_NOT_FOCUSABLE 让窗口退出按键通道并隐含 NOT_TOUCH_MODAL，FLAG_NOT_TOUCHABLE 让它退出触摸通道；输入法窗口是「可触摸、不抢焦点」的典型。",
      "input ANR 的判据是事件从入队到消费完成超过阈值，dumpsys input 的 focused 记录与 pending 队列、加上主线程栈，才能区分「没收到」与「收到没处理」。",
    ],
    sections: [
      {
        type: "p",
        text: "悬浮窗上点得动，按下返回键却毫无反应；遥控器应用里方向键偶尔落到底层页面；分屏拖动之后输入法弹到了另一块屏幕。这三类问题看起来分散，根因却都落在同一个判定上：这批输入归谁。窗口系统把「归属」拆成两份契约，一份决定谁能收触摸，一份决定谁能收按键与非触摸事件。它们由不同代码路径计算，也由不同账本记录，因此一个窗口完全可能「可点但不可按键」。这不是 bug，而是两份契约描述的对象本来就不同。把这两份契约分开看，才能解释为什么修应用代码常常无效。",
      },
      {
        type: "h",
        text: "两条判定链：焦点与命中测试",
      },
      {
        type: "p",
        text: "WMS 在 relayout、可见性变化与焦点变化之后，把每个窗口的 InputWindowHandle 下发给 InputDispatcher，其中包含 token、frame、touchableRegion、flags、inputConfig 与分发超时。触摸事件到达时，InputDispatcher 按输入窗口列表的顺序从上往下找第一个「包含该坐标且可触摸」的窗口，命中就投递，否则交给系统手势区或直接丢弃。按键、返回、遥控器不经过命中测试，只投给焦点窗口。焦点由 WMS 侧的 computeFocusedWindowLocked 从 DisplayContent 的窗口栈顶向下找第一个 canReceiveKeys 的窗口：可见、未暂停、没有 FLAG_NOT_FOCUSABLE，三者缺一不可。触控模式下还可能根本没有焦点窗口，此时按键会被丢弃而不是寻找替代者。",
      },
      {
        type: "code",
        title: "三份账本：窗口焦点、输入焦点与命中区域",
        language: "shell",
        code: "adb shell dumpsys window displays | grep -E \"Display:|mCurrentFocus|mFocusedApp\"\nadb shell dumpsys input | grep -E \"FocusedWindows|FocusedApplications|PendingEvent\"\nadb shell dumpsys window windows | grep -E \"Window #|mViewVisibility|fl=\"",
      },
      {
        type: "p",
        text: "焦点切换不是原子的。updateFocusedWindowLocked 先给旧窗口发 FOCUS_OUT，把输入焦点置空，丢弃发往旧焦点的 pending 事件，再给新窗口发 FOCUS_IN。这段空窗期是有意设计的：若不丢弃，输入法里未提交的按键、返回键的按下与抬起就可能被拆到两个进程，语义直接错乱。代价是空窗期内的按键真的会丢，所以「窗口刚显示时按返回无效」多半不是应用没处理，而是那一刻焦点还没建立。还有一层容易忽略：窗口失焦并不会清掉 View 树内部的焦点，恢复后仍指向原来那个 View，于是开发者看到「View 一直有焦点」却收不到按键。因此对时序敏感的操作，例如弹窗后立刻注入按键或自动聚焦输入框，应该等焦点回调之后再触发，而不是在 show 之后同步执行。",
      },
      {
        type: "table",
        headers: ["事件类型", "判定依据", "典型症状", "第一手证据"],
        rows: [
          ["触摸与滑动", "touchableRegion 命中且窗口可见", "点得动但结果不对", "dumpsys input 的输入窗口列表"],
          ["按键与返回", "focused window 的 canReceiveKeys", "点了完全没反应", "dumpsys window 的 mCurrentFocus"],
          ["遥控器方向键", "窗口焦点加 View 内部焦点", "有焦点却走不动", "Layout Inspector 加 dumpsys window"],
          ["输入法", "mInputMethodTarget 指向的目标", "键盘弹到别的屏", "dumpsys input 的 focused 记录"],
          ["预测性返回手势", "焦点窗口加系统手势区", "侧滑被应用吃掉", "perfetto 的 input 与 wm 轨迹"],
        ],
      },
      {
        type: "h",
        text: "焦点丢失：空窗期与被丢弃的事件",
      },
      {
        type: "p",
        text: "焦点丢失的触发源比想象中多：Activity 进入 pause、窗口 removeView、可见性变成 GONE、锁屏、亮度熄灭、display 被移除、自由窗口开始拖动、以及另一个可聚焦窗口盖上来。WMS 把这些情况统一收敛成「焦点置空」，再在新窗口 attach 完成、可见性成立后重新计算。InputDispatcher 在这一刻会取消旧窗口的 ANR 计时、丢弃它名下的 pending 事件，避免把按键送到已经暂停的进程。焦点重建则依赖下一帧的可见性与 canReceiveKeys 结果，所以「取消一个弹窗后底层收不到按键」通常是底层窗口本身不可聚焦，而不是焦点没回来。这也决定了工程上的选择顺序：需要收返回键的悬浮窗必须可聚焦，但要接受它会抢走输入法目标；纯展示的浮层用 NOT_FOCUSABLE，并自己处理触摸与关闭逻辑；视频全屏不要用 NOT_FOCUSABLE 绕开系统栏，而应该用 insets 控制器隐藏它。遥控器与车机应用还要保证窗口内存在可获得焦点的 View，并检查 descendantFocusability 与 focusable 的组合。验证时用 adb shell input keyevent 与 input tap 分别打两条链路，只点屏幕无法证明按键通道是通的。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "requestFocus 修不了窗口焦点",
        text: "View.requestFocus 只改变 View 树内部的焦点，窗口能否收按键由 WMS 的 canReceiveKeys 决定。把两者混为一谈，就会出现「代码里加了 requestFocus、线上仍然没反应」；反过来，窗口有焦点但内部没有任何 View 可获得焦点时，方向键同样无处可去。",
      },
      {
        type: "h",
        text: "取证顺序：先账本，再事件，最后代码",
      },
      {
        type: "p",
        text: "第一手证据永远在系统账本里。先看 mCurrentFocus 与 mFocusedApp 是否指向预期窗口，再看 dumpsys input 的 focused 记录是否与之一致——两者不一致说明下发还没跟上，属于时序问题。接着看窗口的 flags 与可见性，判断它是否被 canReceiveKeys 排除。最后才回到应用代码，确认按键回调有没有被消费、有没有被父容器拦截。input ANR 的现场必须同时抓 pending 队列与主线程栈：队列里有事件说明应用收到没处理，队列为空说明事件压根没投递，两条路径的修法完全不同。多屏场景要按 display 逐块看，不要拿主屏的账本解释副屏的行为。另一个实操细节是取证时机：dumpsys 必须在故障发生的同一时刻抓取，等窗口切换完成后再看，焦点与 pending 队列往往已经回到稳定态，反而会误导判断。",
      },
      {
        type: "list",
        items: [
          "能点但按键无效：先查 focused window，而不是先改 onKeyDown",
          "窗口刚显示时返回键丢失：焦点空窗期的正常丢弃，改为延迟可交互",
          "悬浮窗抢走输入法：可聚焦窗口的必然代价，需要显式切回目标",
          "弹窗关闭后底层收不到按键：底层窗口本身不可聚焦",
          "dumpsys input 与 dumpsys window 的焦点不一致：同步未完成的时序窗口",
          "方向键走到某个按钮就停住：View 树内部焦点与可见性不匹配",
          "input ANR 但主线程栈空闲：事件可能投给了错误的窗口",
          "分屏后输入法弹错屏：每个 display 有独立的 IME 目标",
          "锁屏后恢复首帧按键丢失：焦点重建晚于窗口可见",
          "用 NOT_FOCUSABLE 规避系统栏，顺手把返回键一起关掉",
        ],
      },
    ],
    interview: [
      {
        q: "「能点但按键无效」应该先查什么？",
        level: "高频",
        a: "先确认窗口是否在焦点账本里：dumpsys window 的 mCurrentFocus 是否指向它，再看 flags 是否有 NOT_FOCUSABLE、是否处于 pause、是否被同 display 上更高层的可聚焦窗口拿走。触摸与按键是两条判定链，能点只证明 touchableRegion 命中了，不证明 canReceiveKeys 成立。确认账本之后才值得看按键回调。",
      },
      {
        q: "焦点切换那一瞬间按下的按键去哪了？",
        level: "高频",
        a: "被丢弃。切换时先发 FOCUS_OUT、把输入焦点置空，并丢弃发往旧焦点的 pending 事件，避免半个手势跨进程；新焦点建立后不会补发。这是有意的取舍：宁可丢一次按键，也不能让按下与抬起落到两个进程。需要不丢的交互应当等窗口稳定可交互后再开放。",
      },
      {
        q: "FLAG_NOT_FOCUSABLE 与 FLAG_NOT_TOUCHABLE 的区别是什么？",
        level: "进阶",
        a: "前者让窗口退出按键通道，并隐含 NOT_TOUCH_MODAL，即不阻塞窗口外的触摸；后者让窗口退出触摸通道。两者可以叠加，得到完全旁路的装饰性窗口。注意 NOT_FOCUSABLE 的窗口仍然可以有触摸区域，这正是输入法窗口与悬浮球能收点击却不抢焦点的原因。",
      },
      {
        q: "输入法窗口不抢焦点，为什么还能收到触摸与编辑事件？",
        level: "进阶",
        a: "输入法窗口是 NOT_FOCUSABLE 但可触摸，WMS 还会把它标记为输入法目标；按键仍归应用焦点窗口，输入法通过 InputConnection 参与编辑，而不是靠抢焦点。这样应用焦点、按键归属与输入法面板的显示可以各自独立，代价是 IME 目标的维护多了一份账本，切换窗口时容易过期。",
      },
      {
        q: "多显示器下焦点是怎么分配的？",
        level: "系统",
        a: "每个 DisplayContent 有独立的焦点窗口与 focused app，InputDispatcher 按 displayId 维护各自的 focused 记录；触摸按事件里的 displayId 命中，键盘事件去焦点所在 display。镜像只是在合成阶段复制图层，不复制 WindowState，所以在镜像屏上直接 addView 会落到创建者那块 display。",
      },
      {
        q: "input ANR 和普通 ANR 是什么关系？",
        level: "系统",
        a: "同一套 ANR 机制的不同触发源：input 是事件从入队到消费完成超时，普通 ANR 是生命周期、广播或服务超时。input ANR 的栈里常见主线程卡在锁、IO 或同步 binder 上，但也可能是事件投错了窗口。取证要同时看 pending 事件与 traces，只看栈会把「没收到」误判成「处理慢」。",
      },
    ],
    quiz: [
      {
        q: "触摸命中与按键归属的关系是？",
        options: [
          "同一套判定，命中即可收按键",
          "两条独立判定，分别看 touchableRegion 与 focused window",
          "触摸优先，收到触摸就自动获得焦点",
          "按键优先，有焦点就能收触摸",
        ],
        answer: 1,
        explanation:
          "触摸走命中测试，按键走焦点窗口；两条链由不同状态计算，所以会出现可点但不可按键的窗口。",
      },
      {
        q: "焦点窗口被移除时，发往它的 pending 按键事件会怎样？",
        options: [
          "排队等待新焦点建立后补发",
          "被丢弃，避免跨窗口拆分手势",
          "转交给输入法窗口处理",
          "交给系统栏兜底消费",
        ],
        answer: 1,
        explanation:
          "焦点置空时 InputDispatcher 会丢弃旧焦点的 pending 事件，这是防止按下与抬起落到不同进程的取舍。",
      },
      {
        q: "某悬浮窗能点但按返回无效，最可能的原因是？",
        options: [
          "没有申请悬浮窗权限",
          "窗口是 NOT_FOCUSABLE，不在焦点账本里",
          "触摸区域被错误地设成了全屏",
          "没有重写 onBackPressed",
        ],
        answer: 1,
        explanation:
          "能点说明触摸链通；返回键属于按键链，需要窗口可聚焦。权限问题会让窗口根本加不上，而不是只丢按键。",
      },
    ],
  },
  {
    id: "wms-window-animation",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 10,
    title: "窗口动画：AppTransition 与 SurfaceControl 事务边界",
    subtitle: "窗口动画动的是合成器里的一层 Surface，不是应用那棵 View 树。",
    minutes: 48,
    difficulty: 3,
    tags: ["AppTransition", "SurfaceControl", "leash", "starting window", "RemoteAnimation", "事务"],
    keyPoints: [
      "窗口动画的播放主体在 WMS 与 SurfaceFlinger：每个参与窗口被套一个 leash，动画只改 leash 的位置、缩放与透明度，窗口自己的 buffer 不动。",
      "AppTransition 按 open、close、change、to-back 分类编排，参与方包括发起者、目标窗口、壁纸与输入法，各方可提供本地 AnimationAdapter 或跨进程 RemoteAnimation。",
      "Transaction 里的 setPosition、setMatrix、setAlpha 只是待提交状态，apply 之后才生效；提交时机不跟 vsync 对齐，就会出现相位错乱与半帧。",
      "关闭动画常配截图：窗口已经从 WMS 摘除，leash 仍持有 surface 把动画播完；启动动画常用 starting window 或 splash 占位，再切到真实窗口。",
      "动画与 relayout 是两条并发路径：动画期间的新 frame 会让动画目标过期，表现为「跳一下」；结束时应以最终 frame 重新对齐，而不是相信中间值。",
    ],
    sections: [
      {
        type: "p",
        text: "冷启动时先白屏再闪一下黑，返回桌面时应用窗口缩小的同时内容已经消失，分屏切换后窗口停在错误的位置——这些现象常被归因于「动画没写好」，实际是三层东西在互相追赶：WMS 的过渡编排、SurfaceControl 的事务提交、以及应用侧的 relayout。窗口动画不跑在应用主线程上，所以主线程卡顿不会直接让动画停顿；但它同样会出问题，只是出问题的方式变成跳帧、黑闪与动画结束后的错位。要定位这类问题，必须知道动画作用在哪一层、由谁提交、以及在什么时刻被 relayout 打断。同一个现象可能由三层中的任意一层引起，先分层再归因，比反复调整动画时长有效得多。",
      },
      {
        type: "h",
        text: "leash：把窗口包进一层可变换的图层",
      },
      {
        type: "p",
        text: "WMS 给每个窗口持有一个 SurfaceControl。播放动画时，SurfaceAnimator 会新建一层 leash，把窗口的 surface reparent 到 leash 之下，再把动画作用在 leash 上：位置、缩放、alpha 都写在 leash 的 Transaction 里。这样窗口自身的缓冲区与坐标系不用重建，动画结束把 surface reparent 回原来的父级、销毁 leash 即可。leash 的父级通常是窗口原本的父容器，因此裁剪、层级与 z 序在动画期间保持不变。这也解释了一个常见误解：给 View 加属性动画并不会改变窗口动画，因为两者作用的对象根本不是同一棵树。",
      },
      {
        type: "code",
        title: "同一类事务：应用自有图层与系统 leash 的写法一致",
        language: "java",
        code: "SurfaceControl.Transaction tx = new SurfaceControl.Transaction();\ntx.setPosition(overlay, left, top);\ntx.setMatrix(overlay, scale, 0f, 0f, scale);\ntx.setAlpha(overlay, alpha);\ntx.apply();\n// overlay 是应用自己创建的图层；系统窗口的 leash 由 WMS 用同一类事务驱动\n// 需要与首帧对齐时，事务要 defer 到 buffer 就绪，而不是立即 apply",
      },
      {
        type: "p",
        text: "需要澄清的是：上面的代码是应用自有图层的写法，窗口的 leash 由系统创建，应用拿不到。真正要记住的是事务语义：一次 apply 是一批原子修改，多次 apply 之间是可见的中间态。WMS 在动画开始、每帧推进、动画结束时各提交一次事务，并在窗口首帧未就绪时用 defer 机制把变换推迟到 buffer 到位，避免「先动了一层还没内容的壳」。应用侧能参与的只有窗口进出场动画的资源与 ActivityOptions，无法直接改窗口 leash 的事务。每帧变换还需要与刷新周期对齐：WMS 在事务里带上目标帧的时间戳，合成器据此决定在哪个周期生效，时间戳算错会让动画整体提前或滞后一帧，表现为开头顿一下或结束多停一拍。",
      },
      {
        type: "table",
        headers: ["动画场景", "发起与编排", "参与图层", "常见问题"],
        rows: [
          ["冷启动进入", "WMS 过渡加 starting window", "启动窗口、应用首帧、壁纸", "白屏时长、首帧黑闪"],
          ["返回与关闭", "WMS 过渡加关闭截图", "应用 leash、桌面、壁纸", "内容先消失、残影"],
          ["任务切换", "Launcher 的 RemoteAnimation", "任务快照、目标窗口", "快照比例错误、跳位"],
          ["分屏与自由窗口", "WMS 的 change 过渡", "两个任务、分割条", "动画中 relayout 导致跳一下"],
          ["输入法弹出", "IME 与 WMS 协同", "IME 窗口、应用窗口", "应用内容被顶起两次"],
        ],
      },
      {
        type: "h",
        text: "启动、关闭、切换：三种动画各自的坑",
      },
      {
        type: "p",
        text: "启动动画的难点在「还没有内容」。系统先显示 starting window 或 splash，等应用报告首帧后再切换；如果应用首帧迟迟不来，用户看到的就是一段很长的占位。关闭动画的难点在「内容已经没了」：窗口从 WMS 摘除后 surface 仍被 leash 持有，动画播完才真正释放，所以 removeView 之后还能看到窗口在动是正常行为，不是泄漏。切换动画的难点在「两个窗口都要动」：分屏、旋转、自由窗口拖动会让两棵子树同时 relayout，动画目标在过程中不断变化，任何一方按旧 frame 计算都会错位。关闭动画还依赖应用侧的最后一帧是否已经提交，若窗口在销毁前还有一笔事务在途，动画可能从旧内容开始，看起来像「先闪一下旧画面再缩小」。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "关掉动画不等于优化",
        text: "把 window_animation_scale 设为 0 会让过渡瞬时完成，问题从「动画期间错位」变成「切换瞬间错位」，仍然存在，只是更难看见。它适合用来区分「动画引起」与「布局引起」，不适合当作验收标准；验证时应在动画开启的默认设置下观察。",
      },
      {
        type: "p",
        text: "事务一致性是「跳一下」的根源。动画开始时 WMS 会锁定目标 frame 并据此生成每帧变换；如果此时应用因为内容变化触发 relayout，WindowState 的 frame 被更新，而动画仍在按旧 frame 插值，结束时就必须瞬间跳到新位置。系统的做法是在动画期间延迟部分 relayout、或在动画结束后重新对齐，但应用侧仍可能通过频繁改窗口尺寸把这条路径踩出来。可控的做法是：进入与退出动画期间避免修改窗口的尺寸与 gravity，需要改就等动画结束的回调之后再改。如果业务确实要在过渡中改变内容，应该让变化发生在窗口内部、由应用自己重组，而不是改窗口尺寸让 WMS 重新布局，这样动画的几何目标保持稳定，视觉上也不会出现二次位移。另一种可接受的折中是让动画先结束，再用一次短促的 relayout 收敛到新尺寸，代价是多一帧可见的跳变。",
      },
      {
        type: "h",
        text: "观测：动画到底卡在哪一层",
      },
      {
        type: "list",
        items: [
          "白屏久：先看 starting window 的存在时长，再看应用首帧时间",
          "首帧黑闪：检查窗口背景与 splash 退出时机是否重叠",
          "关闭残影：确认 leash 释放时机，而不是怀疑 View 泄漏",
          "动画抖动：对比应用帧与合成帧的时间戳，区分掉帧与事务相位",
          "结束跳位：抓动画最后一帧与 relayout 后的 frame 对比",
          "快照比例错：检查任务快照的裁切与显示尺寸是否一致",
          "输入法顶起两次：IME 动画与应用 insets 处理重复",
          "分屏拖动卡顿：看两侧是否都在动画期间 relayout",
          "旋转动画错层：确认动画目标是否跟随配置变更重建",
          "动画 scale 为 0 时才复现：时序依赖被放大，按真实时长回归",
        ],
      },
    ],
    interview: [
      {
        q: "窗口动画为什么不受应用主线程卡顿影响？",
        level: "高频",
        a: "因为它作用在 SurfaceControl 的 leash 上，由 WMS 提交事务、由 SurfaceFlinger 合成，不经过应用主线程的 measure 与 draw。应用主线程卡住只会让内容停止更新，leash 的位移与缩放照常推进。代价是动画与内容可能脱节：窗口在动，里面的画面是旧的。",
      },
      {
        q: "removeView 之后窗口还在动，是泄漏吗？",
        level: "高频",
        a: "通常不是。关闭动画期间窗口已经从 WMS 的窗口列表摘除，但 leash 仍持有 surface 把动画播完，结束后才释放。真正的泄漏表现为 dumpsys 里窗口长期存在、ViewRootImpl 没有走完 die。区分方法是看动画结束后窗口是否消失，以及 mDyingViews 是否清空。",
      },
      {
        q: "Transaction 里设置 alpha 后为什么没生效？",
        level: "进阶",
        a: "setAlpha 只是把修改写进待提交的批次，必须 apply 才会送进合成器；而 apply 的时机决定它落在哪一帧。如果 apply 发生在 buffer 更新之前，看到的就是旧内容新透明度。需要与首帧严格对齐时，应该用 defer 把事务推迟到 buffer 就绪，而不是提前 apply。",
      },
      {
        q: "动画结束时窗口「跳一下」，根因是什么？",
        level: "进阶",
        a: "动画按开始时的 frame 插值，期间 relayout 改了 frame，结束瞬间必须从插值结果跳到新 frame。根因是动画目标与布局目标不一致，常见于动画期间改窗口尺寸、gravity 或进出分屏。修法是动画期间冻结尺寸变化，或让动画在 relayout 后重建。",
      },
      {
        q: "AppTransition 与 RemoteAnimation 的分工是什么？",
        level: "系统",
        a: "AppTransition 在 WMS 里决定过渡类型、参与方与超时；RemoteAnimation 把动画执行权交给另一个进程（通常是 Launcher），由它控制各参与图层的变换，WMS 只负责准备 leash 与在结束时收尾。这样做能让桌面主导应用打开与关闭的视觉一致性，代价是跨进程时序更难保证，超时兜底必须存在。",
      },
      {
        q: "怎么证明启动慢是动画问题而不是应用启动慢？",
        level: "系统",
        a: "把链路拆成三段：starting window 出现时间、应用首帧上报时间、过渡结束时间。首帧晚说明是应用启动慢；首帧早但过渡迟迟不结束，说明动画或等待参与方超时；首帧与过渡都正常而用户仍觉得慢，才轮到视觉设计。三段各有独立的时间戳，不能只看总时长。",
      },
    ],
    quiz: [
      {
        q: "窗口动画直接作用的对象是？",
        options: [
          "应用进程里的 View 树",
          "窗口的 leash 图层",
          "SurfaceFlinger 的显示设备",
          "WindowManager 的 LayoutParams",
        ],
        answer: 1,
        explanation:
          "WMS 为窗口套一层 leash，动画改 leash 的变换与透明度，窗口 buffer 不动；View 动画与窗口动画是两套机制。",
      },
      {
        q: "关闭动画期间 removeView 已调用但窗口仍可见，原因是？",
        options: [
          "ViewRootImpl 没有执行 die",
          "leash 仍持有 surface，等动画播完才释放",
          "WMS 忘记移除窗口记录",
          "应用进程还没有被回收",
        ],
        answer: 1,
        explanation:
          "关闭动画的载体是 leash，它让 surface 在窗口摘除后继续存在到动画结束，这是设计行为而非泄漏。",
      },
      {
        q: "动画最后一帧位置突然变化，最可能的原因是？",
        options: [
          "动画时长设置过短",
          "动画期间 relayout 更新了窗口 frame，动画目标过期",
          "leash 的父级 z 序变化",
          "应用没有设置 windowAnimations",
        ],
        answer: 1,
        explanation:
          "动画按开始时的 frame 插值，期间 frame 被 relayout 改写就会在结束瞬间跳到新位置。",
      },
    ],
  },
  {
    id: "wms-window-reparent",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 11,
    title: "窗口迁移与重父化：分屏、PiP 与多屏切换的两层树",
    subtitle: "换父亲的时候，WMS 的 DisplayArea 树与合成器的图层树必须一起改。",
    minutes: 50,
    difficulty: 3,
    tags: ["DisplayArea", "reparent", "SurfaceControl", "PiP", "分屏", "leash"],
    keyPoints: [
      "窗口的位置由两棵树共同决定：WMS 的 DisplayArea 树决定层级、裁剪、动画与配置，SurfaceFlinger 的图层树决定实际合成顺序，二者必须一致。",
      "reparent 是成对动作：先备好新父容器与 leash，再改 WindowState 的父、改 SurfaceControl 的父、提交事务、最后 relayout；只改一边就是错层或黑块。",
      "跨 display 迁移等于换一本 DisplayContent 账本：焦点、输入通道、InsetsState、密度与配置全部重建，应用侧通常表现为 relaunch。",
      "分屏、PiP、自由窗口的进出由 Task 与 WindowContainer 的 reparent 驱动，过渡期间用 leash 维持视觉连续，动画结束才真正换父。",
      "失败必须能回滚：目标 display 已移除、token 失效、窗口类型不允许跨屏时，WMS 拒绝并恢复原父级，否则窗口会变成两个账本都不认的孤儿。",
    ],
    sections: [
      {
        type: "p",
        text: "分屏拖动到一半，屏幕下半部分突然变成黑块；PiP 退出后窗口回到了错误的位置；外接屏拔出后应用窗口消失但进程还活着。这三类现象都指向同一个动作：窗口换父亲。WMS 侧的层级是一棵 DisplayArea 树，合成器侧是另一棵 SurfaceControl 树，窗口迁移必须让两棵树同时改变，并让配置、焦点、Insets 与输入跟着重建。任何一步只做了一半，用户看到的就是黑块、错层或者窗口「失踪」，而应用自身的代码往往完全正确。这类问题最难的地方在于日志通常一切正常：没有崩溃、没有 ANR，应用甚至不知道自己的窗口换过父亲，只能从系统侧的账本里看出两棵树已经分叉。",
      },
      {
        type: "h",
        text: "两棵树：DisplayArea 与 SurfaceControl 层级",
      },
      {
        type: "p",
        text: "每个 DisplayContent 下有一棵 DisplayArea 树：RootDisplayArea 是根，往下是 TaskDisplayArea、Feature 容器（单手模式、放大、输入法容器、挖孔隐藏）与 Tokens 容器，窗口挂在其中某个 DisplayArea 下。这棵树决定窗口的父级、裁剪区域、z 序基准、动画归属与配置继承。SurfaceFlinger 侧，每个 WindowState 持有一个 SurfaceControl，它的父级通常对应 DisplayArea 的 surface；合成顺序、裁剪与变换最终由这棵树执行。WMS 的树是权威决策，合成器的树是执行结果，二者靠事务提交同步。挂载的容器还决定动画归属：同一 DisplayArea 下的窗口能被同一次过渡编排，跨容器的迁移则必须拆成两段动画，否则参与方拿不到对方的 leash。",
      },
      {
        type: "code",
        title: "同时观察两棵树的对齐情况",
        language: "shell",
        code: "adb shell dumpsys window tokens | grep -E \"DisplayArea|WindowToken|Window #\"\nadb shell dumpsys SurfaceFlinger --list | grep -E \"ActivityRecord|SurfaceView|Bounds\"\nadb shell dumpsys activity activities | grep -E \"mDisplayId|taskId|mResumed\"",
      },
      {
        type: "p",
        text: "一次完整的迁移有严格顺序。先在目标父级下准备好容器与 leash，再把 WindowState 从旧 DisplayArea 摘出挂到新父级，同步把 SurfaceControl reparent 到新父级的 surface，然后提交事务并申请 relayout 让新的 frame、crop 与变换生效，最后才通知应用配置变化。顺序颠倒的代价很具体：先改 WMS 树而事务还没提交，下一帧合成器仍按旧父级裁剪，窗口会被裁成旧尺寸；先改图层树而 WMS 还没更新，窗口的触摸区域与可见性判断就对不上，表现为「看得到点不到」。迁移还要处理父子窗口链：带子窗口的窗口换父时，子窗口必须跟着换，或者先解除父子关系再重建，否则子窗口仍按旧父的坐标系定位，出现主窗口正确、弹窗漂移的现象。",
      },
      {
        type: "table",
        headers: ["迁移场景", "WMS 侧动作", "合成器侧动作", "应用可见结果"],
        rows: [
          ["进入分屏", "Task 挂到分屏容器并重建 bounds", "surface reparent 到新父并改 crop", "配置变化，可能重建"],
          ["进入 PiP", "窗口挂到固定任务容器并缩放", "leash 过渡后 reparent，改缩放与位置", "进入画中画模式回调"],
          ["拖到另一块屏", "换 DisplayContent，重建焦点与 Insets", "surface 挂到新 display 的根之下", "通常 relaunch 到新屏"],
          ["副屏被移除", "销毁 DisplayContent 并级联移除窗口", "子树整体销毁", "窗口消失，配置变化"],
          ["旋转与改尺寸", "不换父，更新 bounds 与配置", "更新 crop 与变换", "重建或自行处理"],
        ],
      },
      {
        type: "h",
        text: "跨屏：换的是整本账",
      },
      {
        type: "p",
        text: "同一 display 内换父只动层级与裁剪，跨 display 则是换账本。DisplayContent 持有自己的焦点、输入目标、InsetsState、显示尺寸与密度、配置覆盖，窗口迁移过去之后这些都要重新计算；应用的 Activity 还会因为尺寸与密度变化触发配置变更，绝大多数情况下表现为 relaunch，而不是同一个窗口平滑移动。系统窗口与部分特殊类型可以跨屏 reparent，但它们同样要重新建立输入通道与 Insets 关联。把跨屏当成「改个坐标」是很多错位的起点：坐标换了，裁剪、密度与输入区域还留在旧账本上。窗口的 display 归属在 addWindow 之后基本固定，应用无法通过改 LayoutParams 把窗口挪到另一块屏；能跨屏的是任务与部分系统窗口。这也解释了为什么「把窗口拖到副屏」的实现通常是一次新的启动或任务迁移，而不是同一个窗口平移过去。迁移前还要确认目标容器是否接受该类型的窗口，系统窗口与任务窗口的规则不同，混用会被直接拒绝。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "动画期间换父要用 leash 兜住",
        text: "过渡动画需要窗口在视觉上从 A 位置移动到 B 位置，但父级切换会立刻改变裁剪与坐标系。做法是先把窗口包进一个位于共同祖先下的 leash，动画只改 leash，等动画结束再把窗口真正 reparent 到目标父级并销毁 leash。少了这层，动画中途就会被新父级裁掉一半。",
      },
      {
        type: "p",
        text: "失败路径决定系统是否稳定。目标 display 在迁移途中被移除、token 因 Activity 结束而失效、窗口类型不允许跨屏，这些情况都会让迁移中止。可靠的做法是迁移前先校验目标 DisplayContent 与 token 的有效性，失败时按原路回滚父级与图层，并丢弃已经创建的空容器。没有回滚的实现会留下孤儿窗口：dumpsys 里窗口还在，但顺着 DisplayArea 树找不到它的父级，输入与绘制都不再更新，只能等进程死亡才清理。回滚本身也要占用一次完整的 relayout，因此迁移失败时用户可能看到窗口短暂抖动；把目标 display 与 token 的校验前置到迁移开始之前，比事后回滚更划算。",
      },
      {
        type: "h",
        text: "取证：从窗口对齐到图层",
      },
      {
        type: "list",
        items: [
          "黑块：先比 WMS 父级与 SurfaceFlinger 父级是否指向同一容器",
          "看得到点不到：检查触摸区域是否还按旧 frame 计算",
          "PiP 退出错位：确认退出动画结束后是否真的 reparent 回原父",
          "分屏后内容被裁：检查新父的 crop 与窗口 frame 是否匹配",
          "副屏拔出后窗口残留：看 DisplayContent 是否已销毁、窗口是否级联移除",
          "动画中途闪一下：leash 的父级可能不是共同祖先",
          "窗口在两个 display 都出现：同一 surface 被重复挂载或镜像未清理",
          "relayout 后层级倒退：确认 assignLayer 在 reparent 之后执行",
          "跨屏后密度不对：确认目标 DisplayContent 的配置已应用",
          "迁移失败留下空容器：检查回滚路径是否清理临时父级",
        ],
      },
    ],
    interview: [
      {
        q: "为什么窗口迁移必须同时改两棵树？",
        level: "高频",
        a: "WMS 的 DisplayArea 树决定父级、裁剪、z 序与配置，合成器的 SurfaceControl 树执行实际合成。只改 WMS 树，下一帧仍按旧父裁剪；只改图层树，触摸区域与可见性判断还停在旧账本。两棵树的同步靠事务提交，因此迁移是有顺序的多步操作，而不是一次赋值。",
      },
      {
        q: "跨 display 迁移为什么常常表现为应用重启？",
        level: "高频",
        a: "跨屏换的是 DisplayContent，密度、尺寸、Insets 与配置都会变，Activity 需要按新配置重建资源与布局；系统通常选择 relaunch 而不是让同一个窗口平滑移动。系统窗口可以跨屏 reparent，但也要重建输入通道与 Insets 关联。把跨屏当改坐标，就会出现内容错位与点击偏移。",
      },
      {
        q: "动画期间 reparent 会出什么问题，怎么避免？",
        level: "进阶",
        a: "父级切换会立刻改变裁剪与坐标系，动画中途换父就会被新父裁掉一半或跳位。做法是先把窗口 reparent 到一个位于共同祖先下的 leash，动画只改 leash，结束后再真正换父并销毁 leash。leash 的父级选择是关键：选错祖先，动画期间仍会被裁。",
      },
      {
        q: "迁移失败后应该做哪些清理？",
        level: "进阶",
        a: "回滚父级与图层，销毁为迁移创建的临时容器与 leash，恢复原 DisplayArea 的层级与焦点，并确保没有留下未提交的事务。若目标 display 已销毁，还要把窗口标记为不可见并等待进程侧清理。缺少回滚会留下孤儿窗口，表现为窗口存在但输入与绘制不再更新。",
      },
      {
        q: "PiP 的窗口生命周期与普通窗口有什么不同？",
        level: "系统",
        a: "PiP 由 WM Shell 的任务组织器驱动，窗口会挂到固定任务容器并持续存在，Activity 进入画中画模式而不是销毁；退出时通过过渡动画回到原任务与 display。它的焦点、输入与动画都走独立路径，因此 PiP 中的返回键、媒体控制与尺寸变化需要单独验证。",
      },
      {
        q: "怎么判断黑块是 WMS 层级问题还是应用绘制问题？",
        level: "系统",
        a: "先看 dumpsys SurfaceFlinger 的图层树与 dumpsys window 的 DisplayArea 父级是否一致，再看该图层的 buffer 是否仍在提交。父级一致且 buffer 正常，才轮到应用绘制；父级不一致或图层被裁到零面积，就是迁移问题。perfetto 里还能看到 reparent 与 transaction 的时序。",
      },
    ],
    quiz: [
      {
        q: "窗口迁移时只改了 WMS 的 DisplayArea 父级，最直接的后果是？",
        options: [
          "应用立刻崩溃",
          "合成器仍按旧父级裁剪，出现裁剪或错层",
          "输入法自动重启",
          "窗口的 token 立即失效",
        ],
        answer: 1,
        explanation:
          "合成器只认 SurfaceControl 树的父级与 crop，事务没提交就仍按旧父级合成，表现为裁剪、错层或黑块。",
      },
      {
        q: "跨 display 迁移时，下列哪项不需要重建？",
        options: [
          "焦点与输入目标",
          "InsetsState",
          "窗口的 SurfaceControl 对象本身",
          "密度与配置",
        ],
        answer: 2,
        explanation:
          "SurfaceControl 可以 reparent 到新 display 的父级，不需要重建；焦点、Insets 与配置都属于 display 账本，必须重建。",
      },
      {
        q: "过渡动画期间为了让窗口不被新父裁剪，正确做法是？",
        options: [
          "提前把窗口 reparent 到目标父级",
          "把窗口包进共同祖先下的 leash，动画只改 leash",
          "关闭所有裁剪",
          "把窗口 alpha 设为 0 直到动画结束",
        ],
        answer: 1,
        explanation:
          "leash 位于共同祖先下，动画期间不受目标父级裁剪影响，结束后再把窗口真正换父并销毁 leash。",
      },
    ],
  },
  {
    id: "wms-display-cutout",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 12,
    title: "挖孔与安全区：DisplayCutout 如何变成 insets",
    subtitle: "刘海不是样式问题，而是显示区域被切掉一块之后的坐标问题。",
    minutes: 44,
    difficulty: 3,
    tags: ["DisplayCutout", "WindowInsets", "layoutInDisplayCutoutMode", "安全区", "letterbox"],
    keyPoints: [
      "DisplayCutout 来自显示设备的描述，经 DisplayManager 进入 WMS，再成为 InsetsState 的一部分；它的单位是物理像素，且随旋转与姿态变化。",
      "窗口默认不进挖孔：DEFAULT 模式在竖屏把内容限制在安全区内并可能产生 letterbox，横屏才允许延伸；NEVER 永不进入，ALWAYS 总是进入，SHORT_EDGES 只在短边进入。",
      "displayCutout insets 与 systemBars insets 来源不同：前者描述被切掉的区域，后者描述系统栏占位，可用区域需要两者一起算，不能只取其一。",
      "姿态、旋转、分辨率变化都会改变 cutout 几何，WMS 重建 InsetsState 并 relayout；缓存一次 insets 的页面在旋转后必然错位。",
      "线上问题集中在三处：自绘 View 不消费 insets、把像素当 dp 用、把返回按钮或金额放在 cutout 区域。",
    ],
    sections: [
      {
        type: "p",
        text: "状态栏图标被挖孔吃掉一半，全屏视频上下多出黑边，横屏游戏的返回按钮正好压在摄像头下面。这些现象常被当成设计问题或适配遗漏，实际是一条从硬件描述到窗口布局的链路：显示设备报告自己被切掉了哪块区域，WMS 把它变成 InsetsState 的一部分，再按窗口声明的 cutout 模式决定窗口能不能进入这块区域。链路中任何一环被忽略，内容就会偏移或被裁。挖孔屏的适配不是「多加一点 padding」，而是理解坐标系统在哪里被修改。链路本身并不复杂，复杂的是它会被多窗口、折叠与旋转反复触发，每一次都要求应用重新读取而不是沿用上一次的结果。系统栏可见性切换、输入法弹出、手势导航模式变化都会让同一块屏幕的可用区域在几帧内连续改变，避让逻辑如果在动画中间反复测量，就会出现内容来回跳。",
      },
      {
        type: "h",
        text: "从硬件描述到 InsetsState",
      },
      {
        type: "p",
        text: "DisplayCutout 描述三样东西：四个方向的安全区宽度、若干 boundingRects（真正的挖孔或刘海轮廓）、以及 waterfallInsets（曲面屏边缘的弯折区）。这些信息来自显示设备的能力描述，随 DisplayDeviceInfo 进入 DisplayManager，再由 WMS 放进 DisplayContent 的 InsetsState。窗口在计算 frame 时会读自己的 layoutInDisplayCutoutMode：DEFAULT 在竖屏把窗口限制在安全区内，横屏允许延伸；NEVER 一律限制；ALWAYS 一律延伸；SHORT_EDGES 只在短边方向延伸。受限时如果窗口还想占满屏幕，就会出现 letterbox 黑边。",
      },
      {
        type: "code",
        title: "查看 cutout 几何与用模拟器复现",
        language: "shell",
        code: "adb shell dumpsys display | grep -i -E \"cutout|DisplayDeviceInfo\"\nadb shell dumpsys window displays | grep -E \"mDisplayFrames|mBaseDisplay|cutout\"\nadb shell cmd overlay enable com.android.internal.display.cutout.emulation.tall\nadb shell wm size",
      },
      {
        type: "p",
        text: "计算顺序值得记清楚：先有显示区域的原始 bounds，再叠加 cutout 安全区，然后按窗口模式与 gravity 得到候选 frame，最后把剩余区域作为 insets 分发给窗口。系统栏的 insets 与 cutout 的 insets 是两条独立来源，前者由状态栏、导航栏的可见性决定，后者由硬件几何决定。一个常见错误是只消费 systemBars，于是窗口既避开了状态栏，又把内容画到了挖孔里；另一个错误是只消费 displayCutout，结果内容被导航栏盖住。正确做法是按 insets 类型分别处理，需要「视觉安全区」时取两者的并集。多窗口与分屏还会再叠加一层：窗口的可用区域先被分屏容器裁一次，再扣掉 cutout 与系统栏，任何一步用错坐标都会让内容整体偏移。还有一处常被写错：insets 不是一次性减掉的 padding。当窗口自己绘制状态栏背景时，需要消费 systemBars 的 insets 但继续把 cutout 往下传，否则子 View 会重复留白，或者在状态栏区域出现一条被裁掉的空隙。这类问题在多层嵌套的布局里会累积：每一层都减一次，最终内容就被推得远离边缘。",
      },
      {
        type: "table",
        headers: ["cutout 模式", "竖屏行为", "横屏行为", "适用与风险"],
        rows: [
          ["DEFAULT", "限制在安全区内，可能 letterbox", "允许延伸进挖孔", "普通页面默认，注意黑边"],
          ["NEVER", "限制在安全区内", "同样限制", "视频与阅读，代价是黑边"],
          ["ALWAYS", "延伸进挖孔", "延伸进挖孔", "沉浸式体验，关键内容须避让"],
          ["SHORT_EDGES", "短边才延伸", "按短边判定", "全屏游戏常用，需按方向验证"],
          ["浮窗与对话框", "跟随宿主窗口", "跟随宿主窗口", "不单独改变 cutout 判定"],
        ],
      },
      {
        type: "h",
        text: "消费 insets 的正确姿势",
      },
      {
        type: "p",
        text: "现代做法是把窗口交给内容自己排版：setDecorFitsSystemWindows(false)，然后用 WindowInsetsCompat 的监听器分别取 systemBars、displayCutout、ime 的 insets，转成 padding 或布局约束。关键是不要只读一次：insets 会在旋转、折叠、分屏、输入法弹出时变化，监听器必须每次都重新计算。使用 View 的自绘区域时，要把 insets 传进绘制层，而不是给外层加一个固定 padding 了事；SurfaceView 与 TextureView 没有 View 的 padding 语义，必须自己按 insets 缩小绘制视口。更稳妥的做法是把安全区计算收敛成一次布局的中间结果，只在 insets 回调里重算，而不是每次绘制都重新推导。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用固定 dp 猜刘海高度",
        text: "刘海高度、是否居中、是否有瀑布区，在不同设备、不同姿态、分屏与折叠状态下都不同。用写死的 44dp 或 80px 去避让，只会在某一台机器上看起来正确；一旦旋转或进入分屏，内容仍然会被裁。唯一稳定的来源是运行期下发的 insets。",
      },
      {
        type: "p",
        text: "沉浸式场景要额外小心。视频播放器希望全屏，但控制条与字幕不能进挖孔；游戏希望铺满，但虚拟摇杆与返回按钮不能压在摄像头上。可操作的做法是把「背景层」与「交互层」分开：背景层允许延伸进 cutout 并用纯色或模糊填充，交互层按 insets 内缩。背景与交互的分界一旦写错，用户会看到按钮能点却看不见，或者看得见却点不到。横屏时挖孔通常在侧边，DEFAULT 模式允许延伸，这会让原本在竖屏下正常的布局在横屏压到孔上，因此两个方向都要单独验证，而不是只测竖屏。此外，透明状态栏与沉浸式手势会让系统栏的 insets 瞬时变化，若避让逻辑依赖动画结束回调，就会出现内容先铺满再回缩的抖动。",
      },
      {
        type: "h",
        text: "验证与回归",
      },
      {
        type: "list",
        items: [
          "用 emulation overlay 造出高刘海与双挖孔，覆盖极端几何",
          "竖屏与横屏分别截图，检查状态栏、按钮、字幕是否被裁",
          "旋转后不重启页面，确认 insets 监听器重新计算",
          "折叠与分屏状态下检查 cutout 是否变成铰链或新边界",
          "悬浮窗与对话框跟随宿主，确认父窗口模式没有互相污染",
          "SurfaceView 与相机预览单独验证绘制视口是否内缩",
          "把 px 与 dp 混用的地方逐处核对，特别是自绘坐标",
          "全屏手势导航下确认底部 insets 与 cutout 不重复叠加",
          "深色模式与透明状态栏下检查内容是否透出到挖孔区",
          "对比 letterbox 出现条件，确认黑边是模式导致而非布局写错",
        ],
      },
    ],
    interview: [
      {
        q: "DisplayCutout 的信息从哪来，单位是什么？",
        level: "高频",
        a: "来自显示设备的能力描述，经 DisplayDeviceInfo 进入 DisplayManager，再由 WMS 写入 InsetsState。它包含四个方向的安全区、挖孔轮廓与瀑布区，单位是物理像素。因为它描述的是硬件几何，所以会随旋转、折叠姿态与显示模式变化，不能当成常量缓存。",
      },
      {
        q: "DEFAULT 模式为什么在竖屏有黑边、横屏却没有？",
        level: "高频",
        a: "DEFAULT 的语义是竖屏把窗口限制在 cutout 安全区内，避免内容被顶部刘海遮挡；横屏时挖孔通常位于侧边，系统允许窗口延伸过去。窗口受限时如果仍要占满屏幕，就会用 letterbox 填满差额，于是出现黑边。要消除黑边就得改模式并自行避让。",
      },
      {
        q: "systemBars 与 displayCutout 的 insets 有什么区别？",
        level: "进阶",
        a: "systemBars 描述状态栏与导航栏的占位，随栏的可见性变化；displayCutout 描述被硬件切掉的区域，随设备几何与姿态变化。两者独立，可用区域要一起算。只消费其中一个，要么内容进挖孔，要么被系统栏遮住。",
      },
      {
        q: "为什么旋转后页面内容会错位？",
        level: "进阶",
        a: "常见原因是只在首次布局时读了一次 insets 并缓存成 padding，旋转后 cutout 与系统栏的几何都变了，缓存没有失效。另一个原因是把 insets 存在 View 的固定字段里，配置变更后 View 复用但值没更新。用监听器每次重新计算，或在配置变化时主动清缓存。",
      },
      {
        q: "沉浸式全屏应该怎么处理挖孔？",
        level: "系统",
        a: "把背景层与交互层分开：背景允许延伸进 cutout，用纯色或模糊填充；交互层按 insets 内缩，保证按钮、字幕与手势区不被遮挡。模式选择要与方向一起考虑，横屏延伸意味着侧边控件需要额外避让。不要为了消除黑边直接把模式改成 ALWAYS 而不做内缩。",
      },
      {
        q: "怎么系统性地回归挖孔适配？",
        level: "系统",
        a: "用 emulation overlay 覆盖高刘海、双挖孔与瀑布屏，按竖屏、横屏、分屏、折叠四种状态分别验证；每种状态检查四类区域：状态栏、交互按钮、字幕与手势区。再用截图对比确认没有裁切，用 insets 日志确认数值随姿态更新。只测一台真机无法覆盖几何差异。",
      },
    ],
    quiz: [
      {
        q: "DisplayCutout 的安全区单位是？",
        options: [
          "dp",
          "物理像素",
          "sp",
          "百分比",
        ],
        answer: 1,
        explanation:
          "cutout 描述硬件几何，用物理像素表达；应用侧换算成 dp 或直接按像素处理 insets，不能假定固定 dp 值。",
      },
      {
        q: "竖屏页面出现左右黑边、内容被压缩，最可能的原因是？",
        options: [
          "窗口模式为 DEFAULT 或 NEVER，被限制在 cutout 安全区内",
          "窗口没有申请悬浮窗权限",
          "状态栏颜色设置为透明",
          "应用没有设置 windowSoftInputMode",
        ],
        answer: 0,
        explanation:
          "受限模式下窗口无法占满含挖孔的区域，系统用 letterbox 补齐差额，表现为黑边。",
      },
      {
        q: "只消费 systemBars insets 而忽略 displayCutout，最可能的后果是？",
        options: [
          "状态栏重复绘制",
          "内容延伸进挖孔区域被遮挡",
          "输入法无法弹出",
          "屏幕密度计算错误",
        ],
        answer: 1,
        explanation:
          "两者来源不同，systemBars 只覆盖系统栏占位；挖孔区域仍需 displayCutout insets 才能避开。",
      },
    ],
  },
  {
    id: "wms-foldable",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 13,
    title: "折叠屏：铰链、姿态与一次配置变更的代价",
    subtitle: "折叠改的不是分辨率，是运行期被重新定义的显示区域。",
    minutes: 50,
    difficulty: 3,
    tags: ["折叠屏", "FoldingFeature", "posture", "配置变更", "连续性", "letterbox"],
    keyPoints: [
      "折叠设备用 cutout、显示轮廓与 hinge 信息描述形态，姿态由 HAL 与 Framework 共同上报，应用侧通过 Jetpack WindowManager 的 FoldingFeature 读取 bounds、方向与遮挡类型。",
      "展开与折叠是 display 尺寸与密度的变化，必然触发配置变更；未声明可调整大小或未处理配置的应用会被重建，或进入兼容模式。",
      "应用连续性由任务与 Activity 的迁移策略保证：同一任务、窗口可调整大小、目标 display 允许，三条缺一就会出现折叠后回到桌面。",
      "铰链区域可能不可用，跨铰链分栏要按 FoldingFeature 的 bounds 与 isSeparating 切分，而不是把屏幕宽度除以二。",
      "兼容模式在折叠设备上代价更高：黑边、触摸坐标偏移、截图比例异常，测试必须覆盖展开、折叠、半折与旋转四种状态。",
    ],
    sections: [
      {
        type: "p",
        text: "手机展开成平板后，列表被拉伸成两列但文字大小没变；半折立在桌上时，视频控件正好落在铰链上；折叠一次再展开，购物车清空、页面回到首页。这些不是三个独立 bug，而是同一件事的三个侧面：显示区域在运行期被重新定义。折叠设备不只是「屏幕变大」，它会在同一个物理设备上切换 display 尺寸、密度、可用区域与姿态，系统据此触发配置变更、任务迁移与窗口重排。应用如果仍按「一块固定屏幕」假设写代码，就会在展开、半折、旋转的每一步各丢一点状态。更麻烦的是，折叠本身是一个连续过程，中间态既不是手机也不是平板，只按两个端点做适配仍会在过渡期间露出破绽。",
      },
      {
        type: "h",
        text: "形态：从 HAL 到应用",
      },
      {
        type: "p",
        text: "折叠形态的信息有两个来源。显示侧提供当前 display 的尺寸、密度、cutout 与显示轮廓，描述「这块屏幕长什么样」；设备侧提供铰链角度与姿态，描述「现在怎么折」。Framework 把它们合成可查询的能力，应用侧主要通过 Jetpack WindowManager 的 WindowInfoTracker 读取 WindowLayoutInfo，再从 DisplayFeature 里拿到 FoldingFeature：bounds 给出铰链或折痕的位置，orientation 说明是横向还是纵向，occlusionType 说明这块区域是否真的不可见，isSeparating 说明布局是否应该被分成两半。只读屏幕宽度是不够的，因为宽度无法表达「中间有一条不可用的折痕」。",
      },
      {
        type: "code",
        title: "查询设备状态与折叠相关窗口信息",
        language: "shell",
        code: "adb shell cmd device_state print-states\nadb shell dumpsys display | grep -i -E \"fold|hinge|DisplayShape|DeviceState\"\nadb shell dumpsys window displays | grep -E \"mDisplayId|mBaseDisplay|smallestScreenWidthDp\"\nadb shell wm size",
      },
      {
        type: "p",
        text: "配置变更的路径只有两条：让系统重建 Activity，或自己处理 onConfigurationChanged。重建最省事，但要求 View 状态、滚动位置与临时输入都有妥善保存；自己处理则要保证所有依赖尺寸的资源与布局都重新计算，包括图片尺寸、列数、间距与字体缩放。资源限定符（w600dp、h720dp、land）会随配置切换，未被引用的布局分支不会自动更新。Compose 侧同样要按 WindowSizeClass 重新计算，而不是在首次组合时把宽度存进 remember 里。资源限定符的切换发生在配置生效之后，在 onConfigurationChanged 里同步读资源拿到的已经是新配置；走重建路径时，旧实例的 onSaveInstanceState 必须先于新实例创建完成，保存时机错了同样会丢数据。重建期间旧窗口销毁、新窗口重新测量，系统可能插入一帧空白；相机与视频还要在销毁前释放 surface，否则新实例会拿到被占用或已经失效的缓冲。",
      },
      {
        type: "table",
        headers: ["设备状态", "显示区域", "配置变化", "主要风险"],
        rows: [
          ["完全展开", "大屏，可能含折痕", "宽高与密度变化", "布局拉伸、字号不变"],
          ["半折立起", "分成两块可用区", "尺寸与姿态变化", "控件压在铰链上"],
          ["完全折叠", "小屏", "尺寸回退", "状态丢失、页面重置"],
          ["展开并旋转", "大屏横置", "尺寸与方向同时变", "缓存尺寸、错位"],
          ["分屏加折叠", "半屏再折叠", "多重约束叠加", "letterbox 与触摸偏移"],
        ],
      },
      {
        type: "h",
        text: "连续性与兼容模式",
      },
      {
        type: "p",
        text: "应用连续性指的是折叠前后用户仍停在同一任务、同一页面。它依赖三件事：窗口可调整大小、Activity 属于同一任务、目标 display 允许承载该任务。缺一条，系统就只能重启应用或把它送回主屏。resizeableActivity 为 false 会让应用进入兼容模式，系统用 letterbox 把固定比例的窗口放进新屏幕，表现为黑边与比例异常；锁定方向在折叠设备上同样会换来 letterbox，因为设备方向与窗口方向不再一致。这些都属于「能跑但体验断裂」，很难在单机竖屏测试里发现。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "锁定方向在折叠设备上等于选择 letterbox",
        text: "screenOrientation 锁定竖屏后，展开成横置大屏时窗口无法跟随，系统只能用兼容模式把它放进黑边里。触摸坐标、截图比例与录屏都会受影响。如果业务确实需要固定方向，应显式验证展开态下的黑边与点击偏移，而不是假设它会自动铺满。",
      },
      {
        type: "p",
        text: "半折姿态适合做「上下分栏」：上半屏放内容，下半屏放操作区，两者按 FoldingFeature 的 bounds 分割，而不是按 50% 硬切，因为铰链宽度与位置因设备而异。分栏之后还要考虑遮挡：occlusionType 为 FULL 时折痕区域完全不可见，任何跨过它的绘制都会丢失；为 NONE 时内容可见但触摸仍可能被折痕干扰。视频、相机与游戏还要单独处理「控件不落在折痕上」，以及折叠过程中 surface 尺寸变化导致的短暂黑帧。分栏的判定同样要跟随配置变更重新计算，不能只在首次组合时读一次 FoldingFeature。分栏之后输入法会占据下半屏的一部分，原本放操作区的位置可能被顶起，因此半折布局要把输入法 insets 当作第三块区域来分配，而不是只按铰链切两半。铰链本身还可能带圆角或遮挡，控件与折痕之间要留出比视觉间距更宽的可点击余量。",
      },
      {
        type: "h",
        text: "工程落地顺序",
      },
      {
        type: "list",
        items: [
          "先把窗口设为可调整大小，去掉固定方向与固定宽高假设",
          "用 WindowSizeClass 或资源限定符驱动布局，而不是读一次屏幕宽度",
          "保存滚动位置、输入内容与临时状态，覆盖重建路径",
          "按 FoldingFeature 的 bounds 分栏，并区分遮挡类型",
          "在展开、折叠、半折、旋转四个状态各跑一遍核心流程",
          "检查相机、视频与游戏在折痕处的控件位置",
          "验证兼容模式下的黑边、触摸偏移与截图比例",
          "用模拟器命令切换设备状态，做可重复的回归",
          "监控配置变更后的内存与重建耗时，避免折叠即卡顿",
          "复核多窗口与分屏叠加时的最小宽度与布局断点",
        ],
      },
    ],
    interview: [
      {
        q: "折叠屏适配的第一步是什么？",
        level: "高频",
        a: "先把窗口变成可调整大小：确认 resizeableActivity、去掉写死的宽高与固定方向假设，再用资源限定符或 WindowSizeClass 驱动布局。第一步不是读铰链信息，因为如果窗口本身不能变尺寸，后面所有分栏与重排都无从谈起，只会进入兼容模式。",
      },
      {
        q: "为什么折叠后页面会回到首页或丢失输入？",
        level: "高频",
        a: "折叠触发了配置变更，Activity 被重建，而滚动位置、输入框内容或临时状态没有保存。重建本身不是错误，缺少状态保存才是。用 ViewModel、SavedStateHandle 或 View 的 onSaveInstanceState 保存必要状态，并避免在静态变量里放页面数据。",
      },
      {
        q: "FoldingFeature 的 bounds 与屏幕宽度除以二有什么区别？",
        level: "进阶",
        a: "bounds 给出的是真实的铰链或折痕区域，宽度与位置因设备而异，还可能完全不可见；宽度除以二只是几何中分，可能把控件放在折痕上或把内容放进不可见区。分栏应以 bounds 与 isSeparating 为准，并检查 occlusionType 决定是否需要留出间隔。",
      },
      {
        q: "半折姿态的典型布局怎么做？",
        level: "进阶",
        a: "按 FoldingFeature 把可用区域分成上下两块：上半放内容展示，下半放操作与输入，中间按铰链 bounds 留空。要监听姿态变化，在 flat 与 half-opened 之间切换布局，而不是只在首次组合时判断。还要处理折叠过程中尺寸连续变化的中间态。",
      },
      {
        q: "应用连续性依赖哪些条件？",
        level: "系统",
        a: "窗口可调整大小、Activity 属于同一任务、目标 display 允许承载该任务。系统据此决定是迁移任务还是重启；任一条件不满足，就会重建甚至回到主屏。锁定方向或关闭 resizeable 会把应用推向兼容模式，视觉上能显示，但连续性与交互都会退化。分屏与折叠叠加时任务会同时受两种约束，系统优先保证窗口可调整大小，再考虑 display 归属，适配顺序也应按这个优先级安排。",
      },
      {
        q: "怎么系统性地测试折叠适配？",
        level: "系统",
        a: "用 device_state 命令或模拟器切换展开、折叠、半折与旋转四种状态，每种状态跑一遍核心流程并截图；再叠加分屏与深色模式。检查四类区域：内容、操作控件、输入法、折痕附近。最后验证兼容模式下的黑边、触摸偏移与截图比例，避免只在一种姿态下验收。",
      },
    ],
    quiz: [
      {
        q: "折叠设备上读取铰链位置应该用？",
        options: [
          "屏幕宽度除以二",
          "FoldingFeature 的 bounds",
          "DisplayMetrics 的 density",
          "状态栏高度",
        ],
        answer: 1,
        explanation:
          "铰链位置与宽度因设备而异，还可能不可见，只有 FoldingFeature 的 bounds 与遮挡类型能准确描述。",
      },
      {
        q: "展开后页面重置，最可能的原因是？",
        options: [
          "折叠屏不支持 Activity",
          "配置变更触发重建，但状态没有保存",
          "铰链遮挡了页面",
          "窗口没有申请权限",
        ],
        answer: 1,
        explanation:
          "尺寸与密度变化会触发配置变更，重建时未保存的滚动位置与输入会丢失。",
      },
      {
        q: "锁定竖屏在折叠设备上的直接代价是？",
        options: [
          "无法接收触摸",
          "进入兼容模式，出现黑边与点击偏移",
          "无法使用输入法",
          "应用会崩溃",
        ],
        answer: 1,
        explanation:
          "窗口方向与设备方向不一致时，系统用 letterbox 承载固定比例窗口，带来黑边与坐标问题。",
      },
    ],
  },
  {
    id: "wms-multi-display",
    domainId: "framework",
    module: "WMS 与显示",
    moduleOrder: 14,
    title: "多显示器与虚拟显示：每块屏一本独立的账",
    subtitle: "副屏不是主屏的复制品，它有自己的焦点、层级、Insets 与输入通道。",
    minutes: 48,
    difficulty: 3,
    tags: ["DisplayContent", "虚拟显示", "Presentation", "launchDisplayId", "输入路由", "镜像"],
    keyPoints: [
      "DisplayContent 是 WMS 的 per-display 账本：DisplayArea 根、窗口列表、焦点、InsetsState 与配置都挂在它下面，display 移除会级联销毁其窗口。",
      "虚拟显示由 DisplayManager 创建，窗口类型与 uid 受限；越权往别人的 display 加窗口会返回 invalid display，而不是静默失败。",
      "输入按 displayId 路由：每块屏有独立的焦点与触摸命中；镜像只是合成阶段复制图层，输入仍归内容来源那块屏。",
      "把 Activity 启动到副屏要 ActivityOptions.setLaunchDisplayId，并受权限与 display 可见性约束；普通应用通常走 Presentation 或厂商提供的专用接口。",
      "多屏的 relayout、动画与配置变更各自独立，跨屏移动窗口会触发 reparent 与配置变更，不能假设 frame 与密度保持不变。",
    ],
    sections: [
      {
        type: "p",
        text: "车机上中控与副驾两块屏，导航地图能画在副屏却点不动；投屏时虚拟显示创建成功，Presentation 却是白的；外接显示器拔掉后应用直接崩溃。多显示的难点不在「多画一块屏」，而在每块屏都是一本独立的账：焦点、输入、层级、Insets、配置与生命周期各自维护，又要与主屏共享同一个进程与同一套 Surface。把副屏当主屏的延伸，就会在这三件事上连续踩坑。更隐蔽的是，很多接口在失败时不抛异常而是静默退化，画面看起来「有东西」，实际内容早已落到默认屏或一块已经失效的 surface 上。",
      },
      {
        type: "h",
        text: "DisplayContent：每块屏一本账",
      },
      {
        type: "p",
        text: "DisplayManagerService 发现显示设备后，把 DisplayInfo 与 DisplayDeviceInfo 交给 WMS，WMS 为它创建 DisplayContent：里面有一棵以 RootDisplayArea 为根的树、窗口列表、当前焦点、InsetsState、显示尺寸与密度、配置覆盖。所有窗口都挂在某块屏的 DisplayContent 下，窗口的 frame 与 insets 计算都以它为准。display 被移除时，DisplayContent 整体销毁，名下窗口级联移除，应用会收到配置变化或 display 移除的回调。多屏下 WMS 的主循环仍然只有一个，但每个 DisplayContent 独立做布局、动画与焦点计算。显示热插拔还会让 displayId 被复用，应用把 displayId 或 Display 对象缓存下来继续使用，很容易把内容画到一块已经属于别人的屏上，或者拿到一个已经失效的 DisplayInfo。",
      },
      {
        type: "code",
        title: "枚举显示、判断副屏并启动内容",
        language: "java",
        code: "DisplayManager dm = (DisplayManager) context.getSystemService(Context.DISPLAY_SERVICE);\nfor (Display display : dm.getDisplays()) {\n    Log.i(TAG, \"display=\" + display.getDisplayId() + \" name=\" + display.getName());\n}\nDisplay secondary = dm.getDisplays()[1];\nPresentation presentation = new Presentation(context, secondary);\npresentation.setContentView(R.layout.presentation_content);\npresentation.show();\nActivityOptions options = ActivityOptions.makeBasic();\noptions.setLaunchDisplayId(secondary.getDisplayId());\ncontext.startActivity(intent, options.toBundle());",
      },
      {
        type: "p",
        text: "虚拟显示走的是另一条路径：应用或系统通过 DisplayManager 创建 VirtualDisplay，指定尺寸、密度、surface 与 flags。AUTO_MIRROR 让内容镜像默认显示，PRESENTATION 表示这块显示适合放演示内容，PUBLIC 表示可被其他应用看到，OWN_CONTENT_ONLY 表示只显示自己添加的内容。窗口能不能加到这块 display 上，取决于 display 的归属与窗口类型：私有虚拟显示只接受创建者用 TYPE_PRIVATE 添加窗口，往系统 display 或他人的虚拟显示加窗口会被拒绝，应用侧看到的是 invalid display 或权限异常。虚拟显示的分辨率与密度可以独立于物理屏设置，这正是它能做投屏缩放与画质降级的原因，但也意味着应用不能假设它和主屏共享同一套尺寸。虚拟显示还有一层容易忽略的约束：它的生命周期由创建者持有，创建者进程死亡或主动释放后，display 会被移除，挂在上面的窗口随之销毁。把虚拟显示当成常驻设备、不在 onStop 或销毁时释放，就会在后台留下无法回收的显示与 surface。",
      },
      {
        type: "table",
        headers: ["显示类型", "创建者", "窗口限制", "输入归属"],
        rows: [
          ["内置主屏", "系统", "常规窗口规则", "本屏焦点与触摸"],
          ["外接与投屏", "系统或厂商", "普通应用多需专用接口", "本屏，可被镜像"],
          ["私有虚拟显示", "创建它的应用", "仅创建者的私有窗口", "创建者按需注入"],
          ["镜像虚拟显示", "系统或投屏应用", "只读复制，不能直接加窗口", "来源屏，非镜像屏"],
          ["车机多区显示", "系统", "按区域与 occupant 划分", "按区域独立路由"],
        ],
      },
      {
        type: "h",
        text: "输入与焦点：按 display 分流",
      },
      {
        type: "p",
        text: "InputDispatcher 为每块 display 维护独立的焦点与触摸目标，事件本身携带 displayId，注入与分发都按它路由。这意味着副屏上的窗口要能收输入，必须在副屏的 DisplayContent 里成为焦点或命中目标，而不是在主屏抢焦点。镜像模式最容易误解：镜像复制的是合成输出，副屏上看到的是主屏图层的副本，没有独立的 WindowState；因此在镜像屏上点击，事件仍按主屏的坐标与目标处理，副屏不会凭空多出一套可点击的窗口。多屏输入还要区分来源设备与 display 的绑定关系：外接触摸屏可能绑定到副屏，事件不会跟着窗口走，因此同一套布局在两块屏上的点击坐标未必可互换。键盘与遥控器还涉及焦点跟随：按键去的是当前获得焦点的 display，若副屏从未建立焦点，外接键盘的输入会一直留在主屏。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "镜像不是复制窗口",
        text: "镜像发生在合成阶段：同一批图层被送到第二块显示设备。窗口树、焦点与输入目标只有一份，仍在内容来源那块屏上。所以「镜像屏上为什么点不动」的答案通常不是输入坏了，而是那块屏本来就没有独立的输入目标。",
      },
      {
        type: "p",
        text: "权限与生命周期是第二个坑。setLaunchDisplayId 只是表达意图，能否落到目标屏还取决于调用方权限、目标 display 是否可见、任务是否允许迁过去；普通应用在手机上通常拿不到往副屏启动 Activity 的能力，车机与桌面模式会通过厂商接口放开。Presentation 依赖 display 的 PRESENTATION flag 与生命周期，宿主 Activity 销毁、display 移除都会让它失效，继续 show 就会抛异常或显示空白。对外接屏拔插，正确做法是注册 DisplayListener，在 removed 回调里取消 Presentation、清理窗口，而不是等下一次绘制时才发现 surface 已经没了。同理，往副屏启动 Activity 失败时通常不会抛错，只是落在默认 display，因此启动后要回读实际所在的 display，再决定是否提示或降级。投屏接收端与应用自己创建的虚拟显示可能同时存在，两者叠加会重复镜像，表现为画面偏亮、帧率减半或出现双层光标，排查时要先确认镜像链路只有一条。",
      },
      {
        type: "h",
        text: "落地检查",
      },
      {
        type: "list",
        items: [
          "先确认目标 display 存在、可见且允许当前 uid 使用",
          "Presentation 与宿主 Activity 生命周期绑定，销毁时同步取消",
          "注册 DisplayListener，处理 added、changed、removed 三种回调",
          "副屏窗口的焦点与输入单独验证，不要只看画面",
          "镜像场景确认点击归属，不要假设副屏有独立窗口",
          "跨屏启动 Activity 时验证权限与任务迁移结果",
          "外接屏拔插时检查 surface 释放与异常兜底",
          "多屏下分别验证密度、Insets 与 cutout，不能共用主屏缓存",
          "投屏与录屏叠加时检查镜像链路是否重复创建",
          "用 dumpsys display 与 dumpsys window displays 对齐现场",
        ],
      },
    ],
    interview: [
      {
        q: "多显示器下 WMS 是怎么组织窗口的？",
        level: "高频",
        a: "每块 display 对应一个 DisplayContent，里面有自己的 DisplayArea 根、窗口列表、焦点、InsetsState 与配置。窗口挂在所属 display 的树里，布局与动画按 DisplayContent 独立计算。display 移除时整个 DisplayContent 销毁并级联移除窗口，所以副屏拔掉后残留窗口通常意味着清理路径没走完。",
      },
      {
        q: "Presentation 显示空白，先查什么？",
        level: "高频",
        a: "先确认目标 display 是否仍然有效、是否带 PRESENTATION flag，再确认宿主 Activity 是否还活着。Presentation 是 Dialog 的子类，依赖宿主窗口与 display 的生命周期；display 被移除或宿主销毁后继续 show 就会空白或抛异常。最后才查布局与数据。",
      },
      {
        q: "镜像屏上为什么点不动？",
        level: "进阶",
        a: "因为镜像只复制合成输出，不复制 WindowState。副屏上没有独立窗口，输入仍按主屏的窗口树与坐标路由。要在副屏上响应输入，必须在那块 display 上创建真正的窗口，而不是依赖镜像。",
      },
      {
        q: "往虚拟显示上加窗口失败，常见原因有哪些？",
        level: "进阶",
        a: "display 不属于当前应用、窗口类型不是私有的、uid 不匹配、display 已被释放，或窗口的 token 与 display 不匹配。私有虚拟显示只接受创建者添加私有窗口；公开显示通常只允许系统组件加窗口，越权会得到 invalid display 或权限错误。",
      },
      {
        q: "setLaunchDisplayId 一定能生效吗？",
        level: "系统",
        a: "不一定。它只是请求，实际是否生效取决于调用方权限、目标 display 是否可见、任务能否迁移以及系统策略。普通应用在手机上通常拿不到这个能力；车机与桌面模式会通过专用接口放开。失败时 Activity 会落到默认 display，而不是抛错，所以必须校验实际所在的 display。",
      },
      {
        q: "多屏场景的测试矩阵应该包含什么？",
        level: "系统",
        a: "至少覆盖主屏与副屏各自启动、跨屏启动、镜像、拔插与旋转；每种组合检查画面、焦点、输入坐标、Insets 与密度。再加投屏与录屏叠加、锁屏与解锁。多屏问题大多出现在生命周期切换的瞬间，因此要在拔插过程中操作，而不是只测稳定态。",
      },
    ],
    quiz: [
      {
        q: "镜像显示的本质是？",
        options: [
          "把窗口树复制到第二块屏",
          "在合成阶段把同一批图层送到第二块显示设备",
          "为副屏重新创建一套 WindowState",
          "把输入事件复制给两块屏",
        ],
        answer: 1,
        explanation:
          "镜像只发生在合成阶段，窗口树、焦点与输入目标仍是原本那一份。",
      },
      {
        q: "每块 display 在 WMS 中对应的账本是？",
        options: [
          "WindowToken",
          "DisplayContent",
          "Task",
          "SurfaceSession",
        ],
        answer: 1,
        explanation:
          "DisplayContent 持有该屏的 DisplayArea 根、窗口、焦点、InsetsState 与配置。",
      },
      {
        q: "外接屏被拔掉后应用崩溃，最应先补的是？",
        options: [
          "提高进程优先级",
          "注册 DisplayListener 并在 removed 时清理 Presentation 与窗口",
          "把窗口类型改成系统窗口",
          "关闭硬件加速",
        ],
        answer: 1,
        explanation:
          "显示移除后其 DisplayContent 与窗口级联销毁，未清理的 Presentation 或 surface 会继续被使用而崩溃。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_WMS_A_CHECKS = {
  "wms-window-focus": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "某窗口能点但按返回无效，对两条判定链最准确的描述是？",
      options: [
        "触摸与按键共用 focused window 判定",
        "触摸看 touchableRegion 命中，按键看 focused window",
        "触摸看 focused window，按键看 touchableRegion",
        "两者都以窗口可见性为唯一依据",
      ],
      answer: 1,
      explanation:
        "触摸走命中测试，按键走焦点窗口；两条链由不同状态计算，命中不代表 canReceiveKeys 成立。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "焦点切换的空窗期内按下返回键，事件会怎样？",
      options: [
        "排队等新焦点建立后补发",
        "被丢弃，避免按下与抬起落到不同进程",
        "转交给输入法窗口",
        "由系统栏兜底处理",
      ],
      answer: 1,
      explanation:
        "焦点置空时 InputDispatcher 丢弃旧焦点的 pending 事件，宁可丢一次按键也不拆分手势。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "输入法窗口能收触摸却不抢焦点，原因是？",
      options: [
        "它被声明为 NOT_FOCUSABLE，但可触摸且被标记为输入法目标",
        "它拥有独立的 DisplayContent",
        "它的 token 类型与普通窗口不同",
        "它通过 Binder 直接读取按键队列",
      ],
      answer: 0,
      explanation:
        "IME 窗口可触摸但不可聚焦，按键仍归应用焦点窗口，编辑通过 InputConnection 完成。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "窗口失焦后，View 树内部由 requestFocus 设置的焦点会？",
      options: [
        "立即被清空",
        "保留，恢复窗口焦点后仍指向原 View",
        "自动转移到第一个可聚焦子 View",
        "转移到输入法窗口",
      ],
      answer: 1,
      explanation:
        "窗口焦点与 View 焦点是两套状态；失焦不清空 View 焦点，这正是「View 有焦点却收不到按键」的来源。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "input ANR 的判据是？",
      options: [
        "窗口连续三帧没有提交 buffer",
        "事件从入队到消费完成超过阈值",
        "应用主线程空闲超过十秒",
        "Binder 线程池被打满",
      ],
      answer: 1,
      explanation:
        "input ANR 是分发超时，而不是绘制或空闲指标；取证要同时看 pending 队列与主线程栈。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "一个 NOT_FOCUSABLE 的悬浮窗上线后，返回键与遥控器方向键都收不到，但点击正常。最合理的修复方向是？",
      options: [
        "把窗口改为可聚焦，并在展示完成后显式把焦点还给宿主",
        "把窗口改成 NOT_TOUCHABLE，只保留视觉",
        "提高进程优先级，避免输入被丢弃",
        "在 onKeyDown 里手动读取按键队列",
      ],
      answer: 0,
      explanation:
        "返回与方向键属于按键链，需要窗口可聚焦；代价是抢焦点，因此要在交互结束后把焦点交还宿主。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "分屏后出现「输入法弹到另一块屏」且返回键偶发落到错误页面。按现有证据，下一步最该做的是？",
      options: [
        "给每个 Activity 加 onBackPressed 兜底",
        "按 display 分别检查 mCurrentFocus 与 mInputMethodTarget 是否一致",
        "把输入法切成悬浮模式",
        "关闭预测性返回手势",
      ],
      answer: 1,
      explanation:
        "每块 display 有独立焦点与 IME 目标，两个账本不一致就会出现输入法错屏与返回错页；应先对齐账本再谈应用逻辑。",
    },
  ],
  "wms-window-animation": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "窗口动画直接作用的对象是？",
      options: [
        "View 树的属性动画",
        "窗口外层的 leash 图层",
        "InputDispatcher 的焦点记录",
        "WindowManager 的 LayoutParams",
      ],
      answer: 1,
      explanation:
        "WMS 用 leash 包住窗口 surface，动画只改 leash 的位置、缩放与透明度，窗口 buffer 不变。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "RemoteAnimation 把动画执行权交给 Launcher 后，WMS 还负责什么？",
      options: [
        "逐帧计算每个图层的变换",
        "准备参与图层与 lease，处理超时并在结束时收尾",
        "代替 Launcher 提交所有事务",
        "只记录日志，不再参与过渡",
      ],
      answer: 1,
      explanation:
        "WMS 编排过渡、准备 leash 与兜底超时，动画帧由远端进程提交；跨进程时序更难保证，所以超时机制必须存在。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "调用 setAlpha 后立即截图，发现透明度没有变化，原因是？",
      options: [
        "setAlpha 只写待提交状态，必须 apply 才生效",
        "setAlpha 只对 View 生效",
        "alpha 必须大于 0.5 才可见",
        "截图不会捕获 SurfaceControl 图层",
      ],
      answer: 0,
      explanation:
        "Transaction 是批量修改，apply 之后才送进合成器；apply 的时机还决定它落在哪一帧。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "关闭动画期间 removeView 已执行但窗口仍可见，正确解释是？",
      options: [
        "ViewRootImpl 没有执行 die，属于泄漏",
        "leash 仍持有 surface，动画结束才释放",
        "WMS 忘记移除窗口记录",
        "应用进程尚未被回收",
      ],
      answer: 1,
      explanation:
        "关闭动画的载体是 leash，它让 surface 在窗口摘除后继续存在到动画结束，是设计行为。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "过渡动画最后一帧窗口突然跳到新位置，最可能的原因是？",
      options: [
        "动画时长超过 300 毫秒",
        "动画期间 relayout 更新了 frame，动画目标过期",
        "leash 的 alpha 没有提交",
        "应用没有设置 windowAnimations",
      ],
      answer: 1,
      explanation:
        "动画按开始时的 frame 插值，期间 frame 被改写就会在结束瞬间跳到新位置。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "冷启动时白屏明显偏长，首帧日志显示应用首帧并不慢，过渡却迟迟不结束。优先怀疑？",
      options: [
        "应用主线程在 draw 阶段阻塞",
        "starting window 退出时机或远端动画参与方超时",
        "GPU 渲染管线错误",
        "窗口 token 失效",
      ],
      answer: 1,
      explanation:
        "首帧不慢说明应用侧不是瓶颈，白屏时长由占位窗口的存续与过渡收尾决定，应查参与方与超时兜底。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "团队把动画 scale 设为 0 后问题消失，于是判定已修复。这个结论的问题是？",
      options: [
        "scale 为 0 会让 WMS 崩溃",
        "瞬时切换只是隐藏了动画期间的时序问题，布局错位仍可能存在",
        "scale 为 0 会关闭输入分发",
        "scale 为 0 会让截图失效",
      ],
      answer: 1,
      explanation:
        "关闭动画改变的是时序而不是根因；验证应在默认动画设置下进行，否则只是把问题藏起来。",
    },
  ],
  "wms-window-reparent": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "WMS 的 DisplayArea 树与 SurfaceFlinger 的图层树，分工是？",
      options: [
        "两者都只负责合成顺序",
        "前者决定父级、裁剪、z 序与配置，后者执行实际合成",
        "前者只记录窗口列表，后者决定焦点",
        "两者由应用进程分别维护",
      ],
      answer: 1,
      explanation:
        "WMS 的树是权威决策，合成器的树是执行结果，迁移必须让两者一致。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一次正确的窗口迁移，顺序应该是？",
      options: [
        "先改 SurfaceControl 父级，再改 WindowState 父级，最后 relayout",
        "先备好新父容器与 leash，再改窗口父级与图层父级，提交事务后 relayout",
        "先 relayout，再改两棵树",
        "两棵树可以任意顺序修改，事务会自动对齐",
      ],
      answer: 1,
      explanation:
        "先准备好目标容器，再同步两棵树并提交事务，最后 relayout 让 frame 与裁剪生效；顺序颠倒会裁剪错位或点击偏移。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "窗口跨 display 迁移时，下列哪项不需要重建？",
      options: [
        "焦点与输入目标",
        "InsetsState",
        "SurfaceControl 对象本身",
        "密度与配置",
      ],
      answer: 2,
      explanation:
        "SurfaceControl 可以 reparent 到新 display 的父级；焦点、Insets 与配置属于 display 账本，必须重建。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "过渡动画期间 reparent 要用 leash，leash 的父级应该选？",
      options: [
        "目标父级，提前适应新裁剪",
        "源父级，保持旧坐标",
        "源与目标共同祖先所在的层级",
        "DisplayContent 根之外的独立图层",
      ],
      answer: 2,
      explanation:
        "leash 位于共同祖先下才不会被源或目标父级裁剪，动画结束后再把窗口真正换父。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "迁移失败后缺少回滚，最典型的现象是？",
      options: [
        "窗口立即被销毁",
        "窗口仍在但父级找不到，输入与绘制不再更新",
        "应用进入无限重启",
        "焦点自动回到桌面",
      ],
      answer: 1,
      explanation:
        "未回滚会留下孤儿窗口：dumpsys 里能看到窗口，但 DisplayArea 树上没有有效父级。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "进入分屏后下半屏出现黑块，dumpsys window 显示窗口已挂到新容器，dumpsys SurfaceFlinger 显示图层父级仍是旧容器。最可能的结论是？",
      options: [
        "应用绘制线程卡死",
        "事务未提交或提交顺序错误，两棵树没有对齐",
        "GPU 驱动异常",
        "分屏容器尺寸计算错误",
      ],
      answer: 1,
      explanation:
        "WMS 树已更新而图层树未更新，说明 reparent 事务没有生效或被后续事务覆盖，属于两棵树不同步。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "副屏在应用运行中被拔出，窗口消失但进程仍持有引用，随后发生崩溃。最合理的修复组合是？",
      options: [
        "监听 display 移除，清理窗口与 Presentation，并处理迁移失败的兜底",
        "把窗口类型改成系统窗口，避免被销毁",
        "提高进程 oom_adj，防止被回收",
        "禁止用户在运行期拔出副屏",
      ],
      answer: 0,
      explanation:
        "display 移除会级联销毁 DisplayContent 与窗口，应用必须感知并释放引用；系统窗口与优先级都改变不了生命周期。",
    },
  ],
  "wms-display-cutout": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "DisplayCutout 的几何信息最终以什么形式到达窗口？",
      options: [
        "作为 View 的 padding 直接注入",
        "作为 InsetsState 的一部分由 WMS 计算并分发",
        "作为资源值编译进 APK",
        "作为 Activity 的启动参数传入",
      ],
      answer: 1,
      explanation:
        "cutout 从显示设备描述进入 DisplayManager，再由 WMS 放进 InsetsState，窗口按 insets 计算可用区域。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "竖屏出现左右黑边、内容被压缩，最可能的原因是？",
      options: [
        "窗口处于 DEFAULT 或 NEVER 模式，被限制在 cutout 安全区内",
        "应用没有申请悬浮窗权限",
        "状态栏被设置为透明",
        "窗口没有设置 windowSoftInputMode",
      ],
      answer: 0,
      explanation:
        "受限模式无法占满含挖孔的区域，系统用 letterbox 补齐差额，表现为黑边。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "只消费 systemBars insets 而忽略 displayCutout，最可能的后果是？",
      options: [
        "状态栏重复绘制",
        "内容延伸进挖孔区域被遮挡",
        "输入法无法弹出",
        "屏幕密度计算错误",
      ],
      answer: 1,
      explanation:
        "两者来源不同：systemBars 只覆盖系统栏占位，挖孔区域仍需 displayCutout insets 才能避开。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "页面旋转后内容偏移，代码在首次布局时把 insets 存进了 padding 字段。根因是？",
      options: [
        "padding 不支持像素单位",
        "缓存没有随几何变化失效，旋转后仍是旧值",
        "View 在旋转时被重建",
        "InsetsState 在旋转后为空",
      ],
      answer: 1,
      explanation:
        "旋转会改变 cutout 与系统栏的几何，insets 监听器必须每次都重新计算，缓存值必须随之失效。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "沉浸式页面要兼顾铺满与可操作，合理的做法是？",
      options: [
        "把模式改成 ALWAYS 后不再做任何避让",
        "背景层允许延伸进 cutout，交互层按 insets 内缩",
        "把整个页面缩小到安全区内",
        "用固定 dp 值给顶部留白",
      ],
      answer: 1,
      explanation:
        "分层处理既保留沉浸感，又保证按钮、字幕与手势区不被遮挡；固定 dp 无法覆盖设备差异。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "全屏视频在挖孔机上出现上下黑边，但横屏时内容能铺满。最准确的判断是？",
      options: [
        "播放器没有适配横屏",
        "竖屏时窗口被 cutout 模式限制在安全区内，产生了 letterbox",
        "视频比例计算错误",
        "SurfaceView 不支持挖孔屏",
      ],
      answer: 1,
      explanation:
        "DEFAULT 模式在竖屏限制进入挖孔区，窗口无法占满就出现黑边；横屏允许延伸，所以看起来正常。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "自绘 SurfaceView 的相机预览在挖孔与折叠状态下都被裁切，而普通 View 页面正常。最可能的原因是？",
      options: [
        "SurfaceView 没有 padding 语义，绘制视口没有按 insets 内缩",
        "相机硬件不支持折叠设备",
        "SurfaceView 无法接收配置变更",
        "挖孔屏禁止使用 SurfaceView",
      ],
      answer: 0,
      explanation:
        "SurfaceView 走独立合成层，不受 View padding 影响；必须把 insets 传进渲染层，按可用区域设置视口。",
    },
  ],
  "wms-foldable": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "要在半折设备上把内容与操作区分开，应该依据？",
      options: [
        "屏幕宽度除以二",
        "FoldingFeature 的 bounds 与遮挡类型",
        "状态栏高度",
        "DisplayMetrics 的 density",
      ],
      answer: 1,
      explanation:
        "铰链宽度与位置因设备而异，还可能不可见；只有 bounds 与 occlusionType 能准确描述可用区域。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "展开后页面回到首页、输入框清空，最可能的原因是？",
      options: [
        "折叠屏不支持 Activity",
        "配置变更触发重建，但状态没有保存",
        "铰链遮挡导致页面重绘",
        "应用缺少折叠权限",
      ],
      answer: 1,
      explanation:
        "尺寸与密度变化触发配置变更，重建时未保存的滚动位置与输入会丢失。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "应用连续性依赖的条件不包括？",
      options: [
        "窗口可调整大小",
        "Activity 属于同一任务",
        "目标 display 允许承载该任务",
        "应用必须锁定竖屏",
      ],
      answer: 3,
      explanation:
        "锁定方向反而会把应用推向兼容模式；连续性与可调整大小、任务归属、display 约束有关。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "半折分栏时，中间间隔应该怎么留？",
      options: [
        "固定 24dp",
        "按 FoldingFeature 的 bounds 留出，并区分是否遮挡",
        "按屏幕高度的百分比",
        "不留间隔，让内容连续",
      ],
      answer: 1,
      explanation:
        "铰链区域可能完全不可见，固定值会在不同设备上错位；应按运行期 bounds 分配两块可用区。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "折叠设备上锁定竖屏的直接代价是？",
      options: [
        "无法接收触摸",
        "进入兼容模式，出现黑边与点击偏移",
        "输入法无法弹出",
        "应用启动崩溃",
      ],
      answer: 1,
      explanation:
        "窗口方向与设备方向不一致时，系统用 letterbox 承载固定比例窗口，带来黑边与坐标问题。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "折叠后列表被拉成两列但字号没变，滚动位置也丢了。修复组合最合理的是？",
      options: [
        "用 WindowSizeClass 驱动布局与字号，并保存滚动位置",
        "把列表固定为单列，禁止改变尺寸",
        "在 onConfigurationChanged 里调用 recreate",
        "把字号写死为 sp 常量",
      ],
      answer: 0,
      explanation:
        "布局与字号都应由窗口尺寸类驱动，重建路径要保存滚动位置；固定单列会放弃大屏优势，recreate 只会加重状态丢失。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "半折立起时视频控件压在铰链上，同时展开后控件位置又正常。最合理的处理是？",
      options: [
        "监听姿态变化，按 FoldingFeature 重排控件并避开不可见区域",
        "把视频比例改成固定值",
        "关闭折叠设备的硬件加速",
        "禁止在半折状态播放视频",
      ],
      answer: 0,
      explanation:
        "姿态变化会改变可用区域；按 bounds 与遮挡类型重排，才能同时覆盖半折与展开两种状态。",
    },
  ],
  "wms-multi-display": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "每块 display 在 WMS 中对应的账本是？",
      options: [
        "WindowToken",
        "DisplayContent",
        "Task",
        "SurfaceSession",
      ],
      answer: 1,
      explanation:
        "DisplayContent 持有该屏的 DisplayArea 根、窗口列表、焦点、InsetsState 与配置。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "应用往不属于自己的虚拟显示上添加窗口，最可能的结果是？",
      options: [
        "窗口被静默忽略，没有日志",
        "返回 invalid display 或权限错误",
        "窗口自动迁移到主屏",
        "系统自动创建新的虚拟显示",
      ],
      answer: 1,
      explanation:
        "私有虚拟显示只接受创建者的私有窗口，越权添加会被拒绝，而不是静默成功。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "镜像显示模式下，副屏上的点击事件归谁？",
      options: [
        "副屏独立的窗口树",
        "内容来源那块屏的窗口与坐标体系",
        "系统栏统一处理",
        "由投屏应用决定",
      ],
      answer: 1,
      explanation:
        "镜像只复制合成输出，没有独立 WindowState；输入仍按来源屏的窗口树与坐标路由。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "setLaunchDisplayId 调用成功但 Activity 仍出现在主屏，常见原因是？",
      options: [
        "Activity 没有设置启动模式",
        "调用方权限或目标 display 可见性不满足，请求被忽略",
        "ActivityOptions 必须在子线程构造",
        "目标 display 的密度不匹配",
      ],
      answer: 1,
      explanation:
        "该方法只是请求，实际生效受权限、display 可见性与任务迁移策略约束；失败时通常静默落到默认屏。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "外接屏被拔掉后应用崩溃，根因通常是？",
      options: [
        "进程优先级过低",
        "DisplayContent 与窗口被级联销毁，应用仍在使用旧 surface 或 Presentation",
        "输入法没有切换显示",
        "屏幕密度发生变化",
      ],
      answer: 1,
      explanation:
        "display 移除会销毁其窗口，应用必须感知并释放引用；否则继续绘制或展示就会崩溃。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Presentation 创建成功但内容全白，宿主 Activity 仍在前台，目标 display 使用投屏虚拟显示。优先排查？",
      options: [
        "目标 display 是否仍有效、是否带 PRESENTATION flag、surface 是否已就绪",
        "宿主的布局文件是否正确",
        "应用是否申请了相机权限",
        "是否开启了硬件加速",
      ],
      answer: 0,
      explanation:
        "白屏多半是 display 无效或内容没有正确的 surface；PRESENTATION flag 与 display 生命周期是关键约束。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "车机双屏项目中，副屏的 insets 与密度都按主屏缓存，导致副屏控件偏移。修复方向是？",
      options: [
        "按 display 分别获取 WindowMetrics 与 insets，并在配置变化时更新",
        "把副屏分辨率改成与主屏一致",
        "所有控件改用绝对像素定位",
        "禁用副屏的 cutout 适配",
      ],
      answer: 0,
      explanation:
        "每块 display 有独立的密度、Insets 与配置，必须按 display 获取并在变化时刷新，不能共用主屏缓存。",
    },
  ],
};

export const FRAMEWORK_PLUS2_WMS_A_CAPSTONES = {
  "wms-window-focus": {
    title: "场景：遥控器应用弹出授权框后，方向键全部失灵",
    scenario:
      "车机上的媒体应用用遥控器操作，平时方向键与确认键都正常。新增一个 NOT_FOCUSABLE 的授权提示浮层后，用户打开授权框就再也无法用方向键选择按钮，只能用遥控器的返回键关掉；同时后台日志显示这段时间里按键事件被计入了应用的无响应统计。研发先尝试在浮层里对根布局调用 requestFocus，没有效果；又怀疑是输入法抢了焦点，但车机并没有输入法。请判断按键究竟去了哪里，并给出修复与验证方案。",
    questions: [
      {
        q: "要确认按键为何没有落到授权框，最直接的证据是？",
        options: [
          "对比 dumpsys window 的 mCurrentFocus 与 dumpsys input 的 focused 记录",
          "统计授权框的绘制帧率",
          "查看 APK 的签名信息",
          "对比浮层出现前后的内存占用",
        ],
        answer: 0,
        explanation:
          "两份账本能区分「窗口没进焦点」与「输入焦点没同步」；绘制与内存与该问题无关。",
      },
      {
        q: "要恢复方向键可用，同时避免浮层抢走输入法目标，最合理的方案是？",
        options: [
          "把浮层改成可聚焦，并在关闭时把焦点交还宿主窗口",
          "让浮层完全不可触摸，只显示文字",
          "在 Activity 的 onKeyDown 里手动轮询按键",
          "把浮层改成系统窗口类型",
        ],
        answer: 0,
        explanation:
          "方向键属于按键链，需要窗口可聚焦；授权结束后交还焦点，才能兼顾后续输入法行为。",
      },
      {
        q: "修复后的回归验证，最有价值的是？",
        options: [
          "只在手机上点按浮层按钮",
          "用 input keyevent 走一遍方向键与返回，再验证关闭浮层后宿主能收到按键",
          "检查浮层的背景色是否正确",
          "统计浮层的展示次数",
        ],
        answer: 1,
        explanation:
          "按键链必须用按键事件验证；关闭后的焦点归还是最容易回归的部分，必须单独覆盖。",
      },
    ],
  },
  "wms-window-animation": {
    title: "场景：冷启动白屏与返回残影同时出现",
    scenario:
      "版本更新后，冷启动进入首页时白屏从 300 毫秒涨到 1.2 秒，首页首帧日志显示应用在 400 毫秒时已经完成第一帧；从首页返回桌面时，应用内容先消失，随后一个灰色的窗口轮廓继续缩小约 200 毫秒才消失，被测试同学记为「残影泄漏」。同一版本还引入了自定义的过渡动画资源。请判断这两个现象各自发生在哪一层，并给出可验证的修复方案。",
    questions: [
      {
        q: "首帧已完成但白屏仍持续，说明时间花在哪里？",
        options: [
          "应用主线程的 measure 与 draw",
          "占位窗口的退出时机或过渡收尾的等待",
          "GPU 的着色器编译",
          "磁盘读取资源文件",
        ],
        answer: 1,
        explanation:
          "首帧时间已经排除应用绘制；白屏时长由 starting window 存续与过渡收尾决定。",
      },
      {
        q: "返回时的「残影」最可能是什么？",
        options: [
          "关闭动画的 leash 仍持有 surface，属于正常过渡",
          "View 没有被回收导致的内存泄漏",
          "SurfaceFlinger 的图层没有销毁",
          "应用进程被系统缓存",
        ],
        answer: 0,
        explanation:
          "关闭动画期间窗口已摘除，leash 让 surface 继续存在到动画结束；若时长异常，应查动画资源与超时。",
      },
      {
        q: "要同时验证两处修复，合理的指标组合是？",
        options: [
          "只测启动总时长",
          "分段记录占位窗口时长、首帧时间与过渡结束时间，并确认动画结束后无残留图层",
          "只对比修改前后的主观感受",
          "统计代码行数变化",
        ],
        answer: 1,
        explanation:
          "分段指标能定位瓶颈在占位还是收尾；残留图层检查能证明残影真的消失而不是被掩盖。",
      },
    ],
  },
  "wms-window-reparent": {
    title: "场景：分屏拖动后下半屏黑块，PiP 退出又错位",
    scenario:
      "平板应用支持分屏与画中画。用户把应用从全屏拖入分屏后，下半屏出现稳定黑块，触摸仍然有效但画面不刷新；退出分屏时窗口短暂显示在旧位置，随后跳回正确位置。PiP 模式缩放正常，退出 PiP 后窗口却停在屏幕左上角，直到用户旋转设备才恢复。日志显示迁移期间应用没有崩溃，也没有 ANR。请判断问题出在窗口树、合成树还是应用绘制，并给出修复与验证顺序。",
    questions: [
      {
        q: "分屏后黑块但触摸有效，最可能的层次是？",
        options: [
          "应用绘制线程停止提交 buffer",
          "WMS 的窗口树与合成器的图层树父级不一致",
          "输入分发器把事件投给了错误的 display",
          "GPU 驱动崩溃",
        ],
        answer: 1,
        explanation:
          "触摸有效说明窗口与输入仍在，画面不刷新且区域固定，典型原因是图层父级或裁剪没有随迁移更新。",
      },
      {
        q: "PiP 退出后停在左上角，最应该检查什么？",
        options: [
          "退出动画结束后是否真正 reparent 回原父级并 relayout",
          "PiP 窗口的圆角半径",
          "应用是否申请了画中画权限",
          "媒体会话是否仍然活跃",
        ],
        answer: 0,
        explanation:
          "退出 PiP 依赖动画后的 reparent 与 relayout；只播动画不换父，窗口就会停在动画结束时的位置。",
      },
      {
        q: "修复后的验证顺序，最合理的是？",
        options: [
          "先跑 monkey，再看崩溃率",
          "先对齐两棵树的父级与 frame，再验证分屏进出、PiP 进出与旋转",
          "只验证全屏与分屏两种状态",
          "先优化应用绘制性能",
        ],
        answer: 1,
        explanation:
          "先证明结构对齐，再覆盖迁移路径的四个方向；只测两种状态会漏掉 PiP 与旋转的组合。",
      },
    ],
  },
  "wms-display-cutout": {
    title: "场景：横屏游戏按钮被挖孔吃掉，竖屏又有黑边",
    scenario:
      "一款横屏游戏在挖孔屏手机上出现两个问题：竖屏启动页两侧有黑边，横屏战斗界面的返回按钮与虚拟摇杆被前置摄像头区域遮挡，部分机型上摇杆还会偏移十几像素。开发先按 44dp 给顶部加了固定留白，结果在一台瀑布屏设备上按钮又被挤到屏幕外；另一些用户反馈折叠屏展开后按钮位置再次变化。请判断应该在哪一层解决，并给出可复现的验证方案。",
    questions: [
      {
        q: "竖屏黑边与横屏遮挡同时出现，最合理的解释是？",
        options: [
          "游戏渲染分辨率设置错误",
          "窗口 cutout 模式在竖屏受限、横屏允许延伸，两个方向行为不同",
          "设备 GPU 不支持横屏",
          "状态栏颜色导致视觉误差",
        ],
        answer: 1,
        explanation:
          "DEFAULT 模式竖屏限制进入挖孔区产生黑边，横屏允许延伸导致控件压在摄像头上，两者是同一模式的两个方向。",
      },
      {
        q: "固定 44dp 留白在瀑布屏与折叠屏上失效，根因是？",
        options: [
          "dp 单位在游戏引擎中不可用",
          "cutout 几何随设备、姿态与折叠状态变化，固定值无法覆盖",
          "按钮的触摸区域没有设置",
          "游戏没有适配深色模式",
        ],
        answer: 1,
        explanation:
          "挖孔位置与瀑布区因设备与姿态而异，必须用运行期 insets 计算安全区。",
      },
      {
        q: "要让摇杆既不遮挡又不偏移，正确的实现是？",
        options: [
          "把交互层按 insets 内缩，渲染层允许铺满，并在姿态变化时重算",
          "把所有 UI 缩小到安全区内",
          "禁用横屏模式",
          "只在竖屏下允许游戏",
        ],
        answer: 0,
        explanation:
          "分层处理保留沉浸感，insets 内缩保证可操作区域；固定缩放或禁用方向都会牺牲体验。",
      },
    ],
  },
  "wms-foldable": {
    title: "场景：折叠后购物车被清空，半折时结算按钮压在铰链上",
    scenario:
      "电商应用在折叠屏上问题集中：展开成平板后商品列表变成两列，但字号仍是手机大小，滚动位置回到顶部；半折立在桌上时，结算按钮正好落在铰链区域，用户点不到；折叠回手机再展开，购物车里的勾选状态丢失。日志显示页面发生了重建，但没有崩溃。团队已经给列表加了 remember 缓存宽度，也给按钮加了 24dp 的底部间距。请判断这些修法为什么无效，并给出完整方案。",
    questions: [
      {
        q: "滚动位置与勾选状态丢失，最直接的原因是？",
        options: [
          "折叠屏不支持状态保存",
          "配置变更触发重建，状态没有进入可恢复的容器",
          "铰链遮挡了列表",
          "应用没有申请存储权限",
        ],
        answer: 1,
        explanation:
          "折叠触发配置变更，重建本身正常；滚动位置与勾选状态需要 ViewModel 或 SavedState 保存。",
      },
      {
        q: "24dp 底部间距与 remember 宽度为什么无效？",
        options: [
          "间距与宽度都必须按运行期 bounds 与尺寸类计算，固定值不随姿态变化",
          "因为 Compose 不支持折叠屏",
          "因为按钮没有设置点击事件",
          "因为铰链区域会自动拦截触摸",
        ],
        answer: 0,
        explanation:
          "铰链位置与可用区域随姿态变化，固定间距与首次缓存的宽度都无法跟随。",
      },
      {
        q: "验证方案应该覆盖什么？",
        options: [
          "只在展开状态截图对比",
          "覆盖展开、折叠、半折与旋转，检查滚动、勾选、按钮可点与铰链避让",
          "只统计崩溃率",
          "只验证手机尺寸下的布局",
        ],
        answer: 1,
        explanation:
          "四种状态覆盖了配置变更与铰链几何的主要变化；只测一种状态无法发现状态丢失与遮挡。",
      },
    ],
  },
  "wms-multi-display": {
    title: "场景：车机副屏导航白屏，拔插后应用崩溃",
    scenario:
      "车机项目里，中控屏运行主应用，副驾屏用 Presentation 显示导航。实车测试发现副屏经常白屏，重启应用后恢复；拔掉副屏再插上，应用进程直接崩溃，堆栈指向一个已经失效的 surface。另有用户反馈副屏上的按钮点击位置整体偏移，主屏正常。项目同时启用了投屏镜像，镜像屏上点击没有任何反应。请判断每个现象对应的账本，并给出修复与验证方案。",
    questions: [
      {
        q: "副屏白屏而主屏正常，优先检查？",
        options: [
          "主屏的布局文件",
          "目标 display 是否有效、Presentation 与宿主生命周期是否仍然成立",
          "应用的网络请求",
          "主屏的输入法状态",
        ],
        answer: 1,
        explanation:
          "副屏内容依赖 display 有效性与 Presentation 生命周期，主屏正常说明进程与渲染整体没坏。",
      },
      {
        q: "拔插副屏导致崩溃，正确的处理是？",
        options: [
          "监听 display 移除，释放 Presentation 与相关窗口，并做空值兜底",
          "把副屏窗口类型改成系统窗口",
          "提高进程优先级",
          "禁止热插拔",
        ],
        answer: 0,
        explanation:
          "display 移除会级联销毁窗口与 surface，应用必须感知并释放引用；类型与优先级都改变不了生命周期。",
      },
      {
        q: "镜像屏点击无反应与副屏按钮偏移，分别对应？",
        options: [
          "都是输入设备故障",
          "镜像没有独立窗口树；副屏的密度与 insets 未按 display 获取",
          "都是权限问题",
          "都是应用绘制错误",
        ],
        answer: 1,
        explanation:
          "镜像只复制合成输出，输入仍归来源屏；偏移则来自按主屏缓存了密度或 insets。",
      },
    ],
  },
};
