// Native Atlas · Android 客户端工程（domainId: android-app）· 模块「组件与状态」· 第二批扩容
// 六个专题：绘制、手势、嵌套滚动、RecyclerView payload、Compose 布局、Compose 副作用。
// 写法与 android-app.js、android-app-plus.js 一致：先讲系统机制，再讲取舍与失败模式，最后落到可观测性与面试追问。
// 代码片段为示意，省略 import 与部分样板代码；全部使用普通字符串书写，避免模板字面量。

export const ANDROID_APP_PLUS2_B_TOPICS = [
  {
    id: "view-drawing",
    domainId: "android-app",
    module: "组件与状态",
    title: "View 绘制三阶段与重绘传播",
    subtitle: "invalidate 与 requestLayout 是两种不同的失效请求，绘制产物是显示列表而不是像素。",
    minutes: 40,
    difficulty: 3,
    tags: ["View", "invalidate", "RenderNode", "过度绘制", "HWUI"],
    keyPoints: [
      "measure、layout、draw 由 ViewRootImpl 的一次 traversal 串起来，invalidate 与 requestLayout 请求的层级不同",
      "requestLayout 沿父链向上打标并请求重新测量，invalidate 只标记脏区并请求重绘，两者在下一帧合并",
      "View 的绘制产物是 RenderNode 中的显示列表，onDraw 只负责录制指令，栅格化发生在渲染线程",
      "图层与离屏缓存能缓存静态子树，但内容每帧变化时上传成本会高于直接绘制",
      "重绘范围与过度绘制共同决定填充率，脏区过大和重叠背景是掉帧最常见的两个来源",
    ],
    sections: [
      {
        type: "p",
        text: "View 的绘制不是一次函数调用，而是一次由垂直同步驱动的遍历。ViewRootImpl 在收到 scheduleTraversals 之后，把 measure、layout、draw 三段串在同一次 traversal 里执行，任意一段被判定为脏，都会让这一帧重新走完整流程。invalidate 与 requestLayout 都只是往这次遍历里投递一个请求：前者说我画的内容变了，后者说我的尺寸可能变了。两者的区别不在实现细节，而在它们请求的层级不同。理解错这一层，就会写出在 onDraw 里改布局、或者在测量里反复触发重绘的代码。先把这两个请求分开看，后面关于掉帧、闪烁、白块的问题才有统一的解释框架。排查时先问这一帧是被哪一种请求唤醒的，再问它为什么没有合并到上一帧。还要区分窗口状态：窗口不可见时遍历会被跳过，投递的失效请求被暂存，重新可见时才一起执行，这解释了切回前台瞬间的整屏闪动。",
      },
      {
        type: "h",
        text: "两种失效请求：一个向上，一个向下",
      },
      {
        type: "p",
        text: "requestLayout 从当前 View 开始沿父链向上遍历，给每个祖先打上强制测量标记，直到 ViewRootImpl 把整棵树的测量缓存置为无效，然后安排一次 traversal。它不关心是谁调用的，只关心这条链上是否有 ViewGroup 需要在测量阶段重新计算子视图的位置。invalidate 的方向相反：它从当前 View 出发，把脏矩形按坐标变换合并到父容器的脏区，一路向上，直到某个可以独立重绘的祖先。因此 requestLayout 的代价通常高于 invalidate，一次布局可能引发整棵子树重新测量，而一次重绘只影响被标记的区域。这也是列表项里常见的性能陷阱：为了改一个文字颜色而调用 requestLayout，等于让整个列表重新测量一遍。另一个方向上的误区是把 invalidate 当成立即绘制，它只承诺下一次遍历会绘制，中间还隔着一次消息循环，其他请求有机会合并进来。",
      },
      {
        type: "code",
        title: "按影响面选择失效方式",
        language: "kotlin",
        code: "class ProgressRing @JvmOverloads constructor(\n    context: Context,\n    attrs: AttributeSet? = null,\n) : View(context, attrs) {\n\n    private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {\n        style = Paint.Style.STROKE\n        strokeWidth = 6f * resources.displayMetrics.density\n        strokeCap = Paint.Cap.ROUND\n    }\n    private val arcBounds = RectF()\n\n    var progress: Float = 0f\n        set(value) {\n            val next = value.coerceIn(0f, 1f)\n            if (next == field) return\n            field = next\n            // 只影响像素：标记圆环所在的矩形，不触发测量与布局\n            invalidate(\n                arcBounds.left.toInt(), arcBounds.top.toInt(),\n                arcBounds.right.toInt(), arcBounds.bottom.toInt(),\n            )\n        }\n\n    fun setStrokeWidthDp(dp: Float) {\n        ringPaint.strokeWidth = dp * resources.displayMetrics.density\n        // 描边宽度参与 onMeasure 的期望尺寸，只重绘会画出界\n        requestLayout()\n    }\n\n    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {\n        super.onSizeChanged(w, h, oldw, oldh)\n        val inset = ringPaint.strokeWidth / 2f\n        arcBounds.set(inset, inset, w - inset, h - inset)\n        invalidate() // 尺寸已确定，只需按新几何重绘\n    }\n\n    override fun onDraw(canvas: Canvas) {\n        if (progress <= 0f) return\n        if (canvas.quickReject(arcBounds, Canvas.EdgeType.AA)) return\n        canvas.drawArc(arcBounds, -90f, 360f * progress, false, ringPaint)\n    }\n}",
      },
      {
        type: "p",
        text: "这段代码把两类输入分开处理：进度只改变像素，用限定矩形的 invalidate；描边宽度会进入 onMeasure 的期望尺寸，必须 requestLayout。如果描边变化也只调用 invalidate，圆环会按旧尺寸绘制，描边被裁掉一半或者压到邻居身上。反过来，如果进度变化也调用 requestLayout，每一帧都要走一次测量与布局，父链上所有兄弟视图都得重新计算，成本是重绘的数倍。判断标准很朴素：影响测量结果的输入变了就 requestLayout，只影响像素的输入变了就 invalidate。onSizeChanged 里调整内部几何量属于后者，因为尺寸本身已经确定；如果在那里调用 requestLayout，只是把同一件事推迟一帧。",
      },
      {
        type: "h",
        text: "显示列表：onDraw 录制，渲染线程执行",
      },
      {
        type: "table",
        headers: ["阶段", "执行者", "产物"],
        rows: [
          ["measure", "UI 线程（traversal 内）", "MeasuredWidth/Height 与子视图尺寸"],
          ["layout", "UI 线程（traversal 内）", "每个 View 的 left/top/right/bottom"],
          ["draw", "UI 线程录制显示列表", "RenderNode 中的绘制指令"],
          ["sync", "渲染线程（RenderThread）", "GPU 命令与纹理上传"],
          ["present", "SurfaceFlinger 合成", "上屏的最终像素"],
        ],
      },
      {
        type: "p",
        text: "从 Android 5.0 起，每个 View 对应一个 RenderNode，onDraw 拿到的 Canvas 只负责往显示列表里录制 drawRect、drawText 这类指令，真正的栅格化由渲染线程在下一个垂直同步周期执行。这带来两个直接后果。其一，同一帧内多次 invalidate 会被合并成一次重绘：脏区取并集，绘制只发生一次。其二，重复执行 onDraw 并不等于重复上传纹理，只有显示列表或图层内容真正变化时，GPU 侧的工作才会增加。GPU 渲染模式里 UI 线程那一栏对应录制，渲染线程那一栏对应执行，分开看才能判断瓶颈在指令数量还是在填充率。这也解释了为什么一段看起来很复杂的 onDraw 未必掉帧：它的指令简单，真正的成本很小。反过来，如果显示列表每帧都被重新录制，即使指令简单，UI 线程的绘制时间也会线性增长，这时该查的是失效频率而不是单条指令的开销。录制成本还与视图树深度有关：每一层 save 与 restore 都会进显示列表，层级越深，单次录制的指令越多。",
      },
      {
        type: "h",
        text: "脏区、过度绘制与图层",
      },
      {
        type: "p",
        text: "过度绘制指的是同一块像素被多次填充。每一层不透明背景都会覆盖下层已经画好的像素，父容器一层、列表项一层、卡片一层，三层叠加在 GPU 上就是三倍填充。开发者选项里的过度绘制着色把四层以上的区域标成红色，这是最快的定位手段。减少的方式不是把背景全删掉，而是删掉真正冗余的那一层：父容器已经有实色背景时，子容器的同色背景就是浪费；圆角卡片可以用 clipToOutline 让绘制被裁剪，而不是先画满再盖一层遮罩。脏区同理，能传矩形就不要调用无参 invalidate，一次全量重绘会把整块视图的填充都算进来。经验上，先看渲染线程耗时再看过绘制层数，比直接改布局结构更快命中问题；如果删掉一层背景后帧时间明显下降，说明瓶颈是填充率而不是层级。判断图层是否有收益还可以看合成次数：同一张图层在一帧里被重复合成，说明缓存没有生效。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "图层要同时满足三个条件才划算",
        text: "setLayerType(LAYER_TYPE_HARDWARE) 会把子树渲染进离屏纹理，之后的平移、旋转、透明度变化只改合成参数。但它要占用与图层面积成正比的内存，内容每帧变化时还要重新上传。只有静态内容、只改变图层属性、面积可控三个条件同时成立时，它才是优化，否则就是把绘制成本换成了内存与带宽。",
      },
      {
        type: "list",
        items: [
          "输入只影响像素时用 invalidate，影响测量结果时才 requestLayout",
          "局部刷新优先传脏矩形，避免整块视图重绘",
          "onDraw 中复用 Paint、Rect、Path，不每帧分配对象",
          "用 clipRect 与 quickReject 裁掉屏幕外的绘制，降低填充率",
          "静态且只做变换动画的小子树才考虑硬件层，并回归内存占用",
          "窗口不可见时请求会被暂存，恢复可见后集中执行",
          "脏区坐标以自身为基准，跨容器时由框架做变换",
        ],
      },
    ],
    interview: [
      {
        q: "invalidate 和 requestLayout 到底差在哪里？为什么不能互相替代？",
        a: "两者请求的是不同层级的遍历。invalidate 标记脏区，沿着父链把脏矩形合并上去，只请求重绘，不改变测量结果；requestLayout 沿父链打强制测量标记，让 ViewRootImpl 在下一帧重新测量并布局整条链，然后自然也会重绘。互相替代的后果是不对称的：用 invalidate 代替 requestLayout，尺寸变化不会生效，视图按旧尺寸绘制导致裁切或重叠；用 requestLayout 代替 invalidate，每一帧都触发测量与布局，父链上所有兄弟视图重新计算，掉帧随之而来。判断依据是这次变化是否进入了 onMeasure 的输入，比如文字、内边距、子视图数量，进入了就必须布局。",
        level: "高频",
      },
      {
        q: "Android 5.0 之后 onDraw 的执行和上屏为什么不是同一件事？",
        a: "5.0 引入 RenderNode 与渲染线程之后，onDraw 只把绘制指令录进显示列表，真正的栅格化由 RenderThread 在垂直同步信号到来时执行，再交给 SurfaceFlinger 合成。因此同一帧内多次 invalidate 会被合并，onDraw 只跑一次；而已经录制好的显示列表在内容不变时可以反复复用，不做重新录制。这层分离让 UI 线程的绘制逻辑与 GPU 的执行解耦，也让性能分析必须区分两个线程：UI 线程那一栏是录制耗时，渲染线程那一栏是执行与上传耗时。只看总帧时间，很容易把填充率问题误判成代码问题。",
        level: "进阶",
      },
      {
        q: "自定义 View 在 onDraw 里调用 requestLayout 会发生什么？",
        a: "绘制阶段请求布局会被系统判定为在遍历期间请求布局，标记被推迟到下一帧，于是每一帧都产生一次新的布局请求，界面持续抖动且帧率下降。根因通常是把数据计算写在了 onDraw 里，或者绘制时才发现尺寸不对。正确做法是在数据变化时先判断是否需要重新测量，需要就 requestLayout 并返回，不需要才 invalidate；onDraw 只读取已经准备好的几何量与画笔，不修改会影响测量的状态。如果确实需要按内容自适应尺寸，应在 onMeasure 里完成计算。",
        level: "进阶",
      },
      {
        q: "过度绘制怎么定位、怎么改？",
        a: "定位用开发者选项的过度绘制着色，四层以上会标红，配合 GPU 渲染模式看每帧的填充耗时。修改分三类：删掉冗余背景，父容器已有实色背景时子容器不必再画一层；用 clipToOutline 或 canvas.clipRect 让绘制被裁剪，减少实际填充的像素；把不透明的绘制放在下层、半透明的放在上层，避免为了 alpha 混合重复填充。还要注意 saveLayer 的使用，它会把内容渲染到离屏缓冲再合成，一次调用就可能让填充量翻倍，能不用就不用。改完之后用同一段滚动路径对比帧时间，而不是凭肉眼判断。",
        level: "高频",
      },
      {
        q: "硬件层什么时候是优化，什么时候是负担？",
        a: "硬件层把子树缓存进一张离屏纹理，子树内容不变时，平移、旋转、透明度变化只改合成参数，省掉了重新录制与栅格化。适合的场景是静态内容加变换动画，比如旋转的加载指示器、随列表滚动的悬浮按钮。不适合的场景有三类：内容每帧变化，纹理要重新上传，等于把绘制换成了带宽；面积很大，1080×2400 的图层约 10MB，多开几层就逼近内存上限；子树里还有需要独立重绘的部分，图层会阻断脏区传播，反而让局部刷新失效。判断时要同时看内容是否静态、动画是否只改图层属性、以及面积是否可控。",
        level: "系统",
      },
      {
        q: "如何证明一次绘制优化真的有效？",
        a: "先固定场景与设备，用同一段交互路径采集数据，避免不同路径之间不可比。指标上取三类：帧时间分布而不是平均值，看 90 分位与掉帧率；GPU 渲染模式里 UI 线程与渲染线程两栏的占比，判断优化作用在录制还是执行；过度绘制层数与填充像素量，确认冗余背景真的被删掉。工具上用 Perfetto 抓 draw 与 sync 两个切片的时长，用 dumpsys gfxinfo 的 framestats 做回归对比。优化前后必须用同一份数据与同一条路径，否则很容易把环境波动当成收益。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "只修改自定义 View 内部的文字颜色，最合适的失效方式是？",
        options: [
          "requestLayout，让父容器重新测量",
          "invalidate，只请求重绘",
          "调用 setLayerType 后强制重绘整棵树",
          "重新设置 LayoutParams 触发一次布局",
        ],
        answer: 1,
        explanation: "颜色不进入测量输入，只影响像素，invalidate 足够；requestLayout 会让整条父链重新测量，成本高出一个量级。",
      },
      {
        q: "同一帧内连续调用了三次 invalidate，实际绘制会发生几次？",
        options: [
          "三次，每次调用都会立即执行 onDraw",
          "一次，脏区合并后只重绘一次",
          "两次，首尾各一次",
          "取决于 View 是否设置了硬件层，未设置时是三次",
        ],
        answer: 1,
        explanation: "失效请求只是往下一帧的 traversal 投递标记，脏区取并集，绘制在同一帧内只发生一次。",
      },
      {
        q: "把静态的小图标设为硬件层并做旋转动画，主要收益来自？",
        options: [
          "旋转时不再执行 onMeasure",
          "旋转只改变图层的合成参数，不必重新录制与栅格化",
          "图层会自动降低分辨率以节省带宽",
          "图层会让脏区传播得更快",
        ],
        answer: 1,
        explanation: "硬件层把子树缓存成纹理，变换动画只改合成参数；若内容每帧变化，重新上传的成本会抵消收益。",
      },
    ],
  },
  {
    id: "gesture-detector",
    domainId: "android-app",
    module: "组件与状态",
    title: "GestureDetector、速度估计与手势归属",
    subtitle: "点击、长按、滑动与 fling 都是阈值和时间窗给出的判定，不是单个事件就能确定的事实。",
    minutes: 38,
    difficulty: 2,
    tags: ["GestureDetector", "VelocityTracker", "MotionEvent", "touchSlop", "多指"],
    keyPoints: [
      "GestureDetector 用位移阈值、长按超时与双击间隔把事件序列切成点击、长按、滑动与 fling",
      "onDown 返回 true 才会继续收到后续事件，DOWN 的处理决定了整条序列归谁",
      "slop 与超时来自 ViewConfiguration 并按密度缩放，硬编码像素会在不同屏幕上失真",
      "VelocityTracker 必须在 DOWN 与每个 MOVE 上喂事件，fling 初速度来自末段采样窗口的估计",
      "ACTION_CANCEL 表示序列被父容器接管，收到后必须复位按压态并终止手势，否则界面会卡在高亮状态",
    ],
    sections: [
      {
        type: "p",
        text: "触摸事件到达 View 时只是一串带时间戳与坐标的 MotionEvent，点击、长按、滑动、fling 这些语义全部由判定逻辑合成。GestureDetector 就是系统提供的这套判定逻辑：它维护一个内部状态机，在 DOWN 时记录起点并挂起定时器，在 MOVE 时用位移与阈值比较决定是否转为滑动，在 UP 时根据时间与位移判定点击、长按或 fling。把它当黑盒直接套用通常不会出错，但一旦出现点了没反应、滑到一半变成点击、fling 没有惯性，就必须回到它的判定条件上看是哪一步没有满足。手势问题的排查顺序因此是固定的：先确认序列有没有送达，再确认阈值与时间窗，最后才看速度与惯性。这四步里任何一步被跳过，都会表现为手势缺失或延迟，而不是抛错。判定逻辑本身没有对错，只有是否符合产品预期的阈值组合。",
      },
      {
        type: "h",
        text: "从事件序列到手势判定",
      },
      {
        type: "p",
        text: "判定依赖三个量：位移阈值、时间窗、速度。位移阈值用 scaledTouchSlop，只有移动超过它才算滑动，未超过时仍可能是点击；时间窗由 tapTimeout 与 longPressTimeout 决定，按下超过 500 毫秒未抬起就触发长按，抬起很快则进入点击候选；速度由 VelocityTracker 在末段采样估计，用来区分慢速拖拽和 fling。三个量共同决定结果，任何单一条件都不足以定性。GestureDetector 内部通过 Handler 延时派发长按与单击确认，因此它必须在有 Looper 的线程使用；同一个序列被两个 detector 同时消费，也会出现重复回调。更隐蔽的是时间窗叠加：长按的 500 毫秒与双击的 300 毫秒是两个独立计时器，按住又快速抬起时两套判定可能同时成立，因此组合手势要自己维护状态，不能只依赖回调顺序。阈值判定的先后也会影响体验：先判长按再判滑动，按住后轻微移动仍算长按；反过来容易把长按误判成滑动。",
      },
      {
        type: "code",
        title: "onDown 的返回值决定序列归属",
        language: "kotlin",
        code: "private val detector = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {\n    override fun onDown(e: MotionEvent): Boolean {\n        // 返回 false 时，后续 MOVE/UP 不会再送进来\n        parent?.requestDisallowInterceptTouchEvent(true)\n        return true\n    }\n\n    override fun onScroll(e1: MotionEvent?, e2: MotionEvent, dx: Float, dy: Float): Boolean {\n        if (abs(dx) > abs(dy)) { /* 横向轮播跟手 */ }\n        return true\n    }\n\n    override fun onFling(e1: MotionEvent?, e2: MotionEvent?, vx: Float, vy: Float): Boolean {\n        // 空注解随 SDK 版本变化，这里按 API 33 之后的签名书写\n        if (e1 == null || e2 == null) return false\n        scroller.fling(0, 0, vx.toInt(), 0, 0, maxScroll, 0, 0)\n        postInvalidateOnAnimation()\n        return true\n    }\n})\n\noverride fun onTouchEvent(event: MotionEvent): Boolean {\n    if (event.actionMasked == MotionEvent.ACTION_UP ||\n        event.actionMasked == MotionEvent.ACTION_CANCEL\n    ) {\n        parent?.requestDisallowInterceptTouchEvent(false)\n    }\n    return detector.onTouchEvent(event) || super.onTouchEvent(event)\n}",
      },
      {
        type: "p",
        text: "onDown 的返回值决定了整条序列的归属。返回 false 时 GestureDetector 认为这次序列与它无关，后续的 MOVE 与 UP 不再送进来，点击自然不会触发；返回 true 之后，它才有机会在 UP 时完成判定。这是自定义 View 里点了没反应最常见的原因：onTouchEvent 里先做了别的判断，忘了把 DOWN 交出去，或者交出去之后又在分支里返回了 false。另一个常见困惑是点击回调的延迟：监听器实现了 onDoubleTap 时，单击要等到双击间隔结束才确认，反馈会慢 300 毫秒；不需要双击语义就用 onSingleTapUp，抬起即触发。两套回调不要同时实现，否则同一次点击可能被判定两次。如果产品要求按下即高亮，应当监听 DOWN 自己维护按压态，而不是等点击回调返回后再改视觉。另一个细节是无障碍：自定义点击判定完成后应调用 performClick，否则 TalkBack 无法触发点击，也拿不到点击反馈。",
      },
      {
        type: "h",
        text: "阈值、时间窗与速度估计",
      },
      {
        type: "p",
        text: "ViewConfiguration 里的常量都按屏幕密度做了缩放，scaledTouchSlop 在 8dp 附近，最小 fling 速度约 50dp/s，最大约 8000dp/s，长按默认 500 毫秒。这些值在不同设备上换算出的像素并不相同：把 100 像素当滑动阈值，在高密度屏上会变成几乎不响应，在低密度屏上又会变成轻微抖动就翻页。速度估计也有同样的设备相关性与时间相关性：VelocityTracker 用最近一段采样窗口内的位移估算速度，因此必须持续喂事件，DOWN 时开始跟踪，每个 MOVE 都 addMovement，UP 时再计算。只在 UP 上喂一次，速度永远是零，fling 就不会发生；computeCurrentVelocity 的上限参数传最大 fling 速度，可以避免异常手势算出荒谬的初速度。采样窗口的长度决定了惯性手感：窗口太短，速度对最后几个点的抖动敏感；太长，慢速拖拽的末端会被前面的高速段拉高。系统给的是折中值，自行修改往往得不偿失。速度上限的意义是兜底：异常手势或注入事件可能算出远超物理极限的速度，没有上限会把内容甩出很远。",
      },
      {
        type: "table",
        headers: ["常量", "默认值", "影响"],
        rows: [
          ["scaledTouchSlop", "约 8dp", "判定滑动的最小位移，低于它仍算点击"],
          ["longPressTimeout", "500ms", "按住多久触发长按"],
          ["tapTimeout", "100ms", "按下到抬起判定为点击的时间窗"],
          ["doubleTapTimeout", "300ms", "两次点击之间的最大间隔"],
          ["minimumFlingVelocity", "约 50dp/s", "低于它只做拖拽、不触发惯性"],
        ],
      },
      {
        type: "h",
        text: "归属争夺与序列中断",
      },
      {
        type: "p",
        text: "真实界面里的事件序列经常被别的容器截断。父容器在 onInterceptTouchEvent 里返回 true 之后，子 View 会收到 ACTION_CANCEL，此后的事件都归父容器；子 View 如果在 onDown 里调用 requestDisallowInterceptTouchEvent(true)，可以临时阻止父容器拦截，但父容器在自己的 DOWN 里仍有机会把这个标记重置。收到 CANCEL 时把按压态、高亮、正在跑的动画一起复位，是避免按钮一直亮着、进度条卡住的关键。多指场景还要区分 actionMasked 与 actionIndex，pointerId 才是稳定的手指标识；GestureDetector 只跟踪主指针，双指缩放要用 ScaleGestureDetector 单独处理，不要指望用两个单指手势拼出来。边缘区域还有一层系统优先级：即使调用了 requestDisallowInterceptTouchEvent，系统手势区域仍可能先拿到序列，应用只能接受 CANCEL，因此关键操作不能设计成必须从屏幕边缘起手。子 View 想在父容器拦截后继续收到事件，只能靠父容器主动放行，或者在 DOWN 时申请不被拦截，没有第三条路。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "CANCEL 是移交，不是异常",
        text: "ACTION_CANCEL 表示这次序列已被父容器或系统接管。onTouchEvent 收到它时必须复位按下态并停止惯性动画，否则视图会停在按下的视觉状态。系统手势导航从屏幕边缘接管横滑时也会发 CANCEL，贴着边缘的全屏横向轮播因此经常滑不动，要么留出边缘区，要么改用点击翻页。同时要在 CANCEL 的分支里把翻页动画停在合理位置，而不是继续执行到一半的滚动。抬起后还要移除尚未派发的长按消息，否则菜单会在错误的时刻出现。",
      },
      {
        type: "list",
        items: [
          "onDown 返回 true，否则后续事件不会到达",
          "阈值取 ViewConfiguration 的 scaled 值，不写字面量像素",
          "每个 MOVE 都喂 VelocityTracker，UP 时再算速度",
          "收到 CANCEL 复位按压态并停止动画",
          "多指用 pointerId 与 ScaleGestureDetector，不要只看 getX()",
          "边缘起手可能被系统接管，关键操作不要依赖边缘手势",
          "自定义点击判定完成后调用 performClick，保证无障碍可用",
        ],
      },
    ],
    interview: [
      {
        q: "为什么 onDown 返回 false 之后就收不到后续事件了？",
        a: "事件分发的前提是消费。View.dispatchTouchEvent 在 DOWN 上调用 onTouchEvent，返回 false 表示这个 View 不打算处理这条序列，父容器就不会再把后续 MOVE 与 UP 派发过来，因为没有消费者时继续派发没有意义。返回 true 相当于登记了一次消费意愿，之后的 MOVE 与 UP 才会沿着同一条路径送达。这解释了自定义 View 里最常见的一类 bug：Down 分支里 return false，却期待 onTouchEvent 里的滑动逻辑被调用。修复方式是在 DOWN 时无条件返回 true，把真正的判定放到 MOVE 与 UP 里。",
        level: "高频",
      },
      {
        q: "GestureDetector 内部为什么需要 Handler？",
        a: "点击、长按、单击确认这些判定都需要延时：长按在按住超过 500 毫秒后触发，单击确认要等双击间隔结束才能确定不是双击。GestureDetector 用 Handler 投递 TAP、SHOW_PRESS、LONG_PRESS 等消息完成延时派发，因此它必须在有 Looper 的线程上使用，在子线程构造或调用会抛异常。也正因为有延时消息，序列被 CANCEL 或 UP 提前结束时必须把未执行的消息移除，否则会出现抬起之后仍然触发长按的怪现象。理解这一点之后，onLongPress 与 onSingleTapConfirmed 的时序就不再神秘。",
        level: "进阶",
      },
      {
        q: "同一个手势在不同密度设备上判定不一致，怎么排查？",
        a: "先看阈值来源。如果代码里写了 100 像素、20 像素这类字面量，判定必然随密度漂移；正确做法是用 ViewConfiguration 的 scaledTouchSlop、scaledMinimumFlingVelocity 等方法，让系统按 dp 换算。再看时间窗，长按与双击的超时同样来自 ViewConfiguration，且可能被无障碍设置调整。最后看采样：不同设备的触摸采样率不同，同一段滑动的 MOVE 数量可能差一倍，用 MOVE 计数做判定就会不稳定。回归时应在至少一台高密度与一台低密度设备上跑同一套手势脚本，对比触发次数而不是只看截图。",
        level: "进阶",
      },
      {
        q: "VelocityTracker 怎么用才不影响 fling 的正确性？",
        a: "生命周期要跟手势对齐：DOWN 时 obtain 并 addMovement，每个 MOVE 都继续喂，UP 时 computeCurrentVelocity 再取速度，结束后 reset 或释放。只喂 UP 一次会让速度恒为零，fling 完全不发生；漏喂 MOVE 会让估计基于过长的窗口，速度偏小或跳变。计算时传最大速度上限，避免异常值；取速度要指定 pointerId，多指时用主指针的 id 而不是索引。把 tracker 放在 View 字段里复用以减少分配是合理的，但注意每次新手势要 reset，否则上一个序列的样本会污染估计。",
        level: "高频",
      },
      {
        q: "父容器拦截后子 View 收到 CANCEL，正确的处理是什么？",
        a: "CANCEL 的语义是这次序列不再归你，后续事件不会再来，因此要做的是一次性的状态复位：清除按下态与高亮、停止已经启动的惯性或动画、把内部手势状态机置回空闲、必要时取消已经排队的延时消息。不做复位的结果是视觉卡住，比如按钮一直保持按压色、开关停在半途。如果子 View 还需要继续响应下一次手势，不需要做额外的事情，新的 DOWN 会重新开始；但如果在 DOWN 里调用过 requestDisallowInterceptTouchEvent(true)，应在 UP 或 CANCEL 时还原，否则父容器后续的拦截会一直失效。",
        level: "系统",
      },
      {
        q: "如何验证一个手势交互在边界条件下不会出错？",
        a: "把序列拆成可枚举的路径：从边缘起手、斜向滑动、快速轻点、长按后拖动、多指同时触摸、滑动中途接电话导致 CANCEL。每条路径断言三件事：回调次数、最终状态、以及没有遗留的动画或定时器。工具上用 UiAutomator 的 injectMotionEvent 或 Espresso 的手势 API 构造事件，配合 MotionEvent.obtain 批量回放带时间戳的序列，比手工点击可重复。要特别覆盖系统手势导航区域与无障碍放大手势，这两处最容易被系统接管而发出 CANCEL。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "自定义 View 里 onTouchEvent 的 DOWN 分支返回 false，最可能的后果是？",
        options: [
          "onTouchEvent 仍会收到后续 MOVE 事件",
          "后续事件不再派发，滑动与点击都不会触发",
          "系统会自动把事件转交给父容器并触发点击",
          "只影响多指场景，单指不受影响",
        ],
        answer: 1,
        explanation: "DOWN 返回 false 等于放弃这条序列，父容器不会再派发 MOVE 与 UP，因此后续判定全部失效。",
      },
      {
        q: "下列哪种做法会让 fling 速度恒为零？",
        options: [
          "在 DOWN 与每个 MOVE 上调用 addMovement",
          "只在 UP 时 addMovement 再立即计算速度",
          "computeCurrentVelocity 时传入最大速度上限",
          "每次新手势前调用 reset",
        ],
        answer: 1,
        explanation: "速度由采样窗口内的位移估计，只喂一个点没有位移信息，估计结果为零，fling 不会发生。",
      },
      {
        q: "把滑动阈值写成 100 像素的主要问题是？",
        options: [
          "像素单位无法被编译",
          "不同密度屏幕上换算出的 dp 不同，判定灵敏度不一致",
          "会让 VelocityTracker 无法工作",
          "会让长按超时被缩短",
        ],
        answer: 1,
        explanation: "阈值应按 dp 换算，100 像素在高密度屏上只有很小的物理距离，在低密度屏上又过大，表现为灵敏度不一致。",
      },
    ],
  },
  {
    id: "nested-scroll",
    domainId: "android-app",
    module: "组件与状态",
    title: "嵌套滚动协议与滑动的二次分配",
    subtitle: "NestedScrolling 把一次滑动拆成三段协商，谁先消费、谁补余量决定了吸顶与折叠的手感。",
    minutes: 42,
    difficulty: 3,
    tags: ["NestedScrolling", "CoordinatorLayout", "Behavior", "fling", "ViewPager2"],
    keyPoints: [
      "NestedScrollingChild 与 NestedScrollingParent 通过 start、preScroll、scroll、stop 四步协商，未实现接口的容器不参与",
      "preScroll 先给父容器机会，父容器消费后余量才交给子容器，吸顶与折叠都在这一段实现",
      "postScroll 上报未消费余量与 consumed 数组，父容器据此判断是否到底或需要接管",
      "fling 必须走 preFling 与 fling 两步，否则惯性在父子交接处会突然中断",
      "嵌套滚动只解决纵向位移的分配，方向冲突与阈值判定仍要自己处理，横竖并存通常靠方向锁",
    ],
    sections: [
      {
        type: "p",
        text: "嵌套滚动的本质是把一次手势的位移交给一条责任链协商，而不是让某个容器独占。子容器实现 NestedScrollingChild，通过 NestedScrollingChildHelper 把 startNestedScroll 沿父链向上广播；愿意参与的父容器实现 NestedScrollingParent，注册后就会在每次滑动时收到回调。协议规定了严格的顺序：preScroll 先给父容器，父容器消费掉多少写进 consumed 数组，剩下的才由子容器自己滚动；子容器滚不动时，把余量通过 dispatchNestedScroll 回报给父容器。这套约定的价值在于可组合：吸顶、折叠、下拉刷新、越界回弹都可以各自实现为一个父容器，而不需要知道子容器是 RecyclerView 还是 NestedScrollView。代价是链上每一层都必须遵守同一套约定，任何一层漏填消费量或漏调 stop，整条链的状态就会错位，而错误通常只表现为手感异常，不会抛异常。",
      },
      {
        type: "h",
        text: "协议的四步与消费顺序",
      },
      {
        type: "p",
        text: "一次完整的手势在协议里对应四步。startNestedScroll 声明参与的方向轴，纵向用 SCROLL_AXIS_VERTICAL，横向用 SCROLL_AXIS_HORIZONTAL，返回 false 表示父链上没有愿意接管的容器。preScroll 携带本次位移，父容器先消费，把实际消费量写进 consumed；子容器接着滚动，滚不动或滚完还有余量时调用 scroll 上报。stopNestedScroll 在手势结束时收尾，清理状态并停止尚未结束的动画。这四步都必须由子容器主动调用，协议不会因为视图层级自动生效，这也是 RecyclerView 嵌套在普通 FrameLayout 里没有任何联动效果的原因。四步的调用权都在子容器手上，父容器只能被动响应；如果子容器来自第三方且没有转发这些调用，父容器写得再完整也收不到回调，只能换容器或在外层包一个转发用的 ViewGroup。这也是排查联动失效的第一步：确认子容器确实发出了 startNestedScroll。",
      },
      {
        type: "code",
        title: "实现一个吸顶父容器",
        language: "kotlin",
        code: "class StickyHeaderLayout @JvmOverloads constructor(\n    context: Context,\n    attrs: AttributeSet? = null,\n) : FrameLayout(context, attrs), NestedScrollingParent3 {\n\n    private val parentHelper = NestedScrollingParentHelper(this)\n    private val headerHeight = 56f * resources.displayMetrics.density\n    private var collapsed = false\n\n    // 省略 onNestedScrollAccepted、onStopNestedScroll、getNestedScrollAxes 等样板方法\n    override fun onStartNestedScroll(child: View, target: View, axes: Int, type: Int): Boolean =\n        axes and ViewCompat.SCROLL_AXIS_VERTICAL != 0 && !collapsed\n\n    override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray, type: Int) {\n        // 上滑且头部还没收起：父容器先吃掉这段位移\n        if (dy > 0 && !collapsed) {\n            collapsed = true\n            header.translationY = -headerHeight\n            consumed[1] = dy\n        }\n    }\n\n    override fun onNestedScroll(\n        target: View, dxConsumed: Int, dyConsumed: Int,\n        dxUnconsumed: Int, dyUnconsumed: Int, type: Int, consumed: IntArray,\n    ) {\n        // 列表已经到顶还在继续下拉：用余量把头部推回来\n        if (dyUnconsumed < 0 && collapsed) {\n            collapsed = false\n            header.translationY = 0f\n            consumed[1] = dyUnconsumed\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "consumed 数组是双方沟通消费量的唯一凭据。父容器在 preScroll 里写 consumed[1] 表示自己吃掉了多少纵向位移，子容器必须把这一部分从自己的滚动里扣除，否则同一次手指位移会被消费两遍，表现为列表滚动速度异常偏快。offsetInWindow 则告诉子容器父容器在本次滚动中移动了多少，子容器据此修正触摸坐标，避免吸顶过程中手指坐标漂移导致点击错位。postScroll 的 dyUnconsumed 是反向信息：子容器已经滚到边界，剩下的位移交给父容器，下拉刷新与越界回弹都在这里实现。三方按同一套数组约定工作，链式嵌套才可能正确。数组还有一处容易忽略的细节：consumed 是累加语义，链上每一层都在原值基础上相加，写成赋值会把下层的消费量覆盖掉。dispatchNestedScroll 的返回值表示父容器是否消费了余量，子容器据此决定继续滚动还是触发回弹。",
      },
      {
        type: "h",
        text: "余量、状态与 CoordinatorLayout",
      },
      {
        type: "table",
        headers: ["回调", "调用者", "典型用途"],
        rows: [
          ["startNestedScroll", "子容器向父链注册", "声明参与协商的方向轴"],
          ["dispatchNestedPreScroll", "子容器把位移先交给父容器", "吸顶、折叠、下拉刷新"],
          ["dispatchNestedScroll", "子容器上报余量与已消费量", "判断是否到底、是否接管"],
          ["dispatchNestedPreFling", "子容器询问父容器是否接管惯性", "父容器接管 fling"],
          ["stopNestedScroll", "手势结束", "清理状态、收尾动画"],
        ],
      },
      {
        type: "p",
        text: "CoordinatorLayout 把协议包装成了 Behavior：AppBarLayout 的折叠、FloatingActionButton 的随动、Snackbar 的让位，都是 Behavior 在 onStartNestedScroll、onNestedPreScroll、onNestedScroll 里实现的结果。自定义 Behavior 时要记住两点。其一，onStartNestedScroll 返回 false 就等于放弃这条链上的所有回调，方向轴判断必须写对，斜向滑动时 axes 可能同时包含两个方向。其二，Behavior 的消费同样要写 consumed，否则子容器仍会滚动同样的距离。把 Behavior 当成过滤器而不是替代品，父子位移才不会重复。Behavior 的另一个陷阱是依赖顺序：判断是否响应时常常要读另一个 View 的状态，如果它还没完成布局，读到的是零值，表现为首次滚动时联动缺失。Behavior 的联动在布局阶段触发，里面做耗时工作会直接拖慢布局。",
      },
      {
        type: "h",
        text: "fling 的接力与方向冲突",
      },
      {
        type: "p",
        text: "fling 是嵌套滚动里最容易被忽略的一段。手指抬起时子容器先调用 dispatchNestedPreFling 询问父容器是否接管，父容器返回 true 就不再自己启动惯性；否则子容器用 OverScroller 跑惯性，并在每一帧把位移重新走一遍 preScroll 与 scroll 的分发。只处理手动滑动、不处理 fling，典型现象是手滑有吸顶、一甩就跳。方向冲突是另一类问题：协议只在一个轴上协商，横向的 ViewPager2 与纵向列表并存时，谁先判定方向谁就赢，通常用方向锁在 DOWN 后的头几个 MOVE 里确定主轴，再锁定到手势结束。这层判定与 requestDisallowInterceptTouchEvent 是两套机制，前者协商位移归属，后者阻断拦截，混用会让行为难以预测。实践里更稳的做法是只保留一套：要么把方向判定交给嵌套滚动的轴声明，要么在拦截层统一处理，不要两套同时改同一个手势的归属。跨方向的嵌套不会自动转轴：横滑容器里放竖向列表时，子容器要在方向锁之后重新发起一次注册，否则父链仍按旧轴协商。另一个常见现象是嵌套层数过深：三层容器各自消费一点位移，手感会变得黏滞，通常是合并成一层统一处理更稳。",
      },
      {
        type: "callout",
        tone: "info",
        title: "disallowIntercept 不是嵌套滚动",
        text: "requestDisallowInterceptTouchEvent 只告诉父容器不要调用 onInterceptTouchEvent，它不改变位移如何分配；嵌套滚动协商的是这段位移由谁来消费。吸顶、折叠、下拉刷新应当用 NestedScrolling 实现，只有需要临时阻止父容器抢走整条序列时才用 disallowIntercept，两者解决的是不同层面的问题。用错的表现是位移仍然被父容器吃掉，或者父容器已经同意不拦截却依旧通过 preScroll 消费位移。",
      },
      {
        type: "list",
        items: [
          "子容器用 NestedScrollingChildHelper 转发，父容器实现 NestedScrollingParent3",
          "preScroll 先给父容器，消费量必须写进 consumed 数组",
          "子容器滚动前扣除 consumed，否则同一位移被消费两次",
          "fling 走 preFling 与 fling 两步，并在每帧重跑分发",
          "横竖容器并存时用方向锁确定主轴，不要依赖拦截顺序",
          "stopNestedScroll 要与 start 成对，否则状态残留到下一次手势",
          "consumed 是累加语义，链上每一层都要在原值上叠加",
          "跨方向嵌套要重新发起注册，协议不会自动转轴",
        ],
      },
    ],
    interview: [
      {
        q: "为什么 RecyclerView 放进普通 FrameLayout 里没有嵌套滚动效果？",
        a: "协议是显式协商，不是层级自带的属性。RecyclerView 作为子容器会调用 startNestedScroll 沿父链广播，只有实现了 NestedScrollingParent 的祖先才会注册并收到后续的 preScroll、scroll 与 fling 回调。FrameLayout 没有实现这些接口，广播在它那里终止，于是所有位移都由 RecyclerView 自己消费，父容器既不知道滑了多远，也没有机会做吸顶或折叠。换成 NestedScrollView 或在外面套 CoordinatorLayout 就能看到联动，原因就是链上出现了愿意接管的父容器。",
        level: "高频",
      },
      {
        q: "preScroll 与 scroll 分别适合做什么？顺序能不能反？",
        a: "preScroll 发生在子容器滚动之前，适合父容器优先消费，比如把头部先收起来、把下拉刷新先吃掉一部分位移。scroll 发生在子容器滚动之后，参数里带的是已消费量与未消费余量，适合处理子容器滚不动的情况，比如列表到顶后继续下拉时展开头部。顺序不能反：父容器先消费是这套协议的核心语义，反过来的话子容器永远优先，父容器的吸顶就只能在列表到边界时才生效，手感会完全不同。两个回调里都要正确填写 consumed，否则位移会被重复消费。",
        level: "高频",
      },
      {
        q: "consumed 数组填错会造成什么现象？",
        a: "父容器消费了位移却没有写 consumed，子容器会按原始位移继续滚动，同一次手指移动被消费两遍，表现为滚动速度约为手指的两倍、列表提前到达边界。反过来，父容器没消费却写了 consumed，这段位移凭空消失，表现为滑动卡顿、手指移动但内容不动。链式嵌套时数组还负责向更上层传递，只写自己的部分不传递，会让最外层的容器收不到信息。排查时可以在每层打印 dx、dy 与 consumed，确认总和与手指位移一致。",
        level: "进阶",
      },
      {
        q: "为什么手动滑动有吸顶，一甩就跳？",
        a: "因为 fling 走的是另一条路径。手指抬起后子容器调用 dispatchNestedPreFling 询问父容器，如果没有实现或返回 false，父容器就不参与惯性；接着子容器用 OverScroller 跑惯性，但惯性帧里的位移如果没有重新走 preScroll 与 scroll 的分发，父容器就完全不知道这段位移，吸顶状态不会更新，视觉上就是一下子跳过去。修复方式是让惯性帧复用同一套分发逻辑，并在 preFling 里让父容器有机会接管或记录状态。验证时要专门测快速短滑，慢速拖拽往往掩盖这类问题。",
        level: "进阶",
      },
      {
        q: "横向 ViewPager2 嵌套纵向 RecyclerView，方向冲突怎么解？",
        a: "两套机制要分开用。嵌套滚动只协商同一轴上的位移，跨方向的冲突要靠方向锁：在 DOWN 之后的前几个 MOVE 里比较横向与纵向的累计位移，超过 slop 且某一方向明显占优时锁定主轴，锁定后直到手势结束都不再切换，避免斜滑时来回抖动。锁定主轴的容器再调用 requestDisallowInterceptTouchEvent 阻止另一方向拦截，或者干脆在 onInterceptTouchEvent 里按锁定结果放行。还要处理边缘情况：系统手势导航会抢占屏幕边缘的横滑，全屏轮播需要在边缘留出安全区。",
        level: "系统",
      },
      {
        q: "如何验证嵌套滚动的手感与正确性？",
        a: "先验正确性：在每一层打印 dx、dy、consumed 与余量，确认总位移等于手指位移、没有重复消费也没有凭空消失；检查到边界时余量确实上报给了父容器。再验手感：构造慢拖、快甩、到顶继续拖、半途反向四条路径，观察吸顶与展开是否跟手、fling 是否连续、有没有回弹突变。指标上看每帧的位移与时间戳，配合 Perfetto 确认没有掉帧；回归时对比同一段脚本在低端机与高端机上的行为，采样率差异会让阈值判定暴露问题。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "嵌套滚动的父子消费顺序是？",
        options: [
          "子容器先滚动，父容器拿余量",
          "父容器在 preScroll 先消费，余量交给子容器",
          "两者同时消费，由系统按面积分配",
          "由布局层级最深的容器优先消费",
        ],
        answer: 1,
        explanation: "协议规定 preScroll 先给父容器，父容器消费量写入 consumed，剩余位移才由子容器滚动。",
      },
      {
        q: "父容器消费了位移但没有写 consumed 数组，会看到什么现象？",
        options: [
          "滚动完全停止",
          "同一段位移被消费两次，滚动速度约为手指的两倍",
          "fling 失效但拖拽正常",
          "父容器会收到 CANCEL",
        ],
        answer: 1,
        explanation: "子容器按未扣除的原始位移滚动，与父容器的消费叠加，表现为位移被重复消费。",
      },
      {
        q: "手指抬起后惯性阶段父容器完全没有响应，最可能的原因是？",
        options: [
          "没有实现 onNestedPreFling 与 dispatchNestedFling",
          "startNestedScroll 返回了 true",
          "子容器没有调用 stopNestedScroll",
          "父容器没有重写 onMeasure",
        ],
        answer: 0,
        explanation: "fling 走 preFling 与 fling 两条专用回调，未实现时父容器收不到惯性信息，状态不会随惯性更新。",
      },
    ],
  },
  {
    id: "recycler-payload",
    domainId: "android-app",
    module: "组件与状态",
    title: "RecyclerView 局部刷新与 payload",
    subtitle: "notifyItemChanged 的第二个参数决定重绑的粒度，用错就会让整项闪一下。",
    minutes: 36,
    difficulty: 2,
    tags: ["RecyclerView", "payload", "DiffUtil", "ItemAnimator", "局部刷新"],
    keyPoints: [
      "notifyItemChanged 带 payload 时走部分绑定，不带 payload 或载荷为空会退化为整项重绑",
      "三参数 onBindViewHolder 只拿到本次变更的载荷，默认实现会转调两参数版本",
      "payload 要与 DiffUtil 的 areContentsTheSame 和 getChangePayload 配合，差异计算与局部刷新才一致",
      "局部刷新不等于不闪，ItemAnimator 仍会对变更项播放动画，需要按场景关闭或替换",
      "payload 只应携带变更类型或少量差异字段，携带整份数据会让复用与判等双双失效",
    ],
    sections: [
      {
        type: "p",
        text: "RecyclerView 的刷新 API 有三档粒度：整表失效、范围失效、单次变更。notifyDataSetChanged 会让所有 ViewHolder 重新绑定，动画与位置信息全部失效，通常只在数据源整体替换时使用。notifyItemChanged(position) 触发一次变更通知，走两参数的 onBindViewHolder，等于整项重绑。带 payload 的重载把变了什么告诉适配器，RecyclerView 在绑定时调用三参数版本，payloads 里就是这次变更携带的载荷。三档粒度对应三种成本，选错档位的代价不是多跑几行代码，而是整项闪烁、动画错乱、甚至滚动位置跳动。选择粒度时要同时看正确性与成本：能局部绑定就不要整项重绑，但局部绑定必须自己保证字段一致，否则省下的时间会以错位的形式还回来。另一个边界是可视区域：屏幕外的条目不会绑定，滚动进视野时才应用载荷，因此载荷必须能独立表达状态，不能依赖一次性的上下文。",
      },
      {
        type: "h",
        text: "三种刷新语义与绑定路径",
      },
      {
        type: "p",
        text: "payload 与 ViewHolder 复用是两件独立的事。复用发生在滚动时，绑定发生在数据变化时；一次带 payload 的绑定不会重置 ViewHolder 里载荷未覆盖的字段，这正是局部刷新的收益，也是错位的来源。如果某个字段只在整项绑定时被写入，局部刷新后它保留的是上一个条目留下的值。判断是否需要处理空载荷、是否要在分支里补齐所有状态，取决于 ViewHolder 是否被复用到了别的条目上。安全的做法是让局部绑定方法显式设置它负责的每一个控件，而不是假设其余字段仍然正确。一个实用的约定是把整项绑定拆成若干局部绑定方法的组合，局部路径调用其中几个，整项路径全部调用，字段覆盖关系就变成显式的，评审时也容易确认。还有一个实践细节：载荷常量应是稳定值，跨版本兼容时未知值要能安全降级。",
      },
      {
        type: "code",
        title: "载荷驱动的最小重绑",
        language: "kotlin",
        code: "class MessageAdapter : ListAdapter<Message, MessageHolder>(DIFF) {\n\n    override fun onBindViewHolder(holder: MessageHolder, position: Int) {\n        holder.bindAll(getItem(position))\n    }\n\n    override fun onBindViewHolder(holder: MessageHolder, position: Int, payloads: List<Any>) {\n        if (payloads.isEmpty()) {\n            onBindViewHolder(holder, position) // 默认实现就是转调两参版本\n            return\n        }\n        val item = getItem(position)\n        for (payload in payloads) {\n            when (payload) {\n                PAYLOAD_READ -> holder.bindReadState(item)\n                PAYLOAD_TIME -> holder.bindTime(item)\n                else -> holder.bindAll(item)\n            }\n        }\n    }\n\n    companion object {\n        const val PAYLOAD_READ = \"read\"\n        const val PAYLOAD_TIME = \"time\"\n\n        private val DIFF = object : DiffUtil.ItemCallback<Message>() {\n            override fun areItemsTheSame(a: Message, b: Message) = a.id == b.id\n            override fun areContentsTheSame(a: Message, b: Message) = a == b\n            override fun getChangePayload(a: Message, b: Message): Any? = when {\n                a.read != b.read -> PAYLOAD_READ\n                a.sentAt != b.sentAt -> PAYLOAD_TIME\n                else -> null\n            }\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "这段代码里，onBindViewHolder 的三参数版本先把空载荷交给两参数版本，再按载荷类型只更新对应控件。之所以要显式处理空载荷，是因为接口的默认实现就是转调两参数版本；重写之后如果忘了这一步，无载荷的变更会变成什么都没做，界面停在旧数据上。之所以要提供 else 分支，是因为载荷可能是旧版本派发的、也可能是组合出来的，遇到未知类型时整项重绑比猜字段更安全。载荷的取值应当是稳定的常量，用对象引用做载荷会让判等与跨进程恢复都变得不可靠。还要注意载荷的派发次数：一次列表更新可能对同一条目产生多次变更通知，RecyclerView 会合并成一次绑定并给出载荷列表，因此分支必须能处理多个载荷同时到达。",
      },
      {
        type: "h",
        text: "DiffUtil 与载荷的配合",
      },
      {
        type: "table",
        headers: ["刷新方式", "绑定路径", "动画"],
        rows: [
          ["notifyDataSetChanged", "全量重绑，动画失效", "无动画"],
          ["notifyItemChanged(pos)", "两参数版本，整项重绑", "CHANGE 动画"],
          ["notifyItemChanged(pos, payload)", "三参数版本，部分绑定", "仍可能播放 CHANGE 动画"],
          ["DiffUtil 局部派发", "按载荷决定走哪条路径", "按差异播放插入、移动、变更"],
          ["ListAdapter 提交新列表", "后台算差异，主线程应用", "同上"],
        ],
      },
      {
        type: "p",
        text: "DiffUtil 负责算出最小变更集，getChangePayload 决定每条变更带不带载荷。areItemsTheSame 为 false 视为删除加插入，areContentsTheSame 为 false 视为同一项的变更；此时若 getChangePayload 返回非空，列表就带着载荷派发变更，返回 null 则退化为无载荷的整项刷新。ListAdapter 内部用 AsyncListDiffer 在后台线程计算差异，主线程只应用结果，因此提交新列表不会阻塞 UI，但要注意它依赖数据类的 equals，字段漏进 equals 会让差异计算误判。载荷本身要能表达差异的类别，只给一个布尔值等于让适配器猜。DiffUtil 的成本也要评估：它按 O(N+D²) 计算差异，列表规模大且变化分散时开销可观，通常配合分页与局部提交，而不是每次全量比较。分页加载时建议用区间变更提交新增数据，配合差异计算识别插入位置，避免整表重算。",
      },
      {
        type: "h",
        text: "动画、复用与错位",
      },
      {
        type: "p",
        text: "局部刷新之后仍然可能看到闪烁，原因通常不在绑定而在 ItemAnimator。默认的 DefaultItemAnimator 对变更项会执行淡入淡出或位移，即使只改了一个时间戳也会让整项闪一次。内容变化频繁的列表可以按 viewType 关闭这类动画，或者换成只做位移的动画实现。另一个来源是稳定 id：没有 setHasStableIds 时，动画与位置恢复都依赖位置，插入与删除之后容易错位，表现为刷新的内容和预期不一致。数据量大、变更频繁时还要避免在 onBindViewHolder 里做测量或图片解码，这些工作会把绑定时间推高，表现为滑动掉帧而不是闪烁。还有一类闪烁来自图片：重绑时异步图片被重置成默认灰底，即使数据没变也会闪，做法是让图片库按稳定 key 命中缓存，并在绑定时避免清空已加载的图。如果列表项内部还有子列表，局部刷新只到最外层条目，内层需要各自维护差异与动画。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "payload 不要携带整份数据",
        text: "把整个对象塞进 payload，等于每次变更都做一次全量拷贝与比较，还容易在 ViewHolder 复用时读到过期内容。载荷只应携带变更类型或少量差异字段，复杂数据让适配器按 id 回查。判断标准很直接：载荷是否被用在条件分支里，如果只是原样透传给绑定方法，那它就没有存在的必要。载荷设计得好不好，看适配器的分支是否稳定：分支数量应随字段缓慢增长，而不是每加一个字段就多一条分支。",
      },
      {
        type: "list",
        items: [
          "整表替换用 notifyDataSetChanged，单条变更用带 payload 的重载",
          "重写三参数 onBindViewHolder 时自己处理空载荷列表",
          "DiffUtil 的 areItemsTheSame 判身份，areContentsTheSame 判内容",
          "getChangePayload 返回 null 会退化为无载荷的整项刷新",
          "内容频繁变化时按场景关闭变更动画，并启用稳定 id",
          "一次更新可能合并多个载荷，分支要能全部处理",
          "屏幕外条目不绑定，载荷要能独立表达状态",
        ],
      },
    ],
    interview: [
      {
        q: "notifyItemChanged 带 payload 与不带 payload 的实现差异是什么？",
        a: "不带 payload 时，RecyclerView 走两参数的 onBindViewHolder，等价于整项重绑，所有字段重新赋值，ItemAnimator 播放变更动画。带 payload 时，载荷被放进 ViewHolder 的变更信息里，绑定时调用三参数版本，payloads 列表就是这次变更携带的载荷；适配器可以只更新受影响的控件。差异不仅仅是性能：局部绑定不重置其他字段，所以字段之间的状态保留是收益也是风险，需要适配器自己保证一致性。另外载荷只是提示，RecyclerView 不会校验它是否与真实数据一致，写错载荷就是直接写错界面。",
        level: "高频",
      },
      {
        q: "重写三参数 onBindViewHolder 之后，为什么有些条目变成空白？",
        a: "因为三参数版本的默认实现是转调两参数版本，重写之后这个兜底就没有了。当变更不带载荷、或者载荷列表为空时，如果没有显式调用两参数版本，方法体什么都不做，条目就停在 ViewHolder 被复用时的旧状态，看起来像空白或错位。修复是在方法开头判断载荷为空并转调整项绑定，同时为未知载荷准备 else 分支。这类问题在滚动之后更明显，因为 ViewHolder 复用会把别的条目的内容带过来。",
        level: "高频",
      },
      {
        q: "DiffUtil 的 areContentsTheSame 与 getChangePayload 是什么关系？",
        a: "areContentsTheSame 决定这条变更是否被派发：返回 true 表示内容相同，不通知；返回 false 表示同一项内容变了，派发一次变更。getChangePayload 只在内容不同时被调用，用来给这条变更附带载荷；返回非空则带载荷派发，返回 null 则退化为无载荷的整项刷新。两者的一致性很重要：如果 areContentsTheSame 依赖的字段比 getChangePayload 覆盖的字段多，就会出现载荷没有描述到的变化，局部绑定漏更新。最稳妥的做法是让 getChangePayload 的判定条件覆盖 areContentsTheSame 认为不同的所有字段。",
        level: "进阶",
      },
      {
        q: "局部刷新了，界面还是会闪一下，问题出在哪？",
        a: "先排除动画。DefaultItemAnimator 对变更项默认做淡入淡出，即使只改了一个角标也会闪；可以按 viewType 换成只做位移的动画或直接关掉变更动画。再排除布局。局部绑定如果改变了控件高度或可见性，会触发一次重新布局，视觉上同样是一次跳动。最后排除图片。异步加载的图片在重绑时被重置成默认灰底，闪的是图片而不是文字。定位方法是临时关掉 ItemAnimator 再看是否还有闪烁，能快速区分是动画还是真实的内容变化。",
        level: "进阶",
      },
      {
        q: "为什么载荷不宜携带整个对象？",
        a: "三个原因。其一，载荷会在适配器与列表之间传递并可能被暂存，携带整份数据等于每次变更都做一次拷贝，大列表上是可观的开销。其二，载荷不参与判等，两个内容相同的对象作为载荷不会被认为是同一个，DiffUtil 的批量合并会失效。其三，对象可能被后续修改，绑定读到的字段与派发时不一致，表现为刷新出错误内容。正确做法是载荷只放变更类型或少量不可变字段，需要完整数据时按 id 从数据源回查，保证读到的是当前版本。",
        level: "系统",
      },
      {
        q: "如何衡量一次局部刷新优化的效果？",
        a: "分三层看。绑定层统计 onBindViewHolder 的调用次数与每次耗时，确认带载荷的变更只走了局部绑定；布局层用 Perfetto 看是否还有多余的 measure 与 layout，局部绑定若改变了尺寸就会引入布局；帧层用 gfxinfo 的 framestats 看掉帧率与 90 分位帧时间，对比优化前后同一条滚动路径。还要验证正确性：连续快速更新同一批条目，检查最终界面与数据源一致，没有残留旧值。只测帧率不测一致性，很容易把漏更新误判成优化成功。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "调用 notifyItemChanged(position, payload) 之后，绑定走哪条路径？",
        options: [
          "两参数 onBindViewHolder，整项重绑",
          "三参数 onBindViewHolder，payloads 为本次载荷",
          "不重新绑定，只播放动画",
          "onCreateViewHolder 重新创建 ViewHolder",
        ],
        answer: 1,
        explanation: "带载荷的变更走三参数版本，载荷列表即本次变更携带的内容；重写时要自己处理空列表的情况。",
      },
      {
        q: "DiffUtil 的 getChangePayload 返回 null 意味着？",
        options: [
          "该条目被删除",
          "内容相同，不派发变更",
          "内容不同但没有载荷，退化为整项刷新",
          "DiffUtil 计算失败，需要回退到 notifyDataSetChanged",
        ],
        answer: 2,
        explanation: "areContentsTheSame 为 false 才会调用 getChangePayload，返回 null 表示内容变了但没带载荷，按无载荷变更处理。",
      },
      {
        q: "局部刷新后条目内容错位，最可能的原因是？",
        options: [
          "payload 太大导致 Binder 超限",
          "局部绑定没有覆盖所有字段，复用时残留了上一条目的值",
          "没有调用 setHasFixedSize",
          "ItemAnimator 的时长设置过短",
        ],
        answer: 1,
        explanation: "局部绑定只更新载荷覆盖的控件，其余字段保留复用时的值，需要在局部方法里显式设置它负责的每个控件。",
      },
    ],
  },
  {
    id: "compose-layout",
    domainId: "android-app",
    module: "组件与状态",
    title: "Compose 布局：测量、放置与约束",
    subtitle: "Compose 只测量一次，父节点先给约束，子节点再决定尺寸，读 State 的时机决定代价。",
    minutes: 44,
    difficulty: 3,
    tags: ["Compose", "Layout", "Constraints", "SubcomposeLayout", "IntrinsicSize"],
    keyPoints: [
      "布局分测量与放置两步，父节点把 Constraints 传给子节点，子节点自行决定尺寸",
      "在布局阶段读 State 只触发重测量与重放置，在组合阶段读才会触发重组",
      "默认测量不可回溯，子元素数量或内容依赖测量结果时必须用 SubcomposeLayout",
      "Modifier.layout 用于单个元素的测量改写，Layout 可组合项负责多个子元素的统一测量与放置",
      "IntrinsicSize 会引入额外的预测量，深层嵌套或列表项里滥用会让布局成本翻倍",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 的布局阶段只有两步：测量与放置。父节点创建 Constraints，里面是最小与最大宽高，调用子节点的 measure，子节点返回一个 Placeable，随后父节点在 layout 块里决定每个子节点的位置。与 View 体系不同，Compose 默认只测量一次，父节点无法在子节点测量之后再修改约束，因此约束必须在测量之前就能确定。测量结果与放置位置都会被记录进 LayoutNode，任何影响它们的 State 读取都会被布局阶段观察到。这套模型比 View 的两次测量简单，代价是失去了回溯能力，需要回溯时得显式换成可回溯的容器。这也决定了 Compose 的布局成本模型：主要开销来自测量次数与约束变化的频率，而不是视图层级的深度，优化方向因此和 View 体系不同。理解这一点之后，很多看起来像性能问题的现象其实是用错了阶段：该在测量阶段做的事被放到组合阶段，或者反过来。",
      },
      {
        type: "h",
        text: "约束、测量与两阶段",
      },
      {
        type: "p",
        text: "关键的性能杠杆在于读取 State 的时机。在组合函数体里读 State，值变化会触发重组；在 measure 或 layout 块里读，值变化只会让这一层重新测量或重新放置，跳过了组合与差异计算。Modifier.offset 的 lambda 版本与 Modifier.graphicsLayer 的 lambda 都在布局或绘制阶段执行，因此用 lambda 版本做位移动画，比在组合期计算偏移量便宜得多。这就是动画库在内部采用的策略：动画帧只改布局或绘制参数，不重建组合。判断自己是否写对了，看动画期间是否发生重组即可。更细的一点是放置也能独立触发：改变 Modifier.offset 的像素值只影响放置位置，连测量都可以跳过，这是成本最低的一档变化。约束的最小值与最大值可以相等，此时子元素没有选择空间，测量结果就是固定值。",
      },
      {
        type: "code",
        title: "自定义流式布局的测量与放置",
        language: "kotlin",
        code: "@Composable\nfun FlowRow(modifier: Modifier = Modifier, content: @Composable () -> Unit) {\n    Layout(content = content, modifier = modifier) { measurables, constraints ->\n        // 实际代码要处理 maxWidth 为 Infinity 的情况（例如放在可滚动容器里）\n        val maxWidth = constraints.maxWidth\n        val placeables = measurables.map { it.measure(Constraints(maxWidth = maxWidth)) }\n\n        var rowWidth = 0\n        var rowHeight = 0\n        var totalHeight = 0\n        val offsets = placeables.map { placeable ->\n            if (rowWidth + placeable.width > maxWidth) {\n                totalHeight += rowHeight\n                rowWidth = 0\n                rowHeight = 0\n            }\n            val offset = IntOffset(rowWidth, totalHeight)\n            rowWidth += placeable.width\n            rowHeight = maxOf(rowHeight, placeable.height)\n            offset\n        }\n\n        val height = (totalHeight + rowHeight)\n            .coerceIn(constraints.minHeight, constraints.maxHeight)\n        layout(maxWidth, height) {\n            placeables.forEachIndexed { index, placeable ->\n                placeable.place(offsets[index])\n            }\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "这段代码体现了 Compose 布局的两个约束。其一，测量阶段就必须决定所有子元素的尺寸，因此换行位置在测量时算出来，放置阶段只是按算好的偏移量摆放，不能在放置时再改尺寸。其二，layout 返回的尺寸必须落在父节点给的 Constraints 之内，coerceIn 是必要的保护，越界的尺寸会被系统直接抛异常或截断。视图体系里常见的先测量、发现放不下再改约束的写法，在这里行不通；需要这种能力时要换 SubcomposeLayout，把子元素的组合推迟到测量阶段。还有一个隐含约束：measurePolicy 是普通 lambda，里面不能调用可组合函数，任何需要组合的内容都要通过 SubcomposeLayout 的槽位提前声明。",
      },
      {
        type: "h",
        text: "自定义布局与 Subcompose",
      },
      {
        type: "table",
        headers: ["需求", "方案", "成本"],
        rows: [
          ["固定几个子元素，统一测量与摆放", "Layout 加 measurePolicy", "一次测量，开销最低"],
          ["单个元素的测量改写", "Modifier.layout", "包裹单节点，开销很小"],
          ["子元素数量或内容依赖测量结果", "SubcomposeLayout", "每个槽位一次子组合与差异计算"],
          ["按父约束切换不同的子组合", "BoxWithConstraints", "组合期读约束，约束变化会重组"],
          ["按可用宽度决定列数", "SubcomposeLayout 或预先算好的分组", "避免在组合期读约束"],
        ],
      },
      {
        type: "p",
        text: "自定义布局有两条路。Modifier.layout 是一次测量加一次放置，作用在单个元素上，适合只想调整自身尺寸而不影响兄弟节点的需求；Layout 可组合项接收多个子元素，由 measurePolicy 统一测量与放置，适合流式布局、九宫格这类需要知道兄弟尺寸的场景。SubcomposeLayout 解决的是另一类问题：子元素的数量或内容依赖测量结果，比如按可用宽度决定列数、或者列表项要先知道高度再决定是否显示摘要。它的代价是子组合发生在测量阶段，每个槽位都要单独组合与差异计算，滥用会让首帧明显变慢，因此槽位数量必须可控。判断是否该用 Subcompose 的标准是回溯是否必需：如果列数能由外部传入的宽度阈值算出来，就不该把决策推迟到测量阶段，那会让每次约束变化都触发一次子组合。槽位里如果再读会变的状态，测量与组合会互相触发，形成难以定位的循环。",
      },
      {
        type: "h",
        text: "IntrinsicSize 与测量成本",
      },
      {
        type: "p",
        text: "IntrinsicSize 提供的是如果不受约束、这个元素自然需要多大的答案，常用于 Row 里让分隔线等高，或让并排的两张卡片等高。它不是免费的：取固有尺寸需要一次额外的预测量，嵌套使用时成本会相乘。Compose 提供了 Modifier.height(IntrinsicSize.Min) 这类便捷写法，但在深层嵌套或列表项里大量使用时，测量次数会从一次变成两次甚至更多。判断标准是这个等高是否真的必要，能否用固定高度、weight 或统一的尺寸规格替代。性能回归时如果发现某一段的测量次数异常，先查固有尺寸的使用位置。另一个容易忽略的成本是固有尺寸与权重的叠加：同时使用 weight 与 IntrinsicSize 时，测量顺序会让部分子元素被测量多次，稳妥做法是先确定固定尺寸再分配剩余空间。固有尺寸在文本场景下尤其昂贵，自然宽度需要完整排版才能得到。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "在组合期读约束会触发重组",
        text: "BoxWithConstraints 在组合阶段把 Constraints 暴露成值，约束变化（旋转、分屏、键盘弹出）会触发重组而不是单纯的重新测量，代价明显高于布局期读取。只在确实需要按尺寸切换布局结构时使用它；纯粹想按宽度调整间距或字号，用 Modifier.layout 或 Layout 在测量阶段处理更便宜。如果确实需要按尺寸切换结构，把 BoxWithConstraints 的作用域压到最小，不要让整页都处在它下面。把约束读取限制在最小范围，是这类场景的基本纪律。",
      },
      {
        type: "list",
        items: [
          "父节点决定约束，子节点决定尺寸，默认只测量一次",
          "布局阶段读 State 触发重测量，组合阶段读触发重组",
          "单元素测量改写用 Modifier.layout，多子元素用 Layout",
          "子元素依赖测量结果时用 SubcomposeLayout，并控制槽位数量",
          "IntrinsicSize 会带来额外预测量，深层嵌套时谨慎使用",
          "measurePolicy 是普通 lambda，不能在里面调用可组合函数",
          "约束的最小与最大可以相等，此时尺寸是固定值",
        ],
      },
    ],
    interview: [
      {
        q: "Compose 的布局为什么只需要一次测量？代价是什么？",
        a: "因为约束在测量之前就已经由父节点确定，子节点只需要在给定的 Constraints 范围内决定自己的尺寸，不存在先测量再根据结果修改约束的回路，所以一次测量足够。代价是失去了 View 体系里的回溯能力：父节点不能在看到子节点的测量结果之后重新给一个不同的约束。需要这种能力时必须显式换成 SubcomposeLayout，把子元素的组合推迟到测量阶段再决定。理解这一点，就能解释为什么很多在 View 里很自然的写法在 Compose 里要用不同的组合结构来表达。",
        level: "高频",
      },
      {
        q: "在 measure 块里读 State 和在组合函数体里读有什么不同？",
        a: "组合阶段读 State 会被注册为组合的依赖，值变化触发重组，走一遍组合、差异计算与可能的重新测量。布局阶段读 State 会被注册为布局的依赖，值变化只需要重新测量或重新放置，跳过了组合与差异计算，成本低一个层级。因此滚动、拖拽、动画这类高频变化最好放在布局或绘制阶段读取，比如用 Modifier.offset 的 lambda 版本。代价是这类改动不会触发重组，依赖组合结果的逻辑不会更新，需要自己保证读到的数据足以完成布局。",
        level: "高频",
      },
      {
        q: "SubcomposeLayout 与普通 Layout 的本质区别？什么时候必须用它？",
        a: "普通 Layout 的子元素在组合阶段就已经确定，measurePolicy 只负责测量与放置。SubcomposeLayout 把子元素的组合推迟到测量阶段，可以按当时的约束决定组合哪些内容、组合多少个。必须用的场景是子元素的内容或数量依赖测量结果，比如按可用宽度决定列数、按剩余高度决定是否显示摘要、列表项按测量结果决定是否展开。代价是每个槽位都要独立组合与差异计算，且不能像普通布局那样在组合期做整体优化，槽位数量多时首帧会明显变慢。能预先算出来的分组，就不要用 Subcompose。",
        level: "进阶",
      },
      {
        q: "IntrinsicSize 为什么可能让布局变慢？",
        a: "固有尺寸回答的是不受约束时元素自然需要多大，要得到这个答案必须额外测量一次，因此使用 IntrinsicSize 的地方测量次数至少翻倍。嵌套使用时每一层都可能再触发一次预测量，成本相乘。常见于等高卡片、分隔线等高、以及表格类布局。优化的方向是能用固定尺寸或权重表达的，就不要用固有尺寸；确实需要的，尽量把 IntrinsicSize 放在结构较浅的位置，避免在列表项里对整棵子树取固有尺寸。用布局检查器看测量次数，能直接确认是否引入了额外测量。",
        level: "进阶",
      },
      {
        q: "BoxWithConstraints 会带来什么代价？",
        a: "它在组合阶段把 Constraints 转成可读的值，因此约束变化会被当作组合依赖，触发重组而不是单纯的重测量。旋转、分屏、键盘弹出、折叠屏展开都会改变约束，用 BoxWithConstraints 包裹的内容会走完整条重组路径。另一个代价是它把测量提前到组合，破坏了先组合后测量的顺序，内部实现的复杂度更高。如果只是想按宽度调整间距、字号或行数，用 Layout 或 Modifier.layout 在测量阶段处理即可，不需要把约束暴露到组合期。",
        level: "系统",
      },
      {
        q: "如何定位一次 Compose 布局的性能问题？",
        a: "先分阶段。用布局检查器看重组次数与测量次数，重组多说明状态读取位置太靠上，测量多说明有固有尺寸或频繁的约束变化。再用编译器指标报告看哪些可组合项是可跳过的，不能跳过的通常是参数不稳定或读取了会变的状态。最后用系统跟踪看 measure 与 layout 的耗时占比，确认瓶颈在布局而不是绘制或组合。定位顺序很重要：先确认是组合、布局还是绘制，再决定是挪状态读取位置、加 key、还是换布局结构，盲目加 remember 只会掩盖问题。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在 Layout 的 measure 块里读取一个会变化的 State，值变化时会触发？",
        options: [
          "重组、重测量、重绘制全部发生",
          "只重新测量与放置，不重组",
          "只重绘，不测量",
          "什么都不会发生，布局阶段读 State 无效",
        ],
        answer: 1,
        explanation: "布局阶段读取会被注册为布局依赖，值变化只需要重新测量与放置，跳过组合与差异计算。",
      },
      {
        q: "子元素数量需要根据可用宽度决定时，应选择？",
        options: [
          "普通 Layout，在 measure 里动态增删子元素",
          "SubcomposeLayout，把子组合推迟到测量阶段",
          "BoxWithConstraints 配合在组合期读约束",
          "给每个子元素加 weight 自动分配",
        ],
        answer: 1,
        explanation: "普通 Layout 的子元素在组合期已确定，无法按测量结果增删；SubcomposeLayout 正是为此设计，代价是每个槽位一次子组合。",
      },
      {
        q: "Modifier.height(IntrinsicSize.Min) 的主要成本是？",
        options: [
          "会触发一次重组",
          "需要额外的预测量，嵌套时成本相乘",
          "会把布局降级为软件渲染",
          "会导致子元素无法复用",
        ],
        answer: 1,
        explanation: "固有尺寸需要通过额外测量得到，嵌套使用时每一层都可能再触发预测量，成本随之上升。",
      },
    ],
  },
  {
    id: "compose-side-effects",
    domainId: "android-app",
    module: "组件与状态",
    title: "Compose 副作用：生命周期、Key 与清理",
    subtitle: "副作用是组合之外的世界，进入与退出都必须有明确的边界和清理路径。",
    minutes: 42,
    difficulty: 3,
    tags: ["LaunchedEffect", "DisposableEffect", "rememberUpdatedState", "snapshotFlow", "SideEffect"],
    keyPoints: [
      "LaunchedEffect 在进入组合时启动协程，key 变化会取消旧协程并重启，离开组合时取消",
      "DisposableEffect 的 onDispose 必须与注册动作成对，监听器、回调与订阅都在其中释放",
      "SideEffect 每次成功重组后执行且没有清理阶段，只适合把状态同步给非 Compose 对象",
      "rememberUpdatedState 让长生命周期副作用读到最新值，避免捕获旧 lambda 导致行为滞后",
      "snapshotFlow 把状态读取转成流，配合 distinctUntilChanged 才能在协程里安全观察状态",
    ],
    sections: [
      {
        type: "p",
        text: "副作用是相对组合而言的：组合函数应当是纯的，只描述界面；凡是写数据库、注册监听、启动协程、调用系统 API 的动作都发生在组合之外。Compose 提供了几个带明确边界的入口。LaunchedEffect 在进入组合时启动一个与组合作用域绑定的协程，key 变化时取消旧协程再启动新的，离开组合时取消。DisposableEffect 用于对称的注册与释放，它要求你写 onDispose。SideEffect 在每次重组成功之后同步执行，没有清理阶段，因此只适合把状态推给外部对象这类短小动作。选错入口的后果不是编译错误，而是难以复现的泄漏与重复执行。还有一个常被忽略的入口是 rememberCoroutineScope：它返回与组合绑定的作用域，适合在点击回调里启动一次性工作，离开组合时会取消，但不随参数变化重启，这一点与 LaunchedEffect 不同。取消是协作式的：协程里如果有阻塞调用，取消不会立刻生效，副作用看起来仍在运行，需要把阻塞调用换成可取消的挂起函数。",
      },
      {
        type: "h",
        text: "三种作用域：组合、协程与清理",
      },
      {
        type: "p",
        text: "Key 的选择决定了副作用的生命周期。LaunchedEffect(Unit) 只在首次进入组合时启动一次，之后即使参数变化也不会重启，容易读到过期值；LaunchedEffect(id) 在 id 变化时取消重启，适合按 id 重新拉数据。DisposableEffect 同理，key 不包含变化的依赖时，onDispose 与注册都不会重新执行，监听器仍指向旧对象，典型表现是换了页面还在收到上一个页面的回调。判断标准很简单：这个副作用依赖哪些会变化的值，就把它们放进 key，而不是图省事写 Unit。代价是 key 变化会带来一次取消与重建，频繁变化的 key 要评估重建成本。还要注意 key 的数量：多个 key 会依次比较，任何一个变化都触发重启，因此不要把整个状态对象放进 key，除非确实希望它一变就重来。",
      },
      {
        type: "code",
        title: "副作用与清理成对出现",
        language: "kotlin",
        code: "@Composable\nfun PlayerScreen(player: Player) {\n    val lifecycleOwner = LocalLifecycleOwner.current\n    val latestPlayer by rememberUpdatedState(player)\n    var position by remember { mutableStateOf(0L) }\n\n    // key 为 player：换播放器时取消旧的收集协程，再启动新的\n    LaunchedEffect(player) {\n        snapshotFlow { latestPlayer.currentPosition }\n            .distinctUntilChanged()\n            .collect { position = it }\n    }\n\n    DisposableEffect(lifecycleOwner) {\n        val observer = LifecycleEventObserver { _, event ->\n            if (event == Lifecycle.Event.ON_STOP) latestPlayer.pause()\n        }\n        lifecycleOwner.lifecycle.addObserver(observer)\n        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }\n    }\n\n    // 每次重组后同步给外部对象，不能在这里做耗时工作\n    SideEffect { analytics.setPlaybackPosition(position) }\n}",
      },
      {
        type: "p",
        text: "这段代码里三种副作用各司其职。LaunchedEffect 负责长时间运行的收集，key 是 player，换播放器就重启。DisposableEffect 负责注册与释放生命周期观察者，onDispose 里做对称的移除，这是它存在的全部意义。SideEffect 负责把当前进度推给埋点对象，它每次重组都会执行，所以动作必须足够轻。注意 latestPlayer 通过 rememberUpdatedState 读取，如果直接闭包捕获 player，观察者会一直用首次组合时的实例，播放器换了还在暂停旧的。副作用的正确性往往取决于这类细节，而不是 API 选得对不对。副作用之间的顺序也值得注意：同一层里的执行顺序按声明顺序，依赖彼此结果时应当显式合并成一个副作用。一个可复用的检查方式是把每个副作用对应到资源生命周期，问它随组合、随参数还是随事件，答案决定了该用哪个入口。",
      },
      {
        type: "h",
        text: "读到最新值：rememberUpdatedState 与 derivedStateOf",
      },
      {
        type: "table",
        headers: ["入口", "进入时机", "退出时机"],
        rows: [
          ["LaunchedEffect", "进入组合时启动协程", "离开组合或 key 变化时取消"],
          ["DisposableEffect", "进入组合时执行注册", "onDispose 中成对释放"],
          ["SideEffect", "每次成功重组之后", "没有清理阶段"],
          ["rememberUpdatedState", "随组合更新引用", "不重启副作用"],
          ["snapshotFlow", "被收集时开始观察", "收集协程取消时结束"],
        ],
      },
      {
        type: "p",
        text: "长生命周期的副作用最容易犯的错是捕获旧值。LaunchedEffect(Unit) 启动的协程不会因为 lambda 变化而重启，它会一直持有首次组合时的引用；如果 lambda 里用到了最新的回调或状态，行为就会滞后。rememberUpdatedState 把值放进一个由 Compose 管理的容器，副作用通过容器读取，始终拿到最新值，而副作用本身不必重启。另一个来源是 derivedStateOf：它把多个 State 派生为一个，只有当派生结果真的变化时才通知下游，适合避免输入没变但每次重组都触发副作用的抖动。两者都在减少不必要的重启，方向一致。区别在作用范围：rememberUpdatedState 影响副作用读到的值，derivedStateOf 影响下游是否被通知，前者解决陈旧，后者解决抖动。两者都不改变副作用的重启时机，因此不能替代 key 的设计。",
      },
      {
        type: "h",
        text: "snapshotFlow 与常见错误",
      },
      {
        type: "p",
        text: "snapshotFlow 把一段读取快照状态的代码变成一个冷流：每次被读取的状态变化都会尝试发射，只有值真的不同才会向下游发送，因此搭配 distinctUntilChanged 更稳妥。它解决的是在协程里观察 Compose 状态的问题：直接循环读取 State 既不会感知变化，也无法正确取消。使用时要注意它必须在协程作用域里收集，通常包在 LaunchedEffect 里；如果观察的是列表或对象，判等语义由 equals 决定，可变对象需要先映射成不可变的值再比较。另一个常见错误是在组合函数体里直接调用 launch 或注册监听，那会在每次重组时重复执行且没有取消路径。如果确实需要一次性初始化，用 remember 包住并在内部判断，或者放进 ViewModel 的构造过程，不要让副作用混进组合逻辑。判断标准是这段逻辑是否会在组合被丢弃时需要回滚，需要回滚就必须有清理路径。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要在组合函数体里启动协程",
        text: "在组合期间调用 launch、注册监听或写日志，会在每次重组时重复执行，而且没有取消路径。这类动作要么放进 LaunchedEffect 或 DisposableEffect，要么用 rememberCoroutineScope 在事件回调里启动，让生命周期由组合或调用点明确管理。记住一个判断：这段代码如果在一次会话里应该只发生一次，它就不该直接写在组合函数体里。同理，带副作用的表达式也不要写在参数位置，参数在每次重组时都会重新求值。",
      },
      {
        type: "list",
        items: [
          "组合函数保持纯，IO 与注册放进副作用",
          "LaunchedEffect 的 key 要包含所有会变化的依赖",
          "DisposableEffect 的注册与释放必须成对",
          "长生命周期副作用用 rememberUpdatedState 读最新值",
          "观察状态用 snapshotFlow，并在协程作用域里收集",
          "副作用入口按资源生命周期选择，而不是按顺手程度",
          "取消是协作式的，阻塞调用要换成可取消的挂起函数",
        ],
      },
    ],
    interview: [
      {
        q: "LaunchedEffect 的 key 怎么选？写 Unit 有什么风险？",
        a: "key 应当包含这个副作用依赖的、会变化的值，比如要按 id 拉数据的 id、要重新订阅的数据源对象。key 变化时 Compose 会取消旧协程再启动新的，因此 key 选对了，副作用的生命周期就自动跟随依赖。写 Unit 表示只在首次进入组合时启动一次，之后参数变化不会重启，闭包捕获的仍是首次组合时的值，表现为换了数据但界面没更新。风险在于它不会报错，只会在特定路径下行为滞后。如果确实只想执行一次，应该用 Unit 并配合 rememberUpdatedState 读取最新值。",
        level: "高频",
      },
      {
        q: "DisposableEffect 与 LaunchedEffect 的清理有什么区别？",
        a: "DisposableEffect 的清理写在 onDispose 里，在离开组合或 key 变化时同步执行，适合注册与释放严格对称的资源，比如生命周期观察者、广播接收器、传感器监听。LaunchedEffect 的清理是协程取消，靠的是结构化并发：协程被取消时会执行 finally 与 suspend 函数的取消回调，但不会自动帮你移除监听器这类非协程资源。因此凡是注册了外部回调，都应该用 DisposableEffect；只启动了协程并且协程自己能响应取消的，用 LaunchedEffect 即可。混用会让某类资源没有释放路径。",
        level: "高频",
      },
      {
        q: "为什么长生命周期的副作用需要 rememberUpdatedState？",
        a: "因为副作用的重启由 key 控制，key 不变时它一直持有首次组合时捕获的引用。如果被捕获的是回调或播放器实例，外部已经换了新对象，副作用仍然操作旧的。rememberUpdatedState 把值放进一个 Compose 管理的容器，副作用每次读到的是容器里的最新值，而副作用本身不重启，既避免了重复注册，也保证了行为正确。典型用法是长按监听、延时任务、生命周期观察者里需要访问最新回调的场景。不用它而靠频繁改 key 重启，代价是反复注册与释放，反而更容易出错。",
        level: "进阶",
      },
      {
        q: "SideEffect 适合做什么，不适合做什么？",
        a: "SideEffect 在每次成功重组之后同步执行，没有清理阶段，也不能挂起。适合的是把当前状态推给非 Compose 的对象这类幂等、轻量的动作，比如设置系统栏颜色、更新埋点的当前页面、把状态同步给一个普通回调对象。不适合的是启动协程、注册需要释放的监听、发起网络请求、写数据库，这些要么需要清理路径，要么是耗时操作，会让每次重组都付出代价。判断标准是这段代码在一次重组里是否应该发生，以及它是否需要与注册对称的释放。",
        level: "进阶",
      },
      {
        q: "snapshotFlow 和普通 State 观察有什么不同？",
        a: "snapshotFlow 在协程里读取快照状态，把读取结果当作流的发射值，状态变化时重新读取并在值不同时发射，因此天然解决了直接循环读 State 无法感知变化的问题。它返回冷流，被收集时才建立观察，收集协程取消时观察结束，生命周期由协程管理。普通 State 只能被组合读取或在协程里轮询，前者会把副作用绑到组合上，后者既浪费也无法及时响应。使用时要配合 distinctUntilChanged，并注意判等语义：可变对象需要映射成不可变值再比较，否则每次都会被认为是新值。",
        level: "系统",
      },
      {
        q: "如何验证副作用没有泄漏或重复执行？",
        a: "先做次数断言：在注册与释放处计数，进入并离开页面若干次后，注册次数应等于释放次数，且退出后为未注册状态。再做重复执行检查：让界面发生不相关的重组，确认只该执行一次的副作用没有再次触发，必要时用日志打上组合标识。最后做生命周期交叉验证：旋转、切后台、进程重建、快速来回导航，每种路径下检查协程是否被取消、监听是否被移除。工具上可以用 LeakCanary 看 Activity 或 View 是否被持有，配合严格模式检查主线程的耗时调用。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "LaunchedEffect(Unit) 在什么情况下会重新启动协程？",
        options: [
          "每次重组都会重启",
          "参数变化时重启",
          "只有离开组合后重新进入时才重启",
          "永远不会重启，协程与组合同生命周期",
        ],
        answer: 2,
        explanation: "key 为 Unit 表示不依赖任何变化的值，只有离开组合被取消、重新进入组合时才会再次启动。",
      },
      {
        q: "注册了生命周期观察者却没有移除，应该用哪个入口？",
        options: [
          "SideEffect，每次重组后同步",
          "DisposableEffect，在 onDispose 中成对释放",
          "rememberUpdatedState",
          "LaunchedEffect(Unit) 并在 finally 中移除",
        ],
        answer: 1,
        explanation: "需要注册与释放对称的资源用 DisposableEffect，onDispose 提供确定的清理时机。",
      },
      {
        q: "长生命周期副作用读到过期的回调，最直接的修复是？",
        options: [
          "把 key 改成 Unit",
          "用 rememberUpdatedState 包裹回调并在副作用内读取",
          "把副作用改成 SideEffect",
          "在组合函数体里直接调用回调",
        ],
        answer: 1,
        explanation: "rememberUpdatedState 让副作用始终读到最新值，而不需要为了刷新值去重启副作用。",
      },
    ],
  },
];

// 每个专题 7 个检查：5 个知识点检查覆盖 keyPoints 0—4 与三个章节，
// 2 个综合检查（kind: integration，keyPoint 5 与 6）要求跨章节组合判断。
export const ANDROID_APP_PLUS2_B_CHECKS = {
  "view-drawing": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一次 traversal 中 measure、layout、draw 三段由谁驱动？",
      options: [
        "各个 View 在自己的回调里依次调用",
        "ViewRootImpl 在垂直同步信号后统一驱动",
        "渲染线程负责全部三段",
        "Choreographer 直接调用每个 View 的 onDraw",
      ],
      answer: 1,
      explanation:
        "scheduleTraversals 之后由 Choreographer 回调触发 performTraversals，三段在同一帧内依次执行；View 只提供各自的回调实现。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "列表项为了改一个文字颜色而调用 requestLayout，主要代价是？",
      options: [
        "只多一次重绘，几乎没有成本",
        "沿父链重新测量与布局，可能带动整棵子树",
        "会触发一次 GC",
        "会让 ItemAnimator 失效",
      ],
      answer: 1,
      explanation:
        "颜色不进入测量输入，requestLayout 却让父链打上强制测量标记，整条链重新测量布局，成本远高于 invalidate。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "同一帧内连续调用了三次 invalidate，onDraw 与栅格化分别发生几次？",
      options: [
        "onDraw 三次，栅格化三次",
        "onDraw 一次，栅格化一次",
        "onDraw 三次，栅格化一次",
        "onDraw 一次，栅格化三次",
      ],
      answer: 1,
      explanation:
        "失效请求只在下一帧的 traversal 里合并，脏区取并集，显示列表只录制一次，渲染线程也只执行一次。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "把每帧内容都在变化的区域设为硬件层，最可能的后果是？",
      options: [
        "帧率显著提升，因为跳过了 onDraw",
        "每帧都要重新上传纹理，内存与带宽成本上升",
        "图层会自动降级为软件绘制",
        "脏区传播变快，局部刷新更准",
      ],
      answer: 1,
      explanation:
        "硬件层缓存静态内容才有收益，内容每帧变化意味着每帧重新渲染并上传，反而比直接绘制更贵。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "过度绘制已经达到四层，最优先的优化动作是？",
      options: [
        "删掉与父容器同色的冗余背景层",
        "把所有 View 改写成 Compose",
        "打开硬件加速",
        "降低屏幕刷新率",
      ],
      answer: 0,
      explanation:
        "过度绘制的直接成因是同一块像素被反复填充，删掉不透明且完全被覆盖的背景层是收益最高、风险最低的一步。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "某页滑动时 GPU 渲染模式显示 UI 线程每帧约 3 毫秒、渲染线程约 14 毫秒，过度绘制视图大面积标红。最合理的判断是？",
      options: [
        "UI 线程逻辑过重，应减少 onDraw 中的计算",
        "瓶颈在填充率，应减少重叠背景与不必要的离屏图层",
        "测量次数过多，应改用 ConstraintLayout",
        "渲染线程被 IO 阻塞，应把绘制放到子线程",
      ],
      answer: 1,
      explanation:
        "UI 线程耗时低而渲染线程高，说明录制不是瓶颈；填充率过高会直接推高渲染线程的执行时间，方向是减少重叠绘制与 saveLayer。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "给一个旋转中的加载图标加上硬件层后，外层的滚动列表反而更卡。最可能的原因是？",
      options: [
        "图层阻断了脏区传播，图层内外的重绘与合成被放大",
        "硬件层会禁用垂直同步",
        "加载图标的 onDraw 调用次数翻倍",
        "图层让测量次数增加了一倍",
      ],
      answer: 0,
      explanation:
        "硬件层把子树冻结成纹理，内部失效会触发整层重新渲染，外部失效也无法只更新局部；面积与刷新频率都不受控时，图层会放大每帧成本。",
    },
  ],
  "gesture-detector": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "GestureDetector 区分点击与滑动，主要依据是？",
      options: [
        "收到的 MOVE 事件数量",
        "位移是否超过 touch slop，以及时间窗是否落在点击范围内",
        "同时按下的手指数",
        "View 在布局中的层级深度",
      ],
      answer: 1,
      explanation:
        "判定由位移阈值与时间窗共同决定：超过 slop 转为滑动，未超过且抬起足够快才是点击，长按则看是否超过长按超时。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "onTouchEvent 的 DOWN 分支返回 false 之后，会发生什么？",
      options: [
        "仍会收到 MOVE，只是收不到 UP",
        "整条序列不再派发，点击与滑动都不会触发",
        "会收到 CANCEL 并可以继续处理",
        "只影响长按，点击仍然正常",
      ],
      answer: 1,
      explanation:
        "返回 false 表示不消费这条序列，父容器不会再派发后续事件，因此所有依赖 MOVE 与 UP 的判定都失效。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "同一手势在不同密度设备上灵敏度不一致，首先应检查？",
      options: [
        "是否使用了 ViewConfiguration 的 scaled 值，而不是字面量像素",
        "是否开启了硬件加速",
        "GestureDetector 是否在主线程构造",
        "是否设置了 clickable",
      ],
      answer: 0,
      explanation:
        "阈值与速度上限都由 ViewConfiguration 按密度换算，写死像素会让物理距离随屏幕密度漂移，表现为灵敏度不一致。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "只在 UP 时给 VelocityTracker 喂一个事件再计算速度，结果是？",
      options: [
        "速度偏大，fling 更快",
        "速度为零，fling 不会触发",
        "速度正常但方向相反",
        "computeCurrentVelocity 会抛异常",
      ],
      answer: 1,
      explanation:
        "速度由采样窗口内的位移估算，只有一个点没有位移信息，估计结果为零，惯性自然不触发。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "父容器拦截后子 View 收到 ACTION_CANCEL，正确的处理是？",
      options: [
        "继续等待后续 MOVE 事件",
        "复位按压态与动画，必要时归还 disallowIntercept 标记",
        "重新派发一次 DOWN 让序列重新开始",
        "调用 performClick 补一次点击",
      ],
      answer: 1,
      explanation:
        "CANCEL 表示序列已被接管，不会再来了；不做复位会让视图卡在按下状态，disallowIntercept 也需要还原，否则父容器后续拦截失效。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "贴着屏幕边缘的全屏横向轮播，在系统手势导航机型上经常滑不动。最可能的原因是？",
      options: [
        "GestureDetector 没有实现长按回调",
        "边缘横滑被系统手势接管，应用侧收到 CANCEL",
        "touch slop 设置得过小",
        "没有调用 setClickable(true)",
      ],
      answer: 1,
      explanation:
        "系统手势区域优先于应用，边缘起手的序列会以 CANCEL 结束；需要留出边缘安全区或改用点击翻页，而不是继续等 MOVE。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "长按后拖动排序，长按已经触发，但拖动阶段毫无响应。最需要检查的是？",
      options: [
        "长按回调里是否请求父容器放行，并在 MOVE 中持续消费位移",
        "是否使用了 onSingleTapConfirmed",
        "是否把 touch slop 调大",
        "是否在 UP 时才创建 VelocityTracker",
      ],
      answer: 0,
      explanation:
        "长按触发只说明计时到了，拖动需要父容器不再拦截、且 MOVE 被持续消费并更新位置；只实现 onLongPress 而不改写拦截关系，位移会被父容器拿走。",
    },
  ],
  "nested-scroll": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "RecyclerView 直接放进普通 FrameLayout，父容器收不到滑动信息，原因是？",
      options: [
        "RecyclerView 没有开启嵌套滚动开关",
        "FrameLayout 没有实现 NestedScrollingParent，注册广播在它那里终止",
        "缺少 CoordinatorLayout 的 Behavior",
        "滑动方向轴被声明成了横向",
      ],
      answer: 1,
      explanation:
        "协议要求祖先显式实现父接口才会收到回调，普通 FrameLayout 不参与协商，位移全部由子容器自己消费。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "父容器在 preScroll 里消费了一段位移，接下来必须做什么？",
      options: [
        "什么都不用做，子容器会自动扣除",
        "把消费量写入 consumed 数组，子容器据此调整自己的滚动",
        "在 postScroll 里补偿同样的距离",
        "直接返回 true 即可",
      ],
      answer: 1,
      explanation:
        "consumed 是双方沟通消费量的唯一凭据，不写就等于父容器白吃了位移，子容器仍按原始距离滚动，表现为重复消费。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "dispatchNestedScroll 的 dyUnconsumed 表示什么？",
      options: [
        "父容器已经消费的纵向距离",
        "子容器滚动后仍未消费、可以交给父容器处理的余量",
        "本次手势的纵向总位移",
        "上一次滚动遗留的缓存值",
      ],
      answer: 1,
      explanation:
        "postScroll 上报的是子容器滚不动的余量，父容器据此决定是否继续滚动、展开头部或触发下拉刷新。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "快速甩动时父容器的吸顶状态完全不更新，最可能缺少的是？",
      options: [
        "dispatchNestedPreFling 与 dispatchNestedFling 的实现",
        "onNestedScrollAccepted 的实现",
        "setNestedScrollingEnabled 的调用",
        "OverScroller 的摩擦系数设置",
      ],
      answer: 0,
      explanation:
        "fling 走专用的 preFling 与 fling 两条回调，只在拖动阶段处理位移，惯性帧就不会经过协商，父容器自然不知道发生了什么。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "横向 ViewPager2 与纵向列表并存，确定主轴最稳妥的做法是？",
      options: [
        "在 onInterceptTouchEvent 里永久拦截横向",
        "DOWN 后若干 MOVE 内比较两轴累计位移，超过 slop 后锁定主轴",
        "把 touch slop 设为 0 以提高灵敏度",
        "只允许一个容器响应 DOWN",
      ],
      answer: 1,
      explanation:
        "斜向手势必须等方向明确后再锁定，锁定到手势结束可以避免来回抖动；永久拦截会让另一个方向彻底不可用。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "下拉刷新容器包着列表，下拉时列表与刷新指示器同时移动，位移看起来被放大了一倍。根因最可能是？",
      options: [
        "父容器消费了位移却没有写 consumed，位移被消费两次",
        "没有实现 onNestedPreFling",
        "列表没有调用 setHasFixedSize",
        "方向轴被声明为横向",
      ],
      answer: 0,
      explanation:
        "父容器吃掉位移但不登记，子容器仍按原始位移滚动，两者的消费叠加，表现为位移翻倍与指示器不同步。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要验证吸顶容器在快速甩动下状态与滚动位置一致，最该断言的量是？",
      options: [
        "每帧 consumed 与余量之和等于手指位移，且头部状态在同一帧内更新",
        "头部动画时长是否为 250 毫秒",
        "列表 item 数量是否变化",
        "是否使用了 CoordinatorLayout",
      ],
      answer: 0,
      explanation:
        "协议正确性体现为位移守恒与状态同步；只看动画时长或组件选型，无法发现惯性阶段漏分发导致的跳变。",
    },
  ],
  "recycler-payload": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "notifyItemChanged(pos, payload) 与 notifyItemChanged(pos) 的关键差别是？",
      options: [
        "前者不会触发布局",
        "前者走三参数绑定，只重绑载荷覆盖的部分",
        "前者会跳过所有动画",
        "前者会重新创建 ViewHolder",
      ],
      answer: 1,
      explanation:
        "带载荷的变更通知到三参数 onBindViewHolder，适配器可以只更新受影响的控件；不带载荷等价于整项重绑。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "重写三参数 onBindViewHolder 之后，部分条目显示的还是旧内容，最可能的原因是？",
      options: [
        "没有处理空载荷，接口的默认兜底被覆盖掉了",
        "payload 对象太大",
        "没有调用 notifyDataSetChanged",
        "ItemAnimator 版本不兼容",
      ],
      answer: 0,
      explanation:
        "三参数版本的默认实现会转调两参数版本，重写后必须自己判断载荷为空并转调整项绑定，否则无载荷的变更什么都不做。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "DiffUtil 的 getChangePayload 返回 null，结果是什么？",
      options: [
        "该条目不再刷新",
        "内容不同但没有载荷，退化为整项刷新",
        "DiffUtil 抛异常并回退到全量刷新",
        "条目被当作删除后重新插入",
      ],
      answer: 1,
      explanation:
        "只有在 areContentsTheSame 为 false 时才会调用 getChangePayload，返回 null 表示变更不带载荷，按无载荷变更处理。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "只更新了一个时间戳，列表项却整项闪一下，优先排查？",
      options: [
        "ItemAnimator 对变更项播放的动画",
        "布局层级是否过深",
        "图片加载库的缓存策略",
        "屏幕刷新率是否被限制",
      ],
      answer: 0,
      explanation:
        "DefaultItemAnimator 会对变更项做淡入淡出，哪怕只改一个字段也会闪；按场景关掉变更动画或换成位移动画即可。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "把整个数据对象放进 payload，主要风险是？",
      options: [
        "会触发 Binder 事务限制",
        "每次变更都要全量拷贝，且可能读到被后续修改的过期内容",
        "会让 DiffUtil 完全无法计算差异",
        "会导致 ViewHolder 无法复用",
      ],
      answer: 1,
      explanation:
        "载荷不参与判等也缺乏版本约束，携带整份数据既增加开销，又可能在绑定前被改写成别的状态。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "同一条消息的已读状态与时间几乎同时更新，界面偶尔停在旧值。最可能的原因是？",
      options: [
        "DiffUtil 未启用，变更被丢弃",
        "同一次绑定收到多个载荷，分支只处理了其中一个，其余字段没有更新",
        "ItemAnimator 覆盖了绑定结果",
        "payload 必须是 Parcelable 才能生效",
      ],
      answer: 1,
      explanation:
        "载荷列表可能同时包含多个类型，只处理第一个会让其余字段保持旧值；无法判断时应整项重绑，或让每个分支负责完整的字段集合。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "验证局部刷新改动的正确性，最可靠的方式是？",
      options: [
        "构造连续更新与滚动复用的脚本，逐字段断言界面与数据源一致，并统计绑定次数",
        "只观察界面是否还闪烁",
        "只对比优化前后的帧率",
        "随机点击十分钟观察崩溃",
      ],
      answer: 0,
      explanation:
        "局部刷新的风险是漏更新而不是崩溃，必须用逐字段断言确认界面与数据源一致，同时用绑定次数确认确实走了局部路径。",
    },
  ],
  "compose-layout": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Compose 布局中决定子元素最终尺寸的是？",
      options: [
        "父节点给定的 Constraints 与子节点自己的 measure",
        "父节点直接指定宽高",
        "绘制阶段按内容反推",
        "LayoutNode 的默认尺寸",
      ],
      answer: 0,
      explanation:
        "父节点把 Constraints 传下去，子节点在范围内自行决定尺寸并返回 Placeable，父节点只负责放置。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "在 measure 块里读取一个会变化的 State，与在组合函数体里读取相比？",
      options: [
        "没有区别，都会触发重组",
        "前者只触发重测量与放置，后者触发重组",
        "前者触发重组，后者只重绘",
        "前者会抛异常",
      ],
      answer: 1,
      explanation:
        "布局阶段读取注册的是布局依赖，状态变化只需重新测量放置；组合阶段读取才会走重组与差异计算。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "子元素数量需要根据可用宽度决定，应该选择？",
      options: [
        "普通 Layout，在 measure 里动态增删子元素",
        "SubcomposeLayout，把子组合推迟到测量阶段",
        "BoxWithConstraints 并在组合期读约束",
        "给每个子元素设置 weight 自动分配",
      ],
      answer: 1,
      explanation:
        "普通 Layout 的子元素在组合阶段已经确定，无法按测量结果增删；SubcomposeLayout 正是为这种回溯需求设计的。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Modifier.layout 与 Layout 可组合项的分工是？",
      options: [
        "前者包裹单个元素改写测量，后者统一测量与放置多个子元素",
        "前者用于多个子元素，后者只用于单个元素",
        "两者完全等价，只是写法不同",
        "前者只能作用于文本",
      ],
      answer: 0,
      explanation:
        "Modifier.layout 是一次测量加一次放置的单节点改写；Layout 接收多个子元素，由 measurePolicy 统一处理。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "使用 IntrinsicSize 的主要成本来自？",
      options: [
        "额外的预测量，嵌套使用时成本相乘",
        "会触发一次完整重组",
        "会禁用硬件加速",
        "会增加绘制层数",
      ],
      answer: 0,
      explanation:
        "固有尺寸需要先测量一次才能回答不受约束时元素多大，嵌套使用会让每一层都可能再测量一次。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "等高卡片用 IntrinsicSize.Min 实现后列表滚动掉帧，布局检查器显示测量次数翻倍。最合理的调整方向是？",
      options: [
        "改用固定高度或统一样式，去掉固有尺寸",
        "把卡片换成 ComposeView 嵌入",
        "给卡片加 remember 缓存测量结果",
        "关闭硬件加速以减少纹理上传",
      ],
      answer: 0,
      explanation:
        "测量次数翻倍是固有尺寸的直接代价，缓存无法跳过测量；只有在视觉确实需要等高时才值得付这个成本。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "旋转屏幕后，某个按宽度切换列数的页面发生重组并闪一下。最可能的原因是？",
      options: [
        "BoxWithConstraints 在组合期读约束，约束变化触发重组",
        "SubcomposeLayout 的槽位数量过多",
        "IntrinsicSize 导致了额外测量",
        "Modifier.layout 忘记返回测量的子节点",
      ],
      answer: 0,
      explanation:
        "组合期读约束会把约束变化变成组合依赖，旋转改变了约束于是走完整重组；只在需要切换结构时才应付出这个代价。",
    },
  ],
  "compose-side-effects": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "LaunchedEffect(id) 在 id 变化时会怎样？",
      options: [
        "旧协程继续运行，同时启动新协程",
        "取消旧协程，再启动新的协程",
        "不重启，只把新 id 传进旧协程",
        "抛出 IllegalStateException",
      ],
      answer: 1,
      explanation:
        "key 变化被视为一次重新进入，旧协程先被取消，新协程随后启动；这也是把依赖放进 key 的意义。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "注册了生命周期观察者却没有移除，应该改用什么入口？",
      options: [
        "SideEffect，每次重组后同步",
        "DisposableEffect，在 onDispose 中成对释放",
        "rememberUpdatedState，让观察者读到最新值",
        "LaunchedEffect 并在 finally 中移除",
      ],
      answer: 1,
      explanation:
        "需要注册与释放严格对称的资源用 DisposableEffect，onDispose 提供了确定的清理时机。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "SideEffect 的执行时机是？",
      options: [
        "每次成功重组之后，没有清理阶段",
        "只在首次组合时执行一次",
        "在绘制阶段执行",
        "在协程被取消时执行",
      ],
      answer: 0,
      explanation:
        "SideEffect 在重组成功后同步执行且不挂起，因此只适合轻量、幂等的同步动作，不能启动耗时工作。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "长生命周期的副作用读到了过期的回调，最直接的修复是？",
      options: [
        "把 key 改成 Unit",
        "用 rememberUpdatedState 包裹回调，在副作用内读取",
        "把副作用改成 SideEffect",
        "在组合函数体里直接调用回调",
      ],
      answer: 1,
      explanation:
        "rememberUpdatedState 让副作用每次读到最新值而不重启副作用，避免为了刷新值反复注册与释放。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "snapshotFlow 在什么时候向下游发射？",
      options: [
        "每次任意重组时",
        "被读取的状态变化且新值与原值不同时",
        "每次绘制帧时",
        "协程被取消时",
      ],
      answer: 1,
      explanation:
        "snapshotFlow 在状态变化后重新读取，值不同才发射；搭配 distinctUntilChanged 可以避免重复值引起的额外计算。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "快速切换页面后，旧页面仍会收到回调。根因最可能是？",
      options: [
        "DisposableEffect 的 key 没包含变化的依赖，onDispose 未执行，观察者仍指向旧对象",
        "LaunchedEffect 的协程没有被取消",
        "snapshotFlow 没有调用 distinctUntilChanged",
        "SideEffect 执行得过于频繁",
      ],
      answer: 0,
      explanation:
        "key 不含变化依赖时注册与释放都不会重跑，监听器一直挂在旧对象上；把对象放进 key 才能保证切换时先移除再注册。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "打开一次页面，埋点却被记录了多次。最需要检查的是？",
      options: [
        "是否在组合函数体里直接写了埋点调用，导致每次重组都上报",
        "是否使用了 rememberUpdatedState",
        "是否把 LaunchedEffect 的 key 写成 Unit",
        "是否用 snapshotFlow 观察了状态",
      ],
      answer: 0,
      explanation:
        "组合函数体在每次重组时都会执行，写在其中且没有一次性保护的埋点必然重复上报；应移入 LaunchedEffect(Unit) 或事件回调。",
    },
  ],
};

export const ANDROID_APP_PLUS2_B_CAPSTONES = {
  "view-drawing": {
    title: "场景：信息流滑动的填充率与图层误用",
    scenario:
      "资讯客户端的信息流在低端机上滑动掉帧。GPU 渲染模式显示 UI 线程每帧约 12 毫秒、渲染线程约 20 毫秒，过度绘制视图里卡片区域大面积标红。逐帧跟踪发现卡片内有一层与父容器同色的圆角背景，图片上还叠了一层渐变遮罩，卡片外层还被设置过硬件层。团队已经尝试减少布局层级，帧时间只下降了不到一毫秒。滑动的每一帧里渲染线程都明显高于 UI 线程，说明录制不是瓶颈。",
    questions: [
      {
        q: "结合帧时间分布与过度绘制结果，最应优先验证的方向是？",
        options: [
          "卡片内部的冗余背景与遮罩导致填充率过高",
          "UI 线程测量次数过多，应继续减少布局层级",
          "渲染线程被 IO 阻塞，应把图片解码放到主线程",
          "垂直同步信号不稳定，应关闭硬件加速",
        ],
        answer: 0,
        explanation:
          "UI 线程耗时明显低于渲染线程，说明录制不是瓶颈；红色过度绘制与渲染线程耗时同时偏高，指向填充率而不是布局层级。",
      },
      {
        q: "在不改变视觉效果的前提下，最合理的优化组合是？",
        options: [
          "删掉与父容器同色的背景层，用 clipToOutline 裁圆角，去掉无用的硬件层",
          "把整个页面改成一个自定义 View 统一绘制",
          "把卡片设为软件绘制以保证一致性",
          "降低图片分辨率并在 onDraw 中重新解码",
        ],
        answer: 0,
        explanation:
          "删除被完全覆盖的背景、用裁剪代替叠层、去掉内容持续变化的图层，三处都直接降低每帧填充量且不改变观感。",
      },
      {
        q: "验证这次优化是否真正有效，最可靠的做法是？",
        options: [
          "固定脚本滑动同一段距离，对比 90 分位帧时间、掉帧率与过度绘制层数",
          "在高端机上肉眼观察十秒确认不卡",
          "统计 onDraw 调用总次数，越少越好",
          "只看平均帧时间，平均值下降即视为成功",
        ],
        answer: 0,
        explanation:
          "填充率问题体现在帧时间分布而不是平均值；固定路径与多指标对比才能排除环境波动，也才能确认过度绘制确实下降。",
      },
    ],
  },
  "gesture-detector": {
    title: "场景：边缘轮播与长按的判定混乱",
    scenario:
      "商品详情页顶部是横向图片轮播，允许从屏幕左边缘起手滑动。灰度反馈三类问题：从边缘起手时轮播不动、页面反而返回；快速甩动后卡在两张图之间；在轮播上长按保存图片，抬起后菜单仍然弹出。日志显示边缘起手的序列以取消结束，轮播的滑动阈值沿用了 100 像素常量，长按回调没有判断是否已经进入拖动。问题只在开启系统手势导航的机型上出现，且抬起后菜单会延迟约半秒才弹出。",
    questions: [
      {
        q: "从边缘起手时轮播不动、页面反而返回，根因最可能是？",
        options: [
          "系统手势导航接管了边缘横滑，应用侧收到 CANCEL",
          "轮播没有设置 clickable，无法接收事件",
          "touch slop 过大，手势被判成点击",
          "长按超时被无障碍服务延长",
        ],
        answer: 0,
        explanation:
          "系统手势区域优先于应用，边缘起手的序列会被系统接管并以 CANCEL 结束；应用侧若不复位状态，看上去就像没响应。",
      },
      {
        q: "要同时解决快速甩动卡在中间与长按误触发，最合理的做法是？",
        options: [
          "用 OverScroller 按实际速度做惯性并吸附到最近页，进入拖动后取消长按回调",
          "把轮播改成每页一个按钮，取消滑动手势",
          "把 slop 调大并延长长按超时",
          "在 DOWN 时禁用父容器拦截，并在 UP 补一次点击",
        ],
        answer: 0,
        explanation:
          "卡在中间是惯性没有吸附，长按误触发是拖动开始后没有撤销延时消息；两者分别用带吸附的 fling 与取消回调解决。",
      },
      {
        q: "验证边缘与快速甩动的稳定性，最有效的回归方式是？",
        options: [
          "用注入的 MotionEvent 脚本覆盖边缘起手、快速甩动、长按后拖动，断言最终页码与菜单状态",
          "人工在多台设备上各滑十次",
          "在单测里调用三次 onTouchEvent",
          "统计滑动回调次数，次数正确即通过",
        ],
        answer: 0,
        explanation:
          "这类问题依赖精确的事件序列与坐标，只有可重复注入的脚本才能稳定复现边缘与快速甩动路径，并断言最终状态。",
      },
    ],
  },
  "nested-scroll": {
    title: "场景：吸顶头部与下拉刷新的位移打架",
    scenario:
      "社区首页由可折叠头部、吸顶标签栏和下拉刷新容器包裹的列表组成。灰度反馈：下拉刷新时列表也在滚动，指示器与位移不同步；快速甩动后头部停在半折叠状态；列表到顶继续下拉却不触发刷新。代码中父容器在 preScroll 里移动头部却没有填写消费数组，刷新实现只处理了手动滑动，惯性阶段没有重新分发。回滚版本后问题消失，但同一套代码在高刷新率机型上仍会偶发头部停在中间。",
    questions: [
      {
        q: "下拉时列表与指示器同时移动，位移看起来被放大，根因是？",
        options: [
          "父容器消费了位移却没有写 consumed，同一位移被消费两次",
          "列表没有开启嵌套滚动开关",
          "方向轴被声明成横向",
          "刷新容器没有实现 onMeasure",
        ],
        answer: 0,
        explanation:
          "父容器吃掉位移但不登记，子容器仍按原始位移滚动，两者叠加表现为位移翻倍；consumed 是唯一凭据，必须如实写入。",
      },
      {
        q: "要让惯性阶段头部与刷新状态保持一致，最合理的改造是？",
        options: [
          "fling 的每一帧位移重新走 preScroll 与 scroll 分发，并在 preFling 中让父容器决定是否接管",
          "关闭列表的惯性，只允许手动拖拽",
          "在 UP 时直接把头部设为最终状态",
          "把刷新容器套在吸顶容器外层并停用嵌套滚动",
        ],
        answer: 0,
        explanation:
          "惯性是另一条路径，只有让每帧位移重新进入协商、并在 preFling 给出接管机会，头部状态才能与滚动同步。",
      },
      {
        q: "验证协议实现正确性，最该断言的量是？",
        options: [
          "每帧 consumed 之和加上子容器滚动量等于手指位移，刷新阈值只由未消费余量决定",
          "头部动画时长是否为 250 毫秒",
          "列表 item 数量是否发生变化",
          "是否使用了 CoordinatorLayout",
        ],
        answer: 0,
        explanation:
          "位移守恒与余量语义是协议正确性的核心；动画时长与选型都无法反映重复消费或漏分发。",
      },
    ],
  },
  "recycler-payload": {
    title: "场景：聊天列表的局部刷新错位",
    scenario:
      "聊天列表用 DiffUtil 与 payload 做局部刷新。灰度反馈：同一条消息的已读状态更新后，偶尔显示成另一条消息的状态；快速连续更新消息时间时，部分条目停在旧时间；下拉加载历史后整屏闪一下。代码中 getChangePayload 返回变更类型常量，适配器三参数绑定用 when 分支处理，但没有处理载荷为空与未知类型的情况。问题集中在快速滑动导致复用的场景，静态页面上很难复现，重启进程后又会恢复正常。",
    questions: [
      {
        q: "已读状态显示成另一条消息的状态，最可能的原因是？",
        options: [
          "局部绑定没有覆盖被复用的全部字段，ViewHolder 残留了上一条目的状态",
          "DiffUtil 没有设置稳定 id",
          "payload 过大导致事务截断",
          "ItemAnimator 把状态动画到了错误条目",
        ],
        answer: 0,
        explanation:
          "局部绑定只更新载荷覆盖的控件，其余字段保留复用时的值；ViewHolder 被别的条目用过，残留值就会显示成别人的状态。",
      },
      {
        q: "要同时解决空载荷停更与未知载荷错乱，最合理的做法是？",
        options: [
          "三参数绑定开头判断载荷为空转调整项绑定，并为未知类型提供整项重绑兜底",
          "全部改回 notifyDataSetChanged 以保证正确",
          "把 payload 改成整个消息对象",
          "关闭 DiffUtil，改为手动计算差异",
        ],
        answer: 0,
        explanation:
          "空载荷与未知类型都需要回到整项绑定，这是唯一能保证字段全量正确的兜底；其余做法要么放弃局部刷新收益，要么继续放大错位。",
      },
      {
        q: "验证局部刷新的正确性，最可靠的方式是？",
        options: [
          "构造连续更新与滚动复用的脚本，逐字段断言界面与数据源一致，并统计绑定次数",
          "只观察界面是否还闪烁",
          "只对比优化前后的帧率",
          "随机点击十分钟观察是否崩溃",
        ],
        answer: 0,
        explanation:
          "局部刷新的主要风险是漏更新而不是崩溃，必须逐字段断言一致性，并用绑定次数确认确实走了局部路径而不是退化成整项重绑。",
      },
    ],
  },
  "compose-layout": {
    title: "场景：自适应网格的重复测量",
    scenario:
      "图片社区首页用按可用宽度决定列数的自适应网格。灰度反馈：冷启动首屏比预期慢；折叠屏展开与旋转后页面明显卡顿并闪一下；列表滚动时偶发掉帧，布局检查器显示同一批卡片被重复测量。代码在组合阶段读取约束来决定列数，卡片内部又对整行使用了固有尺寸取等高。同样的卡片代码放进单列列表却没有任何异常，只有在列数随宽度变化的设备上才明显。",
    questions: [
      {
        q: "首屏慢且展开后卡顿并闪，最可能的组合原因是？",
        options: [
          "组合期读约束使约束变化触发重组，而列数本可以在测量阶段决定",
          "卡片图片解码发生在主线程",
          "IntrinsicSize 只影响绘制，不影响测量",
          "列表项没有设置 key",
        ],
        answer: 0,
        explanation:
          "组合期读约束把尺寸变化变成组合依赖，旋转与展开都会触发重组；真正需要的只是重新测量，层级被抬高了。",
      },
      {
        q: "在保持视觉一致的前提下降低测量成本，最合理的组合是？",
        options: [
          "列数在测量阶段用 SubcomposeLayout 或预先分组决定，等高改为固定高度或统一样式",
          "全面改用 BoxWithConstraints，随时读取约束",
          "给每张卡片加 IntrinsicSize.Max 保证等高",
          "把网格改成单列列表以规避测量",
        ],
        answer: 0,
        explanation:
          "把决策下移到测量阶段、去掉固有尺寸，既保留自适应能力又避免重组与额外测量；其余选项都在放大成本或牺牲需求。",
      },
      {
        q: "验证改造效果最该采集的指标是？",
        options: [
          "同一路径上的重组次数、测量次数与首帧时间的前后对比",
          "肉眼观察滚动是否流畅",
          "卡片数量是否变化",
          "是否使用了 Layout 而不是 Column",
        ],
        answer: 0,
        explanation:
          "这次改造针对的是重组与重复测量，只有次数与首帧时间的量化对比能证明收益，肉眼感受无法区分瓶颈位置。",
      },
    ],
  },
  "compose-side-effects": {
    title: "场景：播放页的副作用泄漏",
    scenario:
      "音频播放页用 LaunchedEffect 订阅播放进度，用 DisposableEffect 注册生命周期观察者，同时在组合函数体里用自建协程作用域启动进度订阅与埋点上报。灰度反馈：退出页面后进度仍在更新，内存里残留播放器实例；快速切换三首歌之后埋点数量是预期的三倍；息屏后播放没有暂停。从后台切回前台时，进度条还会先跳到旧位置再追上新值，三个问题在快速切歌时最容易复现，而在单曲循环的路径下几乎观察不到。",
    questions: [
      {
        q: "退出页面后进度仍在更新且播放器未释放，最可能的原因是？",
        options: [
          "进度订阅跑在组合之外的自建作用域里，不随组合取消",
          "LaunchedEffect 的 key 写成了 Unit",
          "DisposableEffect 的 onDispose 没有被调用",
          "snapshotFlow 没有做去重",
        ],
        answer: 0,
        explanation:
          "自建作用域与组合没有生命周期关系，离开页面不会被取消，协程继续持有播放器；这正是副作用泄漏的典型形态。",
      },
      {
        q: "要同时消除泄漏、重复埋点与息屏不暂停，最合理的改造是？",
        options: [
          "订阅移进 LaunchedEffect 且 key 跟随播放器，埋点移进 LaunchedEffect(Unit) 或事件回调，观察者用 rememberUpdatedState 读最新播放器",
          "把自建作用域改成 GlobalScope 统一管理",
          "把 DisposableEffect 改成 SideEffect",
          "关闭埋点并移除生命周期观察者",
        ],
        answer: 0,
        explanation:
          "三个症状分别对应作用域归属、重复执行与捕获旧值；把副作用放回组合管理的入口并让观察者读最新值，才能一并解决。",
      },
      {
        q: "验证副作用治理效果，最直接的指标是？",
        options: [
          "进出页面若干次后注册与释放计数相等、进程内无播放器强引用、埋点次数与切歌次数一致",
          "页面首次渲染时间是否下降",
          "APK 体积是否减小",
          "是否还在使用 LaunchedEffect",
        ],
        answer: 0,
        explanation:
          "泄漏看引用与计数是否守恒，重复执行看次数是否匹配预期；渲染时间与包体积都无法反映副作用生命周期是否正确。",
      },
    ],
  },
};
