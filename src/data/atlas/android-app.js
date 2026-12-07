// Native Atlas · Android 客户端工程（domainId: android-app）
// 写法约定：先讲系统机制，再讲取舍与失败模式，最后给可观测性与面试追问。
// 代码片段为示意，省略了 import 与部分样板代码。

export const ANDROID_APP_TOPICS = [
  {
    id: "android-lifecycle",
    domainId: "android-app",
    module: "组件与状态",
    title: "Activity / Fragment 生命周期与状态恢复",
    subtitle: "把生命周期当成系统与进程之间的资源契约，而不是一串回调。",
    minutes: 38,
    difficulty: 2,
    tags: ["Lifecycle", "进程死亡", "启动模式", "Navigation"],
    keyPoints: [
      "决定进程生死的是 oom_adj 优先级，不是当前处在哪个生命周期回调",
      "Bundle 能跨进程死亡，ViewModel 不能；两者解决的是不同问题",
      "Fragment 的 View 生命周期必须用 viewLifecycleOwner 承载",
      "启动模式是导航语义，singleTask 会 clear top 并回调 onNewIntent",
      "Navigation 的每个 NavBackStackEntry 拥有独立的 ViewModelStore",
    ],
    sections: [
      {
        type: "p",
        text: "生命周期回调本身不决定任何事，决定生死的是进程状态。Activity 进入 onStart 只代表它对用户可见，进程仍可能因为内存压力在下一秒被 LMK 杀掉；进入 onStop 后进程降为 cached，被回收的概率大幅上升。系统在杀进程前不会再给你回调，所以任何必须留下的数据都必须在 onStop 之前写入 Bundle、数据库或磁盘。把生命周期理解为“系统在什么时刻允许你占用资源、在什么时刻会收回资源”，后面所有细节才有统一解释。有一个可操作的判断方式：对每个回调都问一遍“如果进程在这一行之后立刻被杀，用户会看到什么”。onCreate 里没写入的状态会丢，onResume 里启动的动画会停在半路，onStop 之后才落盘的数据可能永远写不进去。按这个标准审查代码，比背回调顺序更能发现真实缺陷，也能解释系统为什么要把 onSaveInstanceState 安排得那么早。",
      },
      {
        type: "h",
        text: "三组配对，两条恢复路径",
      },
      {
        type: "p",
        text: "onCreate 到 onDestroy 是完整生命周期，onStart 到 onStop 是可见生命周期，onResume 到 onPause 是可交互生命周期。配置变更（旋转、深色模式、字号、语言）默认销毁重建：系统在销毁前调用 onSaveInstanceState 存入 Bundle，重建后在 onStart 之后调用 onRestoreInstanceState。这个时机在 Android P 之前是 onPause 之后、onStop 之前，从 P 开始移到了 onStop 之后；用户按返回键主动退出时它不会被调用，因为系统知道这个界面不会再回来。进程死亡复用同一条 Bundle 通道：ActivityRecord 持有上次保存的 state，进程重建后原样投递，所以 Bundle 能跨进程死亡，ViewModel 不能。还要澄清一个常见误解：onSaveInstanceState 保存的是“界面状态”而不是业务数据；View 自身的状态（输入框内容、滚动位置）由 View 的 onSaveInstanceState 自动写入，前提是这个 View 设置了 id。没有 id 的 View 不会被保存，这正是动态添加的输入框旋转后内容消失的原因。Bundle 还有大小限制，跨进程时走 Binder 事务，图片和长列表必须自己持久化，不能指望它。",
      },
      {
        type: "code",
        title: "Fragment 中把收集绑定到 View 生命周期",
        language: "kotlin",
        code: `class DetailFragment : Fragment(R.layout.fragment_detail) {
    private val vm: DetailViewModel by viewModels()
    private var _binding: FragmentDetailBinding? = null
    private val binding get() = _binding!!

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        _binding = FragmentDetailBinding.bind(view)
        // repeatOnLifecycle 保证进入 STOPPED 时取消收集，回到 STARTED 时重新收集
        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                vm.uiState.collect { binding.title.text = it.title }
            }
        }
    }

    override fun onDestroyView() {
        _binding = null // Fragment 实例可能比 View 活得久，必须断开引用
        super.onDestroyView()
    }
}`,
      },
      {
        type: "p",
        text: "Fragment 比 Activity 多出一段视图生命周期。onCreateView 与 onDestroyView 之间是 View 的存活区间，而 Fragment 实例可以比 View 活得更久：进入 back stack、被 ViewPager2 预加载、在 NavHost 中被保留，都会出现“实例还在、View 已销毁”的状态。因此所有绑定 View 的协程、监听器、动画都必须挂在 viewLifecycleOwner 上。若用 fragment 自身作为 LifecycleOwner，收集器会在 onDestroyView 之后继续运行并访问已分离的 View，轻则空指针，重则整棵视图树连同 Activity 无法回收。另一个容易忽略的点是 Fragment 重建：系统重建 Fragment 时调用的是无参构造函数，所有参数必须通过 arguments 传递，且 setArguments 之后不应再修改。如果把依赖注入写在构造函数里，进程恢复时会直接崩溃，因为系统找不到那个构造函数。依赖应该通过 FragmentFactory 或 Hilt 的 @AndroidEntryPoint 提供，让重建路径与首次创建路径保持一致。ViewPager2 里还有一个生命周期细节：默认的 BEHAVIOR_SET_USER_VISIBLE_HINT 会让所有已添加的页面都走到 RESUMED，只靠 setUserVisibleHint 区分可见性；换成 BEHAVIOR_RESUME_ONLY_CURRENT_FRAGMENT 之后，只有当前页 RESUMED，离屏页停在 STARTED。如果页面在 onResume 里启动相机或动画，默认行为会让多个页面同时占用资源，所以新代码应显式选择后者。",
      },
      {
        type: "table",
        headers: ["场景", "ViewModel", "Bundle / SavedState", "推荐承载"],
        rows: [
          ["旋转、深浅色切换", "存活，Store 被转交", "系统自动保存 View 状态", "ViewModel + rememberSaveable"],
          ["切后台被系统回收", "随进程消失", "ActivityRecord 中保留", "SavedStateHandle 存入口参数"],
          ["用户按返回退出", "onCleared", "不保存", "无需处理"],
          ["多窗口 resize", "默认重建", "保存", "同上，慎用 configChanges"],
          ["从最近任务恢复", "重建后为空", "恢复上次 state", "先读缓存再请求网络"],
        ],
      },
      {
        type: "h",
        text: "启动模式是导航语义，不是性能开关",
      },
      {
        type: "p",
        text: "standard 每次启动都新建实例；singleTop 只在栈顶已是该 Activity 时复用并回调 onNewIntent；singleTask 会在 taskAffinity 对应的任务栈中查找实例，找到就 clear top 并回调 onNewIntent，找不到才新建；singleInstance 让 Activity 独占一个任务栈，返回行为与其他页面完全隔离。任务归属由 taskAffinity 决定，FLAG_ACTIVITY_NEW_TASK 只对“新任务”这一语义生效，并不保证复用。工程上普通页面保持 standard，通知、搜索、扫码入口用 singleTop 防止叠栈，deep link 入口用 singleTask 收敛为唯一实例；singleInstance 几乎只出现在系统级场景，业务页面用了往往制造返回栈断裂。判断栈行为不要靠猜：adb shell dumpsys activity activities 能直接看到任务栈、每个 ActivityRecord 的 state 与 launchedFrom，比翻文档快得多。还有一个隐蔽差异是 flag 与 manifest 的优先级：CLEAR_TOP 与 singleTask 组合时销毁范围不同，REORDER_TO_FRONT 只调整顺序不销毁实例。线上排查“点了通知却回到旧页面”，先看 Intent flag，再看 launchMode。",
      },
      {
        type: "p",
        text: "三个高频事故。第一，在 onSaveInstanceState 之后提交 FragmentTransaction 会抛 IllegalStateException: Can not perform this action after onSaveInstanceState，根因是把异步回调当成了同步 UI 操作；应在提交前检查 isStateSaved，或把导航收敛到单一入口并只在 STARTED 之后执行，commitAllowingStateLoss 只用于明确可丢弃的 UI 状态。第二，把 Activity 引用塞进单例、静态 Handler、未注销的监听器，LeakCanary 能直接给出引用链。第三，在 lifecycleScope 里跑长任务，旋转时随 Activity 取消并重启，造成重复请求；跨配置变更的任务应放 viewModelScope，跨进程死亡的应放 WorkManager。把这些状态按生命周期归类，例子会更清楚：搜索框的即时输入是 UI 状态，放 rememberSaveable；搜索结果列表属于页面数据，放 ViewModel；用户填了一半的表单草稿要跨进程保留，放 SavedStateHandle 或本地数据库；已读位置这种需要长期同步的，放数据库并随账号上传。分层清楚之后，“旋转后丢数据”“杀进程后丢草稿”这类问题会在设计阶段就被排除，而不是等到测试提 bug。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "多窗口下 onPause 不等于不可见",
        text: "Android 7 起多窗口让失去焦点的窗口仍处于可见状态，Android 10 的多恢复更进一步，多个 Activity 可以同时处于 RESUMED。在 onPause 里暂停相机、动画、视频是错的，应该用 onStart / onStop，或者用 ProcessLifecycleOwner 判断整个应用的前后台。",
      },
      {
        type: "code",
        title: "用返回回调替代 onBackPressed",
        language: "kotlin",
        code: `class EditActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_edit)

        // 不要重写 onBackPressed：注册回调，系统才能在拖动阶段播放预测性返回动画
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (hasUnsavedChanges()) confirmDiscard() else finish()
            }
        })
        // Android 13+ 还需在 manifest 声明 android:enableOnBackInvokedCallback="true"
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(KEY_DRAFT, draftView.text.toString()) // 只放小数据
    }
}`,
      },
      {
        type: "p",
        text: "Navigation 维护的是另一套状态机。NavController 为每个 NavBackStackEntry 保存独立的 ViewModelStore 与 SavedStateHandle，作用域是 destination 而非 Activity：同一 Activity 内 A 到 B，A 的 ViewModel 依然存活；popBackStack 回到 A 时 B 的 entry 被销毁、ViewModel 触发 onCleared。navigate 到相同 destination 默认新建 entry，需要复用时要显式 launchSingleTop 并配合 popUpTo。返回手势从 Android 13 引入预测性返回，Android 15 起 targetSdk 35 默认启用，因此不应重写 onBackPressed，而应注册 OnBackPressedCallback；关闭回调时用 isEnabled = false 而不是在回调里空实现，否则系统会提前播放返回动画。",
      },
      {
        type: "p",
        text: "返回栈与状态恢复最容易踩的坑是“恢复后重复导航”。进程死亡重建时，NavController 会恢复自己的返回栈，如果 UI 层又在 init 里 navigate 到详情页，就会出现两个详情页。判断依据是 savedInstanceState 是否为空，但更稳的做法是让导航由状态驱动：目标页面从 SavedStateHandle 或 Repository 读取参数，重建时只重建内容，不重放导航动作。与 deep link 相关还有一个坑：从外部链接进入详情页时，若任务栈里已有实例且 launchMode 是 singleTop，新 Intent 会走 onNewIntent，页面必须能从新 Intent 重新解析参数；若页面只在 onViewCreated 里读了一次 arguments，就会一直显示旧内容。稳妥的写法是把“当前展示的资源 id”作为状态保存，onNewIntent 时比较新旧值再决定是否重新加载。",
      },
      {
        type: "list",
        items: [
          "旋转后重复请求或重复 Toast：确认任务在 viewModelScope 而非 lifecycleScope",
          "Fragment 在 onDestroyView 之后崩溃：检查 viewLifecycleOwner 与 binding 置空",
          "从最近任务恢复白屏：确认 SavedStateHandle 真的写入，且首帧不依赖网络",
          "返回栈叠了多个相同页面：检查 launchSingleTop 与 deep link 的入口 flag",
          "无法解释的内存增长：用 LeakCanary 看 Activity 是否被静态引用持有",
        ],
      },
    ],
    interview: [
      {
        q: "旋转屏幕后 ViewModel 还在，进程被系统杀死后就没了，为什么？",
        a: "ViewModel 存放在 Activity 或 Fragment 的 ViewModelStore 里，而 ViewModelStore 通过 NonConfigurationInstance 机制在配置变更时交给新的 Activity 实例，所以旋转只是换了 Activity 对象，Store 没有被清空。进程死亡时整个进程内存被回收，ViewModelStore 随进程消失，系统能留给你的只有 ActivityRecord 中保存的 Bundle。因此 ViewModel 适合保存“可以从数据源重建”的页面状态，不能当作持久化。要跨进程死亡，必须把关键 id、草稿等写进 SavedStateHandle 或磁盘，重建后用这些入口重新加载。判断标准很简单：这个对象重新构造的代价是否可以接受。",
        level: "高频",
      },
      {
        q: "singleTop 与 singleTask 的区别是什么？onNewIntent 什么时候会被调用？",
        a: "singleTop 只检查栈顶，栈顶已是该 Activity 时复用并回调 onNewIntent，不会清理它上面的页面。singleTask 会在 taskAffinity 对应的任务栈里查找实例，找到就把该实例之上的页面全部清掉并回调 onNewIntent，找不到才创建。onNewIntent 只在这两条复用路径上触发，因此必须配合 manifest 的 launchMode 或 Intent 上的 FLAG_ACTIVITY_SINGLE_TOP，否则永远收不到。一个常见错误是复用时忘了调用 setIntent，导致后续 getIntent 仍返回首次启动的 Intent；但也不要只依赖 getIntent 渲染，应该把 data 解析成明确的状态再刷新。",
        level: "高频",
      },
      {
        q: "Fragment 为什么必须用 viewLifecycleOwner？忘记置空 binding 会怎样？",
        a: "Fragment 的 View 生命周期短于 Fragment 实例：进入 back stack 的 Fragment 实例被保留，View 已经在 onDestroyView 中销毁。用 fragment 作为 LifecycleOwner 时，收集器认为宿主仍活跃，会在 View 销毁后继续回调，访问 binding 得到已 detach 的视图，表现为空指针或 UI 不更新。更隐蔽的后果是泄漏：Fragment 持有 binding，binding 持有 root View，root View 又持有 Activity 的 Window 与 DecorView，整条链让已销毁的界面无法回收，LeakCanary 会标记 Fragment 的 mView 字段。标准写法是 viewLifecycleOwner.lifecycleScope 加 repeatOnLifecycle(STARTED)，并在 onDestroyView 里把 _binding 置空。ViewPager2 的 FragmentStateAdapter 会销毁离屏页面的 View，这个问题在横向列表里尤其容易复现。",
        level: "进阶",
      },
      {
        q: "设计一个进程死亡后可恢复的详情页，你会怎么分层？",
        a: "先定义“恢复所需的最小输入”：通常是资源 id、滚动位置、未提交的草稿，而不是整个列表数据。把 id 放进 SavedStateHandle 或 Navigation 的 route 参数，把草稿这类用户输入放进 SavedStateHandle，其余内容一律视为可重新拉取。重建时 ViewModel 先从 SavedStateHandle 拿到 id，再从 Room 同步出首帧，然后发起网络刷新，这样离线和进程刚恢复时都能立刻出内容。不要在 Bundle 里塞列表或 Bitmap，Binder 事务总量约 1MB，超了会抛 TransactionTooLargeException。最后补一个用例：飞行模式下杀进程再恢复，页面应该展示缓存内容而不是空白或无限 loading。",
        level: "进阶",
      },
      {
        q: "从进程优先级角度解释，为什么 onStop 之后容易被杀？",
        a: "Android 的进程优先级由 oom_score_adj 表达，前台进程最低，可见进程次之，服务进程再次，缓存进程最高。Activity 处于 RESUMED 时进程是前台优先级，进入 PAUSED 且不可见后降为可见或缓存，onStop 之后通常就是 cached，LMK 在内存紧张时优先回收这些进程。这个调整发生在 system_server 的 ActivityManagerService 中，通过更新进程优先级完成，与你的代码无关，也无法通过回调阻止。所以 onStop 里做清理只是礼貌而非保证，真正的数据落盘要发生在 onStop 之前，或者干脆在数据产生时就写入。被追问时可以补一句：前台服务和 JobScheduler 只能提升或延后部分回收，不能把 cached 进程变成常驻。",
        level: "系统",
      },
      {
        q: "预测性返回对返回栈实现有什么约束？",
        a: "预测性返回把“返回”从一次性的 finish 变成可预览的转场：系统在手指拖动阶段就要知道返回目标是谁、动画怎么播，因此返回逻辑必须通过 OnBackPressedDispatcher 的可注册回调暴露，而不是在 onBackPressed 里同步 finish。Android 13 需要显式开启 enableOnBackInvokedCallback，Android 15 起 targetSdk 35 默认启用，自定义拦截若不走回调会直接失效。实现上要保证回调的 isEnabled 与当前状态一致：没有可返回内容时关闭回调，让系统播默认退出动画；有未保存修改时在 handleOnBackPressed 里弹确认框，且不要在拖动阶段做副作用。Navigation 2.8 之后内建支持预测性返回，自研路由要自己把转场与系统动画对齐，否则会出现两套动画叠加。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在 Android P（API 28）及以上，onSaveInstanceState 的调用时机是？",
        options: [
          "在 onPause 之前，保证界面还可见",
          "在 onStop 之后，进程被回收前",
          "与 onStop 同时，顺序不确定",
          "只在 onDestroy 中调用",
        ],
        answer: 1,
        explanation: "P 之前它在 onPause 之后、onStop 之前；从 P 开始移到 onStop 之后。它不是销毁回调，用户按返回键主动退出时不会调用，因此不能把“一定会被保存”当前提。",
      },
      {
        q: "用 singleTask 启动一个已存在于任务栈中间的 Activity 实例，会发生什么？",
        options: [
          "新建实例并压入栈顶",
          "复用该实例，清掉它上面的页面，并回调 onNewIntent",
          "复用该实例，保留它上面的页面，并回调 onNewIntent",
          "直接抛出 IllegalStateException",
        ],
        answer: 1,
        explanation: "singleTask 的语义是“任务内唯一”，命中已有实例时会 clear top，把该实例之上的页面全部销毁，然后通过 onNewIntent 投递新 Intent，不会重建实例。",
      },
      {
        q: "Fragment 的 ViewModel 在什么时候被清除？",
        options: [
          "每次 onDestroyView 时",
          "配置变更导致 Activity 重建时",
          "Fragment 的 ViewModelStore 被清空时，通常是 Fragment 真正销毁且未被保留",
          "每次导航到另一个 destination 时",
        ],
        answer: 2,
        explanation: "onDestroyView 只销毁 View，ViewModel 仍存活，这正是“View 重建但状态保留”的基础。ViewModel 跟随 ViewModelStore 的生命周期，在 Fragment 从返回栈移除并真正销毁时清空。",
      },
    ],
  },
  {
    id: "view-system",
    domainId: "android-app",
    module: "组件与状态",
    title: "View 体系：Measure / Layout / Draw 与事件分发",
    subtitle: "一次遍历就是一次协议协商：谁给约束、谁决定尺寸、谁拥有手势。",
    minutes: 40,
    difficulty: 3,
    tags: ["MeasureSpec", "事件分发", "DecorView", "滑动冲突"],
    keyPoints: [
      "MeasureSpec 是父容器下发的约束编码，不是建议尺寸",
      "requestLayout 触发重测量并向上传播，invalidate 只重绘脏区",
      "一次手势的归属在 ACTION_DOWN 时确定，后续事件不再重新命中测试",
      "setContentView 只挂 content，DecorView 在 addView 时才 attach",
      "RecyclerView 前三层缓存命中不需要重新 bind，进 Pool 才需要",
    ],
    sections: [
      {
        type: "p",
        text: "View 体系的三趟遍历不是三个回调，而是一次由 ViewRootImpl 发起、以脏区域为单位的同步协议。measure 决定尺寸，layout 决定位置，draw 把绘制命令录进 RenderNode 的 DisplayList；主线程只负责“录制”，真正的 GPU 提交由 RenderThread 完成。这条分工解释了两个常见困惑：为什么主线程看起来不忙却依然掉帧（RenderThread 或 GPU 在等），以及为什么 requestLayout 比 invalidate 昂贵得多。draw 阶段也有成本分层：硬件加速下每个 View 的绘制命令录进 RenderNode 的 DisplayList，父容器的 DisplayList 引用子节点，invalidate 一个子 View 只需重录它的 DisplayList 并重新提交，父级不受影响。一旦某个 View 设置 layerType 为 hardware layer，它会被渲染到离屏纹理，适合频繁做 alpha 或平移的动画，但会占用显存，滥用会因大纹理上传而更慢。软件绘制下所有命令都在主线程的 Canvas 上完成，成本高一个量级。还有一个时序陷阱：ViewRootImpl 正在执行遍历时对子 View 调用 requestLayout，只会打上标记等下一帧，表现为“改了一次尺寸没生效，滑动一下才刷新”；这类修改应放到下一帧 post 中，或者干脆在同一次 onMeasure 与 onLayout 里算完。",
      },
      {
        type: "p",
        text: "MeasureSpec 是父容器的约束编码：它把模式和尺寸打包进一个 int：EXACTLY 表示确定值，AT_MOST 表示上限，UNSPECIFIED 表示不限。getChildMeasureSpec 根据父的 spec 与子 View 的 LayoutParams 推导子约束：父为 EXACTLY 且子为 match_parent，子得到 EXACTLY；子为 wrap_content，父为 AT_MOST 时子得到 AT_MOST；ScrollView 给子 View 的高度是 UNSPECIFIED，嵌套可滚动控件时高度塌陷就源于此。自定义 ViewGroup 必须转发约束而不是硬编码尺寸，否则同一个组件放进 ConstraintLayout 与放进 ScrollView 会表现不一致。onMeasure 里还要用 resolveSize 兜住下限，否则在 AT_MOST 下可能算出 0 宽或负数。测量成本还与布局类型相关。LinearLayout 在带 weight 时会测量两遍，RelativeLayout 因依赖关系可能测量两遍，ConstraintLayout 在链式与比例约束下也会二次测量；层级越深，requestLayout 的传播与重复测量越贵。这也是“减少层级”比“换布局”更根本的原因：一次遍历的成本大致与节点数成正比，而测量次数会被布局类型放大。",
      },
      {
        type: "code",
        title: "自定义 ViewGroup：把列宽作为 EXACTLY 下发",
        language: "kotlin",
        code: `class TwoColumnGrid @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val mode = MeasureSpec.getMode(widthSpec)
        val usable = if (mode == MeasureSpec.UNSPECIFIED) suggestedMinimumWidth
                     else MeasureSpec.getSize(widthSpec)
        val cell = usable / 2

        var rowHeight = 0
        var totalHeight = 0
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            // 宽度确定，高度交给子 View 自己决定
            child.measure(
                MeasureSpec.makeMeasureSpec(cell, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED),
            )
            rowHeight = max(rowHeight, child.measuredHeight)
            if (i % 2 == 1) {
                totalHeight += rowHeight
                rowHeight = 0
            }
        }
        totalHeight += rowHeight

        setMeasuredDimension(
            resolveSize(usable, widthSpec),
            resolveSize(totalHeight, heightSpec),
        )
    }

    // 省略 onLayout：按两列把子 View 摆放到算好的格子里
}`,
      },
      {
        type: "p",
        text: "measure 缓存与失效传播是性能的关键。View.measure 只有在 PFLAG_FORCE_LAYOUT 或 spec 变化时才真正重算，所以重复 measure 通常很便宜。requestLayout 会给当前 View 打上 PFLAG_FORCE_LAYOUT 并一路向上传到 ViewRootImpl，由它 scheduleTraversals，在下一个 vsync 的 Choreographer CALLBACK_TRAVERSAL 中执行 performMeasure、performLayout、performDraw；invalidate 只标记脏区，触发的是 draw。只改文字颜色却调用 requestLayout，或者在 onBindViewHolder 里反复改 LayoutParams，都会把一次绘制升级成整棵树的重测量。硬件加速下 invalidate 也不免费：它仍要重新录制 DisplayList，只是省掉了软件重绘。把时钟对齐到 vsync，才能理解掉帧的判定。Choreographer 按 INPUT、ANIMATION、INSETS_ANIMATION、TRAVERSAL、COMMIT 的顺序分发回调，一帧的预算就是两个 vsync 的间隔：60Hz 是 16.6 毫秒，120Hz 只有 8.3 毫秒。如果 traversal 结束得太晚，这一帧就错过提交窗口，SurfaceFlinger 只能复用上一帧，用户看到的就是一次卡顿。所以同样 20 毫秒的主线程耗时，在 60Hz 上掉一帧，在 120Hz 上可能掉两帧。这也是同一份代码在高刷设备上更容易被感知卡顿的原因：预算减半，工作量没变。优化目标应按帧预算设定，而不是按绝对毫秒数设定，否则在 60Hz 上通过的方案到了 120Hz 就失效。",
      },
      {
        type: "table",
        headers: ["父 spec", "子 LayoutParams", "子得到的 spec"],
        rows: [
          ["EXACTLY(100)", "match_parent", "EXACTLY(100)"],
          ["EXACTLY(100)", "40dp", "EXACTLY(40dp)"],
          ["EXACTLY(100)", "wrap_content", "AT_MOST(100)"],
          ["AT_MOST(100)", "match_parent", "AT_MOST(100)"],
          ["AT_MOST(100)", "wrap_content", "AT_MOST(100)"],
          ["UNSPECIFIED", "wrap_content", "UNSPECIFIED(0)"],
        ],
      },
      {
        type: "p",
        text: "事件分发是一次所有权判定：一次手势的归属在 ACTION_DOWN 就确定了。ViewGroup.dispatchTouchEvent 先判断是否 intercept，再按 Z 序倒序对孩子做命中测试，找到消费 DOWN 的孩子后记录 mFirstTouchTarget，后续 MOVE、UP 直接投递给它，不再遍历其他孩子。ViewGroup 默认不拦截，ScrollView 在滑动超过 touchSlop 后才开始拦截；子 View 可以调用 requestDisallowInterceptTouchEvent(true) 临时禁止父容器拦截，但父容器仍能在 DOWN 时清掉这个标记。onTouchEvent 返回 false 表示不消费，DOWN 无人消费时同一序列的后续事件不会再派发。",
      },
      {
        type: "p",
        text: "滑动冲突只有两类正解。外部拦截法在父的 onInterceptTouchEvent 里根据方向与阈值决定是否拦截；内部拦截法在子 View 收到 DOWN 时禁止父拦截、判定方向后再放开。现代实现优先 NestedScrolling：RecyclerView 通过 NestedScrollingChild3 把 dy 交给 CoordinatorLayout，AppBarLayout.Behavior 在 onNestedPreScroll 中消费，省掉了方向判断与阈值调参。注意嵌套滑动只解决“同一轴向的滚动协作”，横向 ViewPager2 与纵向 RecyclerView 的冲突仍要靠拦截，或改用 Compose 的 nestedScroll 连接。实现拦截时有两个边界必须处理。第一，拦截发生的瞬间要给子 View 发 ACTION_CANCEL，否则子 View 会一直以为自己还拥有手势，按钮的按下态、列表的按压效果都会卡住。第二，requestDisallowInterceptTouchEvent 只是建议，父容器仍可以在 DOWN 时重置标记，子 View 不能假设它永久生效。嵌套滑动协议把这些边界标准化成了三步：startNestedScroll、dispatchNestedPreScroll、dispatchNestedScroll，并用 consumed 数组表达谁消费了多少。还有两个与点击相关的细节。onTouchEvent 与 onClick 不是并列关系：View 的 onTouchEvent 在处理 UP 时会调用 performClick，如果自定义 View 重写了 onTouchEvent 却没有调用它，点击事件与无障碍反馈都会失效。另外 onInterceptTouchEvent 只在 ACTION_DOWN 或已存在 touch target 时被询问；一旦它返回 true，本次手势的后续事件就不再询问它，而是直接交给自己的 onTouchEvent，直到下一次 DOWN 重置状态。",
      },
      {
        type: "code",
        title: "内部拦截：先声明横向意图，再把纵向手势交还父容器",
        language: "kotlin",
        code: `class HorizontalPager @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null,
) : ViewGroup(context, attrs) {

    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private var downX = 0f
    private var downY = 0f

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = ev.x; downY = ev.y
                // 先占位，父容器不得抢走这次手势
                parent?.requestDisallowInterceptTouchEvent(true)
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = abs(ev.x - downX)
                val dy = abs(ev.y - downY)
                if (dx > touchSlop && dx > dy) return true       // 横向意图明确，开始拦截
                if (dy > touchSlop && dy > dx) {
                    parent?.requestDisallowInterceptTouchEvent(false) // 交还给纵向父容器
                }
            }
        }
        return false
    }

    // 省略 onMeasure 与 onLayout：本例只关注拦截时机
}`,
      },
      {
        type: "h",
        text: "Window、DecorView 与真实的 attach 路径",
      },
      {
        type: "p",
        text: "setContentView 只是把布局 inflate 到 PhoneWindow 的 contentParent，DecorView 在 installDecor 时创建，包含系统栏背景、标题区和 content 容器。真正的 attach 发生在 ActivityThread.handleResumeActivity：它调用 WindowManager.addView，创建 ViewRootImpl，把 DecorView 挂到 WindowManagerGlobal，随后 requestLayout 触发第一次 traversal。所以 onResume 里 getWidth() 返回 0 不是 bug，而是时序——此时 View 还没 measure。要拿尺寸用 doOnPreDraw、OnLayoutChangeListener 或 ViewTreeObserver.OnGlobalLayoutListener。WindowInsets 也走这条链路：WindowCompat.setDecorFitsSystemWindows(window, false) 之后安全区由你根据 insets 自己处理，Android 15 起 targetSdk 35 强制 edge-to-edge，这一步从可选项变成了默认路径。",
      },
      {
        type: "p",
        text: "Insets 不是一种而是一组：systemBars、displayCutout、ime、systemGestures 各有各的消费方。键盘弹出时 ime insets 会变化，如果布局用固定 padding 而不是 WindowInsetsCompat 监听，就会出现输入框被遮挡；Android 11 起可以用 WindowInsetsAnimationCompat 跟随键盘做同步位移。正确姿势是在根布局消费一次，再通过 padding 或 offset 分发给需要避让的子树，而不是每个子 View 各自去读。Window 层还有一组容易混用的概念：WindowManager.LayoutParams 决定 DecorView 在屏幕上的位置、大小与 flag，windowSoftInputMode 决定键盘弹出时是 resize 还是 pan，setDecorFitsSystemWindows 决定内容是否延伸到系统栏下方。Dialog 与 PopupWindow 各自有独立的 Window 与 token，它们不参与 Activity 的 traversal，所以测量时机与 insets 分发都与页面不同。",
      },
      {
        type: "p",
        text: "RecyclerView 的缓存是 View 体系之上的复用协议：mAttachedScrap 与 mChangedScrap 处理布局期间的临时 detach，mCachedViews 按 position 缓存刚离屏的 View（默认 2 个），ViewCacheExtension 留给业务自定义，RecycledViewPool 按 viewType 存放已回收的 ViewHolder（每种默认 5 个）。前三层命中不需要重新 bind，只有进 Pool 的才需要重新绑定数据，这个差别直接决定了滑动时的 bind 次数，也解释了为什么 setItemViewCacheSize 比盲目调大 Pool 更有效。复用时还要清理状态：onViewRecycled 里取消图片请求、停止动画、移除监听器，onViewDetachedFromWindow 里暂停，onViewAttachedToWindow 里恢复。忘记清理的典型症状是“滑走再滑回来，图片闪一下旧图”，或者“动画在错误的条目上继续跑”。这些清理不是可选的优化，而是复用模型正确性的前提。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "onResume 里拿不到宽高是时序，不是 bug",
        text: "Activity 走到 onResume 时 DecorView 可能还没 attach，更没有 measure。需要尺寸就用 doOnPreDraw、OnGlobalLayoutListener 或 OnLayoutChangeListener，并注意一次布局可能触发多次回调，业务逻辑要判重。",
      },
      {
        type: "list",
        items: [
          "自定义 ViewGroup 是否转发 MeasureSpec，而不是写死宽高",
          "onDraw 里是否分配了 Paint、Rect 或字符串对象",
          "嵌套滚动是否优先用 NestedScrolling，而不是手写方向判断",
          "是否存在只改视觉属性却调用 requestLayout 的代码",
          "依赖宽高的首屏逻辑是否移到了 doOnPreDraw 或 OnLayoutChangeListener",
        ],
      },
    ],
    interview: [
      {
        q: "MeasureSpec 的三种模式分别是什么？ScrollView 里的 View 为什么收到 UNSPECIFIED？",
        a: "EXACTLY 表示父容器已经确定尺寸，子 View 必须接受；AT_MOST 表示给了上限，子 View 可以更小；UNSPECIFIED 表示父容器不限制，子 View 想要多大就多大，通常用于测量内容本身。ScrollView 的高度不确定（内容可以无限长），所以它给子 View 的高度 spec 是 UNSPECIFIED，让子 View 报告完整高度，再据此滚动。这也是为什么 ScrollView 里放 ListView 或 RecyclerView 且高度为 wrap_content 时高度会塌陷或一次性布局全部条目：可滚动控件在 UNSPECIFIED 下失去“只测量可见区域”的能力。正确做法是给固定高度、用 NestedScrollView 的非滚动场景，或者直接改用 LazyColumn。",
        level: "高频",
      },
      {
        q: "简述一次 ACTION_DOWN 到 ACTION_UP 的事件分发流程。",
        a: "Activity 的 dispatchTouchEvent 先交给 Window，再交给 DecorView，最终进入 ViewGroup.dispatchTouchEvent。ViewGroup 先判断 onInterceptTouchEvent，若拦截则交给自己 onTouchEvent；否则按 Z 序倒序遍历子 View，用 isTransformedTouchPointInView 做命中测试，把事件 transform 到子 View 坐标系后调用子 View.dispatchTouchEvent。某个子 View 消费了 DOWN 后，ViewGroup 记录 mFirstTouchTarget，后续 MOVE、UP 直接投给它，不再做命中测试；若没有子 View 消费，DOWN 会回到父容器自己的 onTouchEvent。UP 或 CANCEL 之后清空 target，下一次 DOWN 重新开始。面试追问常考 requestDisallowInterceptTouchEvent 的作用：它设置 FLAG_DISALLOW_INTERCEPT，使父容器在非 DOWN 事件中跳过 onInterceptTouchEvent。",
        level: "高频",
      },
      {
        q: "如何解决 ViewPager2 嵌套竖向 RecyclerView 的滑动冲突？",
        a: "先明确冲突类型：ViewPager2 是横向，RecyclerView 是纵向，轴向不同，理论上不该冲突，真正冲突往往发生在内层 RecyclerView 竖向滚动到边界后希望把手势交还给外层，或者外层是竖向容器。如果是轴向冲突，靠 onInterceptTouchEvent 的方向判断即可；如果是嵌套滚动，应该用 NestedScrollingChild3 与 NestedScrollingParent3 协作，让内层在边界时把剩余的 dy 交给外层，而不是自己写阈值。ViewPager2 内部是 RecyclerView，nested scroll 支持有限，常见做法是给内层加 requestDisallowInterceptTouchEvent 或在边界时手动放行。最省事的判断依据是：手指移动方向与容器滚动方向是否一致，以及内层是否已到达边界。",
        level: "进阶",
      },
      {
        q: "invalidate 与 requestLayout 的区别，什么时候会一起用？",
        a: "invalidate 标记 View 的脏区域，触发 draw，不会重新 measure 或 layout；requestLayout 打上 FORCE_LAYOUT 并向上传播到 ViewRootImpl，触发完整的 measure、layout、draw 三趟。改尺寸、内外边距、可见性（GONE 到 VISIBLE）、文本长度导致换行，都需要 requestLayout；只改颜色、alpha、绘制内容用 invalidate。修改 LayoutParams 必须 requestLayout，因为父容器要重新协商约束。两者一起用是常见的：比如 setText 之后既需要重新测量宽度又需要重绘，TextView 内部就会调用 requestLayout 加 invalidate。性能上要警惕在动画的每一帧调用 requestLayout。",
        level: "进阶",
      },
      {
        q: "setContentView 之后到界面显示，中间发生了什么？",
        a: "setContentView 调用 PhoneWindow.setContentView，必要时 installDecor 创建 DecorView，并把布局 inflate 进 android.R.id.content。ActivityThread.handleResumeActivity 阶段调用 WindowManager.addView，WindowManagerImpl 转给 WindowManagerGlobal，创建 ViewRootImpl 并把 DecorView 设置为它的 View；ViewRootImpl.setView 会 requestLayout，向 Choreographer 注册 CALLBACK_TRAVERSAL。下一个 vsync 到来时执行 performTraversals：performMeasure、performLayout、performDraw，draw 阶段通过 ThreadedRenderer 把 DisplayList 同步给 RenderThread，由 RenderThread 提交给 SurfaceFlinger 合成上屏。这也是为什么首帧时间要从 addView 算起，而不是从 onCreate 算起。",
        level: "系统",
      },
      {
        q: "RecyclerView 的四级缓存各解决什么问题？",
        a: "第一级 mAttachedScrap 与 mChangedScrap 服务于布局过程中的临时 detach：notifyItemChanged 后重新布局时，未变化的 ViewHolder 直接复用，不需要重新 bind。第二级 mCachedViews 按 position 缓存刚滑出屏幕的 ViewHolder，默认容量 2，命中时 position 未变、数据未变，也不需要 bind。第三级 ViewCacheExtension 是业务扩展点，官方没有默认实现，通常用于自定义的预加载或特殊复用策略。第四级 RecycledViewPool 按 viewType 存放 ViewHolder，每种默认 5 个，命中后必须重新 bind 并调用 resetInternalState。理解“哪一级命中不 bind”就能解释为什么微调 cache size 比调 Pool 更能减少卡顿。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "父容器宽度为 EXACTLY(1080)，子 View 的宽度是 wrap_content，子 View 收到的 width MeasureSpec 是？",
        options: ["EXACTLY(1080)", "AT_MOST(1080)", "UNSPECIFIED(0)", "AT_MOST(0)"],
        answer: 1,
        explanation: "getChildMeasureSpec 的规则：父为 EXACTLY 且子为 wrap_content 时，子得到 AT_MOST(父尺寸)，即子 View 最大可以占满父容器，但不能超过。",
      },
      {
        q: "某个子 View 在 ACTION_DOWN 时 onTouchEvent 返回了 false，接下来会发生什么？",
        options: [
          "父容器继续把后续 MOVE 派发给该子 View",
          "系统立即触发 ACTION_CANCEL 并重新做命中测试",
          "父容器会强制调用该子 View 的 performClick",
          "该子 View 不会再收到这一手势序列的后续事件，DOWN 会回到父容器的 onTouchEvent",
        ],
        answer: 3,
        explanation: "DOWN 没有被任何子 View 消费时，ViewGroup 会把 DOWN 交给自己的 onTouchEvent，且 mFirstTouchTarget 为空，后续 MOVE、UP 不再派发给子 View。这也是自定义 View 必须处理 DOWN 并返回 true 的原因。",
      },
      {
        q: "关于 ViewRootImpl 的 performTraversals，下列说法正确的是？",
        options: [
          "它在 Activity.onCreate 中被同步调用",
          "它由 Choreographer 在 vsync 回调中驱动，且只在有遍历请求时执行",
          "它每次都会无条件重新测量整棵视图树",
          "它运行在 RenderThread 上",
        ],
        answer: 1,
        explanation: "scheduleTraversals 向 Choreographer 注册 CALLBACK_TRAVERSAL，在下一个 vsync 执行 performTraversals；它会根据 mLayoutRequested 等标记决定是否 measure/layout，且运行在主线程，RenderThread 只负责执行已录制的绘制命令。",
      },
    ],
  },
  {
    id: "recyclerview-performance",
    domainId: "android-app",
    module: "组件与状态",
    title: "RecyclerView 性能：缓存、预取与差量更新",
    subtitle: "把每一帧的主线程预算花在绑定上，而不是浪费在重复的测量与回收上。",
    minutes: 42,
    difficulty: 3,
    tags: ["RecyclerView", "DiffUtil", "预取", "嵌套滑动"],
    keyPoints: [
      "缓存分四级：Scrap 与 CachedViews 命中不 bind，Pool 命中必须 bind",
      "mCachedViews 默认只有 2 个，按 position 命中，容量比 Pool 更影响回滚体验",
      "GapWorker 预取在主线程滚动事件中执行，不能解决 bind 里的 IO",
      "DiffUtil 计算随差异量增长，必须放到后台线程并传不可变快照",
      "垂直 RecyclerView 套垂直 RecyclerView 是反模式，应改用 ConcatAdapter",
    ],
    sections: [
      {
        type: "p",
        text: "列表卡顿的根因几乎从来不是“RecyclerView 太慢”，而是每一帧的主线程预算被绑定、测量或渲染吃掉了。RecyclerView 的设计目标是把“有多少数据”与“有多少 View”解耦：屏幕上只有十几条 ViewHolder 在轮转，滚动时不断把离屏的回收、把将要出现的重新绑定。理解这套轮转的成本结构，才知道优化应该落在哪一步，而不是盲目调参。先建立一个可信基准：同一台设备、release 构建、固定数据量、固定滚动脚本，记录 bind 次数、平均帧时长与 p99。没有基准时，任何“感觉流畅了”的判断都不可信，因为列表性能对数据形态、图片尺寸、字体缩放极其敏感，同一段代码在不同数据集上可以差出十倍。",
      },
      {
        type: "h",
        text: "四级缓存是四种成本不同的复用",
      },
      {
        type: "p",
        text: "mAttachedScrap 与 mChangedScrap 保存布局过程中被临时 detach 的 ViewHolder，按 position 索引，用于 notifyItemChanged 后让未变化的条目直接复用；mChangedScrap 只服务于需要播放变化动画的条目。mCachedViews 保存刚滑出屏幕的 ViewHolder，默认容量 2，命中条件是 position 一致且数据未被标记为 dirty，因此不需要重新 bind，这也是“滑回去一瞬间就出现”的原因。ViewCacheExtension 是官方留出的业务扩展点，没有默认实现。真正的大池子是 RecycledViewPool，按 viewType 存放，每种默认 5 个，命中后必须重新绑定并调用 resetInternalState。调参时要先判断瓶颈在“回滚时重新 bind”还是“首次出现时 bind 太慢”，前者调 cachedViews，后者只能优化 bind 本身。还有两个与缓存配合的开关值得知道。setHasStableIds(true) 让 RecyclerView 用 getItemId 而不是 position 跟踪条目，动画与局部刷新更准确，代价是 id 必须全局唯一且稳定；id 若随内容变化，动画会错乱。notifyDataSetChanged 会让全部缓存失效并跳过差量计算，等于放弃整套优化，除了“整表替换且不需要动画”的场景，都应该用具体 notify 或 DiffUtil。切换数据源时不要直接 setAdapter 换新对象，那会清空全部缓存并重建，正确做法是让同一个 Adapter 持有可替换的 List，或用 ConcatAdapter 组合。setAdapter(null) 常用于“数据未就绪”的占位，但它会触发一次完整回收，频繁切换会带来抖动，更平滑的做法是空列表加一个占位条目。",
      },
      {
        type: "table",
        headers: ["层级", "默认容量", "命中是否重新 bind", "失效条件"],
        rows: [
          ["mAttachedScrap / mChangedScrap", "当前屏幕条目", "否", "布局结束或条目被移除"],
          ["mCachedViews", "2", "否", "position 或 viewType 变化、超出容量"],
          ["ViewCacheExtension", "业务自定义", "由实现决定", "由实现决定"],
          ["RecycledViewPool", "每种 viewType 5 个", "是", "viewType 不匹配、Pool 被清空"],
        ],
      },
      {
        type: "p",
        text: "预取（prefetch）是 25.1 之后加入的机制：GapWorker 在主线程处理滚动事件时，根据当前速度估算即将进入屏幕的 position，提前调用 LayoutManager 的 collectPrefetchPositions，把 bind 分摊到前面的若干帧里，避免条目“突然出现时”集中绑定造成掉帧。它有两个容易被误解的点：预取发生在主线程，不是后台线程，所以 bind 里的磁盘读、图片解码、JSON 解析照样会卡；预取的条目数量受速度影响，快速 fling 时仍然可能来不及，此时更重要的是让 bind 足够轻，而不是加大预取。预取只对实现了 collectPrefetchPositions 的 LayoutManager 生效，LinearLayoutManager 与 GridLayoutManager 已实现，自定义 LayoutManager 需要自己补；没有实现时，打开 isItemPrefetchEnabled 也不会有效果。预取数量还受速度与方向影响，快速反向 fling 时预取可能全部落空，这正是“首屏慢”和“fling 掉帧”要用不同手段解决的原因。",
      },
      {
        type: "code",
        title: "ListAdapter + payload 局部刷新",
        language: "kotlin",
        code: `data class Row(val id: String, val title: String, val unread: Boolean)

class RowAdapter : ListAdapter<Row, RowVH>(Diff) {

    private object Diff : DiffUtil.ItemCallback<Row>() {
        override fun areItemsTheSame(a: Row, b: Row) = a.id == b.id
        override fun areContentsTheSame(a: Row, b: Row) = a == b
        // 只有未读状态变化时给出 payload，让绑定只改一个控件
        override fun getChangePayload(a: Row, b: Row): Any? =
            if (a.unread != b.unread) PAYLOAD_UNREAD else null
    }

    override fun onBindViewHolder(holder: RowVH, position: Int, payloads: List<Any>) {
        if (payloads.isEmpty()) {
            super.onBindViewHolder(holder, position, payloads) // 全量绑定
        } else {
            holder.renderUnread(currentList[position].unread)
        }
    }

    // 省略 onCreateViewHolder 与 ViewHolder 定义：这里只关注差量与 payload

    companion object { const val PAYLOAD_UNREAD = "unread" }
}`,
      },
      {
        type: "p",
        text: "DiffUtil 本质是 Myers 差分，复杂度与差异量相关，最坏情况下接近 O(N²)，所以绝不能在主线程对几千条数据做计算。AsyncListDiffer 把计算放到后台线程，主线程只负责 dispatch 更新，ListAdapter 是它的封装。三个坑必须知道：第一，submitList 传入同一个 list 实例时，differ 认为没有变化直接返回，原地修改集合内容不会刷新 UI；第二，传入的列表若在后台计算期间被外部修改，diff 结果会错乱甚至越界，所以要传不可变副本；第三，areContentsTheSame 用引用比较会让所有条目都判定为变化，导致全量重绑。正确姿势是稳定 id 做 areItemsTheSame，data class 的值相等做 areContentsTheSame。DiffUtil 还有个常被忽略的参数 detectMoves：开启后能识别条目移动，动画更自然，但计算成本更高。列表以插入删除为主时值得开，以内容更新为主时可以关掉换速度。另一个细节是 areContentsTheSame 只应比较真正影响渲染的字段，把“最后更新时间”这类不参与展示的字段排除，否则每次后台同步都会触发全量重绑。",
      },
      {
        type: "h",
        text: "卡顿的真实来源",
      },
      {
        type: "p",
        text: "把列表掉帧拆开看只有五类。一是 bind 里做重活：图片解码、字符串格式化、正则、新建 DateFormat、同步查询数据库。二是条目布局层级过深，或者用了 wrap_content 让测量成本翻倍。三是条目高度不固定，滚动时无法用平均高度估算偏移，导致滚动条跳动与额外的布局。四是 ItemAnimator 在 notifyDataSetChanged 之后跑全量动画，或者变化动画导致 mChangedScrap 无法复用。五是过度绘制与昂贵的裁剪：圆角、阴影、clipToOutline 在低端机上都是真实开销。修复顺序应该是先让 bind 变成纯绑定，再固定高度，最后才考虑 payload 与缓存调参。",
      },
      {
        type: "code",
        title: "按场景调参，而不是全局拉满",
        language: "kotlin",
        code: `recyclerView.apply {
    // 只有内容变化不影响自身尺寸时才可开启，否则会跳过 requestLayout 导致错位
    setHasFixedSize(true)

    // 关闭变化动画可以避免 mChangedScrap 路径，局部刷新更快
    itemAnimator = DefaultItemAnimator().apply { supportsChangeAnimations = false }

    // 单一 viewType 且条目较重时，加大 cachedViews 比加大 Pool 更有效
    setItemViewCacheSize(20)

    (layoutManager as LinearLayoutManager).apply {
        isItemPrefetchEnabled = true
        // 仅当该列表嵌套在另一个滚动容器中时才有意义：首屏前预取 4 条
        initialPrefetchItemCount = 4
    }

    recycledViewPool.setMaxRecycledViews(TYPE_HEADER, 2)
}`,
      },
      {
        type: "p",
        text: "嵌套滑动是另一个高频追问。RecyclerView 作为子控件时实现 NestedScrollingChild3，把未消费的 dy 交给 CoordinatorLayout，AppBarLayout.Behavior 在 onNestedPreScroll 里先消费，形成“上滑收起头部”的效果；作为父控件时实现 NestedScrollingParent3，才能正确支持内层的 fling 传递。垂直 RecyclerView 里再套一个垂直 RecyclerView 是反模式：内层高度无法确定、两层复用池互相干扰、fling 传递断裂，最终表现为“滑不动”或“滑到一半停住”。正确做法是用 ConcatAdapter 把多个数据源拼成一个列表，或把 section 做成不同的 viewType。ConcatAdapter 解决了 viewType 冲突，但 stable id 仍需全局唯一，否则两个子 Adapter 的同 id 条目会互相干扰动画；它也不解决“内层需要独立滚动”的需求，那属于另一种交互模型。判断标准是内外层是否共享同一套滚动位置与回收池：共享就合并，不共享才考虑嵌套，并显式处理滑动传递与边界。viewType 的数量也要控制。每种 viewType 在 Pool 里默认保留 5 个 ViewHolder，类型越多，闲置内存越多；把差异不大的条目合并成一种类型、在 bind 里按需渲染，通常比给每种状态都建一个 viewType 更省。反过来，差异很大却硬合并，会导致 bind 里出现大量条件分支与错位的复用，需要按实际测量取舍。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "wrap_content 的 RecyclerView 会让回收失效",
        text: "高度为 wrap_content 且父容器给的是 UNSPECIFIED 时，RecyclerView 会测量全部条目来确定自身高度，等于把列表变成一次性全量布局，同时失去预取与回收的意义。要么给确定高度，要么改用 LazyColumn。",
      },
      {
        type: "p",
        text: "观测手段要分层。开发期用 Layout Inspector 看条目层级与测量次数，用 Profile GPU Rendering 看每帧的绘制柱状图；可重复的量化用 Macrobenchmark 的 FrameTimingMetric 取 p50、p90、p99，注意必须跑 release 并带 Baseline Profile，否则数据没有参考价值。线上用 JankStats 采集每一帧是否超时，并附加当前页面与滚动状态，才能回答“哪个页面在什么操作下掉帧”。Perfetto 则用来把 bind、measure、draw 与 RenderThread 的时间线对齐，判断是主线程还是渲染线程的问题。",
      },
      {
        type: "list",
        items: [
          "bind 中是否还有 IO、图片解码、格式化或同步查询",
          "条目高度是否固定，是否使用了 wrap_content",
          "submitList 是否传入了不可变副本，是否复用了同一个实例",
          "是否存在垂直列表嵌套垂直列表，能否改为 ConcatAdapter",
          "缓存与预取参数是否基于测量结果调整，而不是凭感觉拉满",
        ],
      },
    ],
    interview: [
      {
        q: "RecyclerView 的四级缓存分别是什么？为什么滑回去时有时不需要重新 bind？",
        a: "第一级是 mAttachedScrap 与 mChangedScrap，保存布局过程中被临时 detach 的 ViewHolder，用于局部刷新时避免重建；第二级 mCachedViews 按 position 缓存刚离屏的 ViewHolder，默认容量 2，命中的前提是 position 与 viewType 都没变，因此可以直接复用已绑定的视图；第三级 ViewCacheExtension 是业务扩展点；第四级 RecycledViewPool 按 viewType 存放，每种默认 5 个，取出后必须重新 bind。滑回去不需要 bind，是因为条目还在 mCachedViews 里且 position 未变。一旦滑出更远、缓存被挤出，就只能从 Pool 取，重新绑定数据。理解这条成本差异，才能解释为什么“只改 cachedViews 就能明显改善回滚体验”。",
        level: "高频",
      },
      {
        q: "DiffUtil 的原理是什么？AsyncListDiffer 有哪些使用陷阱？",
        a: "DiffUtil 基于 Myers 差分算法，把旧列表和新列表的最长公共子序列找出来，推导出插入、删除、移动、变化四类操作，复杂度与差异量相关，最坏接近 O(N²)。AsyncListDiffer 把计算放在后台线程，主线程只做 dispatch，ListAdapter 是它的便捷封装。陷阱有三个：传入同一个 list 实例时 differ 会直接返回，原地修改不会刷新；后台计算期间外部修改列表会导致结果错乱，必须传不可变副本；areContentsTheSame 若用引用比较，所有条目都会被判定为变化，触发全量重绑。工程上还应给 getChangePayload 返回有意义的局部更新标记，并注意 submitList 的版本号机制会丢弃过期的计算结果。",
        level: "高频",
      },
      {
        q: "预取是怎么工作的？它能解决 bind 中的网络或磁盘请求吗？",
        a: "预取由 GapWorker 驱动，RecyclerView 在处理滚动事件时根据当前速度估算接下来会进入屏幕的 position，提前调用 LayoutManager 的 collectPrefetchPositions，把对应 ViewHolder 的创建与绑定提前到当前帧或前几帧完成。它发生在主线程，只是把工作量在时间上摊开，并没有换线程，所以 bind 里的磁盘读、图片解码、JSON 解析依旧会阻塞主线程，只是可能提前阻塞。真正要解决这类问题，必须把重活移出 bind：图片用异步加载并先占位，数据在 ViewModel 层预处理，复杂文本预格式化。预取的价值在于削峰，让快速滑动时的绑定不再集中在一帧里。",
        level: "进阶",
      },
      {
        q: "线上反馈列表卡顿，你会怎么定位？",
        a: "先确认场景与设备分布：是首屏、快速 fling 还是回滚，集中在低端机还是全机型，这决定是渲染瓶颈还是绑定瓶颈。然后在 release 构建上用 Macrobenchmark 复现，取 FrameTimingMetric 的 p90 与 p99，确认掉帧率与具体帧耗时。接着用 Perfetto 抓 trace，把 doFrame 切片拆成 input、animation、traversal，看时间花在 measure、layout 还是 draw，并对照 RenderThread 的 DrawFrame 判断是否 GPU 侧问题。开发期还可以用 Layout Inspector 的测量次数与层级深度验证布局成本。线上则依赖 JankStats 按页面归因，并附带滚动状态，才能把“卡”变成可复现的指标。",
        level: "进阶",
      },
      {
        q: "为什么垂直 RecyclerView 嵌套垂直 RecyclerView 是反模式？替代方案是什么？",
        a: "外层收到 UNSPECIFIED 或有限高度时，内层要么塌陷成 0 高，要么被要求测量全部条目，回收与预取同时失效；两层各自维护 RecycledViewPool，滚动时无法共享复用；嵌套滑动的 dy 传递在边界处容易断裂，fling 会在内层结束时突然停住。此外内层的 adapter position 与外层混在一起，局部刷新和动画都会变得难以推理。替代方案优先是 ConcatAdapter：把多个 Adapter 拼成一个列表，共享同一套回收与预取，viewType 由 ConcatAdapter 内部隔离，stable id 需要全局唯一。次选是把 section 做成不同 viewType 的单一 Adapter。只有当内层确实是独立滚动区域（例如横向轮播）时才考虑嵌套，并显式处理嵌套滑动。",
        level: "系统",
      },
      {
        q: "局部刷新时 ItemAnimator 与 mChangedScrap 有什么关系？什么情况下应该关掉变化动画？",
        a: "notifyItemChanged 之后，如果 ItemAnimator 的 canReuseUpdatedViewHolder 返回 false，旧 ViewHolder 会被放进 mChangedScrap，新 ViewHolder 走正常创建流程，这样才能对同一个 position 播放“旧内容淡出、新内容淡入”的变化动画。代价是这一条目相当于重建，绑定与布局都要重来，在快速滚动或高频刷新时是明显开销。当列表以“数据流式更新”为主、动画收益很小时，把 supportsChangeAnimations 设为 false 可以让变化条目走 mAttachedScrap 路径，直接复用并重新绑定，省掉一次 ViewHolder 创建。判断依据是变化频率与动画对理解的价值，而不是默认开启。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "RecyclerView 的 mCachedViews 默认容量是多少？",
        options: ["2", "5", "10", "与屏幕可见条目数相同"],
        answer: 0,
        explanation: "mCachedViews 默认容量为 2，可以通过 setItemViewCacheSize 调整；RecycledViewPool 才是每种 viewType 默认 5 个。两者容量语义不同，前者命中不 bind，后者命中必须 bind。",
      },
      {
        q: "下列哪种情况一定会导致 ViewHolder 重新执行 onBindViewHolder？",
        options: [
          "ViewHolder 命中 mAttachedScrap",
          "ViewHolder 命中 mCachedViews 且 position 未变",
          "ViewHolder 从 RecycledViewPool 中取出",
          "ViewHolder 命中 ViewCacheExtension 且扩展返回了缓存",
        ],
        answer: 2,
        explanation: "RecycledViewPool 中的 ViewHolder 已经与数据解绑，取出后必须重新绑定并 resetInternalState；前三层缓存的前提都是 position 与数据未变，可以直接复用。",
      },
      {
        q: "对同一个 MutableList 实例做 clear 加 addAll 后再 submitList，最可能发生什么？",
        options: [
          "正常触发 diff 并刷新列表",
          "抛出 ConcurrentModificationException",
          "RecyclerView 自动调用 notifyDataSetChanged",
          "因为传入的是同一实例，differ 直接返回，UI 不更新",
        ],
        answer: 3,
        explanation: "AsyncListDiffer 在 submitList 时先比较新旧列表引用，相同则视为无变化直接返回，不会重新 diff。正确做法是提交一份新的不可变副本，让引用变化触发差量计算。",
      },
    ],
  },
  {
    id: "compose-state",
    domainId: "android-app",
    module: "组件与状态",
    title: "Compose 状态：快照、重组与副作用",
    subtitle: "重组不是重绘，优化的核心是让状态读取发生在尽可能小的作用域里。",
    minutes: 40,
    difficulty: 3,
    tags: ["Compose", "Snapshot", "重组", "单向数据流"],
    keyPoints: [
      "状态读取被快照系统追踪，写入只标脏读取它的那个重组作用域",
      "remember 跨重组不跨配置变更，rememberSaveable 走 Bundle",
      "effect 在组合应用之后运行，不能在组合函数体里直接发请求",
      "Kotlin 2.0 起 strong skipping 默认开启，不稳定参数按引用比较",
      "逐帧写 state 的动画应改用 graphicsLayer 的 lambda 版本",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 的重组不是“重新渲染整棵 UI”，而是按作用域重启那些读取了变化状态的 composable。运行时用 SlotTable 记录每个 composable 的调用位置与 remember 的值，状态读取被 Snapshot 系统追踪：读发生在哪个 scope，写就会把那个 scope 标脏。所以性能优化的核心不是“少写 state”，而是“让读的范围尽量小”，这与 View 体系里缩小 invalidate 区域是同一个思路。还要分清层次：重组只负责算出新的 UI 描述，之后的布局与绘制是另一套流程。重组次数多不一定掉帧，但如果重组导致大量节点被替换，measure 与 draw 会跟着变贵。所以观察指标要分开看：重组次数、布局节点数、绘制耗时，三者对应不同的修复手段，混在一起讨论只会得出“感觉有点卡”的结论。",
      },
      {
        type: "h",
        text: "快照系统决定了重组的最小单位",
      },
      {
        type: "p",
        text: "mutableStateOf 返回的 MutableState 是快照感知的：读取时把当前观察者登记到读集合，写入时生成新快照并通知观察者。Compose 在一次组合中使用可变的 Snapshot，只有 apply 之后变化才对 UI 可见，这也是为什么在组合过程中同步修改 state 会抛异常或延迟一帧。重组由 Recomposer 驱动，它在收到 apply 通知后把脏 scope 加入队列，在下一帧通过 AndroidUiDispatcher 执行。scope 的边界由编译器插入的 restart 组决定：一个 composable 函数如果参数稳定且没有读取变化的状态，就可以被跳过，连函数体都不执行。快照系统还提供冲突检测：在组合过程中读取某个 state，又在同一快照里写入它，Compose 会抛异常或让这一帧结果不确定；跨线程写入必须通过 Snapshot.withMutableSnapshot 或状态对象的线程安全 API。理解这一点，就不会在 composition 里直接给 state 赋值，也不会在后台线程随意改 UI 状态。",
      },
      {
        type: "p",
        text: "remember 只跨重组，不跨配置变更与进程死亡；rememberSaveable 把值写进 SavedStateRegistry 的 Bundle，因此要求类型可被 Bundle 序列化，或者提供自定义 Saver。ViewModel 跨配置变更，但要配合 SavedStateHandle 才能跨进程死亡。三者不是替代关系，而是三种生命周期的容器，选错就会出现“旋转后输入框清空”或“Bundle 里塞了大对象导致 TransactionTooLargeException”。经验分法是：列表与请求结果放 ViewModel，瞬时 UI 状态（展开、选中、草稿）放 rememberSaveable，纯动画中间值与派生计算放 remember。需要保存复杂对象时，rememberSaveable 要求提供 Saver：listSaver 与 mapSaver 可以把对象拆成可序列化字段，再在恢复时重建。常见错误是直接把 data class 塞进去，编译能过，运行到保存阶段才崩，因为 Bundle 不认识这个类型。判断标准很简单：这个类型能否被 Bundle 的 putParcelable 或基本类型承载，不能就必须写 Saver。",
      },
      {
        type: "p",
        text: "把状态读取下沉到叶子，是最有效的重组优化。如果在一个包含列表与头部的屏幕级 composable 里读取了滚动相关的 state，那么每次滚动都会重组整个屏幕；把读取移到真正需要它的子 composable，重组范围就收敛到一个节点。同理，用 derivedStateOf 把“多个 state 的派生结果”包起来，只有派生值变化时才触发读取方重组，而不是上游每次变化都触发。注意 derivedStateOf 只能观察 State 对象，普通参数不会触发重算。与 derivedStateOf 搭配的是 snapshotFlow：它把 State 的读取转成 Flow，在快照应用后发射，适合把滚动位置、输入内容这类高频变化转成可去抖的数据流。典型用法是 snapshotFlow 读取 firstVisibleItemIndex，再 distinctUntilChanged 后收集，比在组合里读值再发请求更可控，也不会因为一次布局变化触发多次请求。另一个容易踩的坑是集合类型：mutableStateListOf 返回的是 SnapshotStateList，增删元素会精确通知读取该列表的 scope；而把普通 List 放进 mutableStateOf 后原地 add，引用没变，Compose 认为没有变化。要用普通集合时，必须整体替换成新实例，代价是任何一次修改都会让读取整个列表的组件重组。",
      },
      {
        type: "code",
        title: "状态提升 + 只在叶子读取状态",
        language: "kotlin",
        code: `class SearchViewModel : ViewModel() {
    private val _query = MutableStateFlow("")
    val query: StateFlow<String> = _query.asStateFlow()

    private val _results = MutableStateFlow<List<Row>>(emptyList())
    val results: StateFlow<List<Row>> = _results.asStateFlow()

    fun onQueryChange(value: String) { _query.value = value }
}

@Composable
fun SearchRoute(vm: SearchViewModel = viewModel()) {
    val query by vm.query.collectAsStateWithLifecycle()
    val results by vm.results.collectAsStateWithLifecycle()
    SearchScreen(query = query, results = results, onQueryChange = vm::onQueryChange)
}

// 无状态组件：输入输出明确，便于预览与测试
@Composable
fun SearchScreen(query: String, results: List<Row>, onQueryChange: (String) -> Unit) {
    Column {
        TextField(value = query, onValueChange = onQueryChange)
        LazyColumn {
            items(results, key = { it.id }) { row -> RowItem(row) } // key 必须稳定
        }
    }
}`,
      },
      {
        type: "table",
        headers: ["容器", "跨重组", "跨配置变更", "跨进程死亡", "典型用途"],
        rows: [
          ["remember", "是", "否", "否", "动画对象、派生值"],
          ["rememberSaveable", "是", "是", "是（写入 Bundle）", "输入草稿、展开状态"],
          ["ViewModel", "是", "是", "否", "页面数据、请求结果"],
          ["SavedStateHandle", "是", "是", "是", "恢复所需的最小参数"],
          ["Room / DataStore", "是", "是", "是", "需要长期保留的用户数据"],
        ],
      },
      {
        type: "h",
        text: "副作用 API 的分工",
      },
      {
        type: "p",
        text: "LaunchedEffect 用于“随 key 启动、随 key 变化取消”的挂起工作，协程随 composable 离开组合自动取消；DisposableEffect 用于必须成对注册与注销的资源，比如监听器、广播、传感器，onDispose 是唯一可靠的清理点；SideEffect 在每次成功重组后同步执行，适合把 Compose 状态推给非 Compose 对象；rememberCoroutineScope 给事件回调用的作用域，随组合销毁。所有 effect 都在快照应用之后运行，所以不要在组合函数体里发请求、改 state 或调用 suspend 函数，那会引发不可预测的重组循环。DisposableEffect 的清理时机同样重要：key 变化与离开组合都会触发 onDispose，而 onDispose 不能挂起，需要异步清理时要另起协程。注册与注销必须严格成对，否则会出现监听器被注册两次，或者界面销毁后仍在收广播，后者在崩溃日志里往往指向一个已经 detach 的 View。事件回调里的协程要用 rememberCoroutineScope 而不是在组合中直接 launch：前者随组合销毁而取消，后者会在每次重组时创建新的协程且无人取消。同理，点击回调里启动的动画、请求、延时任务都应绑定这个 scope，否则页面退出后仍会执行，访问到已经销毁的状态。",
      },
      {
        type: "code",
        title: "用 rememberUpdatedState 避免协程被重启",
        language: "kotlin",
        code: `@Composable
fun Banner(adId: String, onClick: () -> Unit) {
    // onClick 每次重组都是新 lambda，若直接作为 key 会让下面的协程反复取消重启
    val latestClick by rememberUpdatedState(onClick)

    LaunchedEffect(adId) {
        delay(5_000)
        latestClick() // 读到的是最新回调，但协程从未重启
    }

    // 逐帧动画不要写 state，改用 lambda 版本直接改层属性，跳过重组
    Box(
        Modifier.graphicsLayer {
            alpha = 0.8f
            translationY = 12f
        },
    ) {
        // 内容本身不参与重组，只有图层属性在变
    }
}`,
      },
      {
        type: "p",
        text: "单向数据流在 Compose 里有一条硬约束：参数必须可比较且稳定，composable 才可能被跳过。Compose 编译器根据类型稳定性决定 skippable：所有参数稳定（不可变 data class、基本类型、稳定集合），才可跳过。Kotlin 2.0 起 Compose 编译器默认开启 strong skipping，不稳定参数改为引用相等比较、lambda 自动 remember，可跳过性大幅提升；但引用相等意味着你原地修改了可变对象的内容、引用没变时 UI 不会更新。所以仍推荐用 @Immutable 的 data class 加 kotlinx.collections.immutable 的持久化集合，让“不可变”成为类型层面的承诺而不是口头约定。跨模块时编译器无法推断稳定性，可以在 Compose 编译器配置里指定 stabilityConfigurationFile，把已知不可变的类列入白名单；也可以用 @Stable 标注接口，但要确保 equals 与内容一致，否则跳过逻辑会出错。这类配置是性能与正确性之间的契约，改类型时必须同步维护，否则会变成“明明数据变了界面不刷新”的悬案。",
      },
      {
        type: "p",
        text: "常见失败模式有五种。把滚动 state 提到屏幕级导致整屏重组；在 items 里用 index 做 key，插入数据后条目状态错位；在组合中做 IO 或创建重量级对象；Modifier 链每次重组重建，复杂链应 remember；以及用 animateFloatAsState 驱动高频动画，每帧写一次 state 就触发一次重组。最后一种最容易被忽略：动画本身的成本不在绘制，而在每帧的重组与快照通知。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先看重组次数，再谈优化",
        text: "Layout Inspector 可以显示每个 composable 的重组与跳过次数；编译期可以开启 Compose compiler reports 看哪些函数是 skippable、哪些参数不稳定。没有这两个数据就调参，通常只是把问题挪到别处。",
      },
      {
        type: "list",
        items: [
          "屏幕级 composable 是否读取了只被局部使用的 state",
          "items 是否提供了稳定且全局唯一的 key",
          "remember 的 key 是否真的需要，是否误把每次新建的对象当 key",
          "LaunchedEffect 是否把频繁变化的回调当成了 key",
          "高频动画是否走了 graphicsLayer 而非逐帧 state",
        ],
      },
    ],
    interview: [
      {
        q: "Compose 的重组是如何被触发的？为什么说它是“按作用域”的？",
        a: "状态读取被 Snapshot 系统记录：某个 composable 在执行期间读取了 MutableState，这个读取就登记到当前重组作用域的观察者集合里。写入发生时生成新的快照，apply 之后通知这些观察者，Recomposer 把对应的 scope 标脏并在下一帧重新执行。因为记录的是“哪个 scope 读了哪个 state”，所以只有读了变化状态的那部分会被重启，兄弟节点和父节点不一定重组。作用域边界由编译器插入的 restart 组决定，这也是为什么把状态读取下沉到叶子能显著减少重组。需要注意，父级重组仍可能导致子级被重新调用，是否能跳过取决于参数稳定性与编译器生成的跳过逻辑。",
        level: "高频",
      },
      {
        q: "remember、rememberSaveable、ViewModel 分别在什么场景使用？",
        a: "remember 把值存在 SlotTable 中，随组合存在而存在，适合动画对象、派生计算结果这类不需要跨配置变更的东西。rememberSaveable 会把值写进 SavedStateRegistry 的 Bundle，因此能跨旋转和进程死亡，适合输入框草稿、展开状态、选中项这类小而重要的 UI 状态，但要求类型可序列化或提供 Saver。ViewModel 跨配置变更、不跨进程死亡，适合页面数据与请求结果；要跨进程死亡需要配合 SavedStateHandle。判断依据是这份状态的生命周期应该跟谁走：跟组合、跟界面实例、跟页面，还是跟用户数据。",
        level: "高频",
      },
      {
        q: "LaunchedEffect、DisposableEffect、SideEffect 的区别是什么？",
        a: "LaunchedEffect 在进入组合时启动一个协程，key 变化时取消旧协程并启动新的，离开组合时取消，适合加载数据、轮询、监听 Flow。DisposableEffect 在进入组合时执行一次，在离开或 key 变化时调用 onDispose，适合注册与注销必须成对的资源，比如广播接收器、传感器监听、LifecycleObserver。SideEffect 在每次成功重组后同步执行，不涉及协程，适合把当前状态同步给外部对象，比如更新分析埋点的当前页面。三者共同点是都在快照应用之后运行，区别在于生命周期语义与是否挂起。用错时的典型症状是：用 SideEffect 发请求导致每次重组都请求一次，或用 LaunchedEffect 注册监听却没有对应的注销。",
        level: "进阶",
      },
      {
        q: "什么是 strong skipping？它改变了什么，又没改变什么？",
        a: "strong skipping 是 Compose 编译器的一项优化，从 Kotlin 2.0 的 Compose 编译器开始默认开启。它把不稳定参数的比较方式从“永远视为变化”改成引用相等比较，并自动 remember 传入的 lambda，使更多 composable 变成可跳过。它改变的是跳过判定，让列表项、回调和普通 data class 参数不再必然导致重组；它没有改变的是数据不可变的语义：如果对象被原地修改而引用不变，Compose 会认为没有变化，UI 不会刷新。所以 strong skipping 降低了优化门槛，但不能替代 @Immutable 与持久化集合。另外它对跨模块的稳定性推断仍依赖类型声明，公开 API 应显式标注稳定性。",
        level: "进阶",
      },
      {
        q: "如何定位一个 Compose 页面的卡顿？",
        a: "先用 Layout Inspector 的重组计数确认是否有大范围或高频重组，再用 Compose compiler reports 检查关键 composable 是否 skippable、哪个参数不稳定。如果重组次数正常但仍然掉帧，就用 Perfetto 看主线程的 measure、layout、draw 与 RenderThread 的耗时，区分是组合问题还是绘制问题。列表场景要确认 key 是否稳定、item 是否可跳过、图片是否异步加载。可量化的回归用 Macrobenchmark 的 FrameTimingMetric，在 release 加 Baseline Profile 的构建上跑，避免 debug 构建的假数据。线上则依赖 JankStats 与自定义的帧耗时埋点。",
        level: "系统",
      },
      {
        q: "Compose 的状态与 Flow 如何配合？collectAsStateWithLifecycle 解决了什么问题？",
        a: "collectAsState 会在组合期间持续收集 Flow，但收集本身不感知生命周期：应用进入后台后，如果上游是无限流或数据库观察，仍会继续工作并触发重组。collectAsStateWithLifecycle 把收集绑定到 Lifecycle，默认在 STARTED 时收集、STOPPED 时停止，配合 repeatOnLifecycle 的语义，避免后台耗电与无意义的重组。它带来一个副作用：停止期间上游若使用 WhileSubscribed，会触发上游取消，恢复时需要重新订阅，因此 ViewModel 侧通常设置 5 秒的停止宽限期来覆盖旋转与短暂切后台。选择哪一个取决于数据源的成本：一次性状态用 collectAsState 足够，持续观察的数据源应使用带生命周期的版本。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在一个屏幕级 composable 中读取了 LazyListState.firstVisibleItemIndex，最可能的后果是？",
        options: [
          "只有列表项会重组",
          "不会触发任何重组，因为 state 读取是惰性的",
          "每次滚动都让整个屏幕级 composable 重组",
          "编译期报错，要求使用 derivedStateOf",
        ],
        answer: 2,
        explanation: "状态读取登记在读取发生的作用域上。屏幕级 composable 读取滚动位置后，滚动引起的 state 变化会把它标脏，导致整屏重组，而不是只重组列表。把读取下沉到需要它的叶子节点可以避免。",
      },
      {
        q: "rememberSaveable 保存的数据最终去了哪里？",
        options: [
          "ViewModel 的内存缓存",
          "SavedStateRegistry 管理的 Bundle",
          "应用的 SharedPreferences",
          "Compose 的 SlotTable，仅存在内存中",
        ],
        answer: 1,
        explanation: "rememberSaveable 通过 SaveableStateRegistry 把值写入 SavedStateRegistry 的 Bundle，因此能跨配置变更与进程死亡；类型必须可被 Bundle 序列化，或提供自定义 Saver。",
      },
      {
        q: "关于 LaunchedEffect(Unit) 与 SideEffect，下列描述正确的是？",
        options: [
          "两者都在每次重组时执行一次",
          "LaunchedEffect 在进入组合时启动协程并只执行一次，SideEffect 在每次成功重组后执行",
          "SideEffect 可以安全地调用 suspend 函数",
          "LaunchedEffect 不会随 composable 离开组合而取消",
        ],
        answer: 1,
        explanation: "key 为 Unit 时 LaunchedEffect 只在首次进入组合时启动一次，离开组合时取消；SideEffect 在每次成功重组后同步执行，且不能调用 suspend 函数。",
      },
    ],
  },
  {
    id: "architecture-mvvm-mvi",
    domainId: "android-app",
    module: "架构与工程",
    title: "MVVM / MVI / Clean：状态与事件的建模",
    subtitle: "架构的价值不在分层好看，而在状态可推导、错误可解释、测试可切入。",
    minutes: 40,
    difficulty: 3,
    tags: ["MVVM", "MVI", "Clean", "状态建模"],
    keyPoints: [
      "用一个 sealed interface 表达互斥状态，而不是用多个布尔字段组合",
      "一次性事件不是状态，塞进 StateFlow 就会在旋转后重放",
      "UseCase 的边界是用户意图，纯透传的 UseCase 只是增加导航成本",
      "单一 State 便于快照与测试，但会放大重组范围与 copy 成本",
      "导航意图应由状态或事件表达，ViewModel 不应持有 NavController",
    ],
    sections: [
      {
        type: "p",
        text: "架构解决的不是“代码放在哪个目录”，而是三个问题：状态从哪里来、谁有权修改它、出错时如何解释。MVVM 把可观察状态交给 ViewModel，View 只负责渲染与上报事件；MVI 进一步把状态收敛成单一不可变对象，用意图（Intent）描述用户操作，用 reducer 推导新状态，于是每次变化都可重放、可日志化、可测试；Clean 划定依赖方向，domain 不依赖 data，data 实现 domain 定义的接口。三者不是互斥选项，而是三组约束，可以按页面复杂度组合使用。架构的收益也不是线性的。两个人维护的单模块应用，引入四层结构与依赖注入框架，沟通成本可能高于收益；十人协作、多团队并行时，没有明确边界就会出现改一个字段牵连五个模块。判断依据是变更的影响半径：一次需求平均要碰几个模块、跑几次回归，而不是架构图好不好看。",
      },
      {
        type: "h",
        text: "状态建模决定架构质量",
      },
      {
        type: "p",
        text: "用 sealed interface 建模互斥状态：Loading、Content、Empty、Error。不要用 data class(isLoading, data, error) 这种多字段组合，因为它允许 8 种组合，其中多数是非法状态，UI 必须为不可能的情况写防御分支。互斥状态让 when 表达式穷尽，新增分支时编译器会逼你处理。列表刷新需要单独表达：有旧数据时用 Content(data, refreshing = true)，而不是回到 Loading 把内容清空，否则用户每次下拉都会看到闪白。错误状态也应携带信息：是否可重试、是否是网络问题、是否需要登录，这些决定了 UI 显示按钮还是跳转。状态建模还要区分“空”与“错”。空结果不是错误，不应该显示重试按钮；权限错误与网络错误的重试策略不同，前者重试也没用。把这些差异编码进类型，UI 的分支就变成穷尽匹配，而不是一堆 if 判断字符串。更进一步，把“能否重试”“是否要登录”作为状态字段交给 UI，而不是让它去推断，可以避免同一个错误在不同页面显示不同文案。",
      },
      {
        type: "code",
        title: "密封状态 + 保留旧内容的刷新",
        language: "kotlin",
        code: `sealed interface ArticleUiState {
    data object Loading : ArticleUiState
    data class Content(val article: Article, val refreshing: Boolean = false) : ArticleUiState
    data class Empty(val reason: String) : ArticleUiState
    data class Error(val message: String, val retryable: Boolean) : ArticleUiState
}

class ArticleViewModel(
    private val repo: ArticleRepository,
    savedState: SavedStateHandle,
) : ViewModel() {
    private val id: String = checkNotNull(savedState["articleId"])
    private val _state = MutableStateFlow<ArticleUiState>(ArticleUiState.Loading)
    val state: StateFlow<ArticleUiState> = _state.asStateFlow()

    fun retry() = load()

    private fun load() = viewModelScope.launch {
        val old = _state.value
        // 刷新时不清空内容，避免闪白
        if (old is ArticleUiState.Content) _state.value = old.copy(refreshing = true)

        _state.value = repo.article(id).fold(
            onSuccess = {
                if (it == null) ArticleUiState.Empty("内容已删除")
                else ArticleUiState.Content(it)
            },
            onFailure = {
                ArticleUiState.Error(it.readable(), retryable = it is IOException)
            },
        )
    }
}`,
      },
      {
        type: "p",
        text: "事件建模是最容易出错的一环。Toast、Snackbar、导航、震动这类一次性事件不属于状态，塞进 UiState 会导致旋转后重放，用户会看到两次提示。三种常见做法各有代价：Channel(BUFFERED) 加 receiveAsFlow 保证单消费者、不重放，但多个订阅者会分摊事件；SharedFlow(replay = 0, extraBufferCapacity = 1) 支持多订阅，但订阅者离场期间的事件会丢；把事件降级为状态（state 里放 snackbarMessage，UI 消费后回调 consume 清除）最可靠，代价是必须显式消费。团队里“旋转后弹两次 Toast”的事故，根因几乎都是把事件当状态存进了 StateFlow。事件的另一个争议点是“是否允许丢失”。导航事件丢失会让用户点了没反应，Toast 丢失通常可以接受；前者适合用状态表达，后者可以用 Channel。把这两类分开建模，比统一用 SharedFlow 更稳，也更容易在评审时讲清楚。需要提醒的是，用状态表达导航时要定义消费语义，否则重建后会重复跳转。",
      },
      {
        type: "p",
        text: "Clean 分层的实际价值在依赖方向与可替换性。presentation 依赖 domain，domain 定义 UseCase 与 Repository 接口，data 实现接口并负责 DTO 到领域模型的映射。UseCase 的边界是一个用户意图，例如“收藏文章”，它可以组合多个仓库、做业务校验、注入时间源以便测试；如果只是把 Repository 方法原样转发，直接调用 Repository 更诚实，空壳 UseCase 只会增加阅读成本。模块化时按 feature 切分，用 Gradle 依赖约束方向，否则 Clean 只是目录整洁。仓库层还要定义缓存策略：内存缓存、磁盘缓存、网络优先还是本地优先，以及过期时间。这些策略如果散落在 UseCase 里，同一个接口在不同页面就会表现不一致。把它们收敛到 Repository 的实现中，通过接口暴露语义（比如 observeArticle 返回本地优先的 Flow），表现层就不需要知道数据来自哪里，替换数据源时也只改一处。",
      },
      {
        type: "code",
        title: "UseCase 承载跨仓库规则，接口定义在 domain",
        language: "kotlin",
        code: `interface ArticleRepository {
    suspend fun article(id: String): Result<Article?>
    suspend fun isBookmarked(id: String): Boolean
    suspend fun setBookmark(id: String, bookmarked: Boolean): Result<Unit>
}

class ToggleBookmarkUseCase(
    private val repo: ArticleRepository,
    private val clock: Clock,
) {
    // 领域规则：未登录不允许收藏；重复点击按当前状态取反，天然幂等
    suspend operator fun invoke(articleId: String, signedIn: Boolean): Result<Boolean> {
        if (!signedIn) return Result.failure(NotSignedInException)
        val target = !repo.isBookmarked(articleId)
        return repo.setBookmark(articleId, target)
            .map { target }
            .onFailure { log(articleId, it, clock.now()) }
    }
}`,
      },
      {
        type: "p",
        text: "错误处理应该有统一出口。让 Repository 返回 Result 或封装过的 Either，而不是抛裸异常，可以迫使调用方在类型层面处理失败；但 Result 也会带来包装成本与嵌套，对明确不会失败的内部函数反而是噪音。折中的做法是跨层边界用 Result，层内用异常；ViewModel 把技术错误翻译成用户可理解的状态（网络、权限、业务规则、未知），并保留原始 cause 供日志上报。不要把 e.message 直接展示给用户，它既不可读，也可能泄露内部实现。",
      },
      {
        type: "table",
        headers: ["维度", "MVVM", "MVI", "Clean"],
        rows: [
          ["状态形态", "多个可观察字段", "单一不可变 State", "不限定，约束依赖方向"],
          ["修改入口", "ViewModel 的公开方法", "Intent + reducer", "UseCase"],
          ["可回放性", "弱，依赖字段组合", "强，动作序列可日志化", "与表现层无关"],
          ["测试切入点", "ViewModel 方法", "reducer 纯函数", "UseCase 与仓库契约"],
          ["主要成本", "状态可能非法", "样板代码多", "层数多，映射代码多"],
        ],
      },
      {
        type: "p",
        text: "单一 State 与多个 StateFlow 是真实取舍。单一对象便于快照、日志和测试，但任何字段变化都会让读取整个对象的 UI 重组，而且大对象 copy 有成本；拆成多个 flow 能精细控制重组范围，却失去了跨字段的一致性，两个 flow 更新之间会出现一帧不一致的中间态。折中方案是按屏幕区块拆成两三个状态（例如 HeaderState 与 ListState），而不是按字段拆。这也是 Compose 时代与 View 时代的关键差异：View 时代重组成本低，可以粗粒度；Compose 时代状态粒度直接对应重组范围。",
      },
      {
        type: "p",
        text: "测试策略决定了架构是否真的可测。ViewModel 测试不需要 Android 框架，用 kotlinx-coroutines-test 的 runTest 加 StandardTestDispatcher，通过 MainDispatcherRule 替换 Dispatchers.Main；Repository 用 fake 而不是 mock，因为 fake 能自然表达“第一次失败、第二次成功”这类时序；reducer 是纯函数，可以直接对输入输出断言；UI 层只验证状态到渲染的映射，不要重复测业务逻辑。如果发现 ViewModel 必须依赖 Robolectric 才能测，通常是它持有了 Context 或 View。",
      },
      {
        type: "p",
        text: "失败模式高度集中。ViewModel 持有 Context、View 或 NavController，导致泄漏与不可测；在 init 里发请求，测试无法控制时序，应该改为显式 load 或被 stateIn 的订阅触发；把导航写成 viewModel.navigateToDetail()，让表现层失去对返回栈的控制权，应该用状态表达“该去哪”或发一次性事件；Repository 直接返回 Room Entity，让 UI 依赖数据库结构，改表就牵连全栈，应该在 data 层做映射。还有一个隐性问题是过度抽象：一个只有列表和详情的应用引入四层模块与十几个 UseCase，最终没人能说清一次点击经过几层。演进路径比一次到位更现实。先用 ViewModel 加 Repository 把数据流理顺，等状态确实复杂、多人改动频繁时再引入单向数据流与 reducer；模块化可以从一个 core 模块开始，按实际耦合拆分，而不是一开始就画好十个模块的图。架构是长出来的，不是画出来的，过度设计和技术债一样昂贵。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "架构评审只问三个问题",
        text: "这份状态能否从持久层重建？这次修改是否只有一个入口？这个错误是否被建模成用户可理解的状态？三个都能回答，架构基本站得住；答不上来，分层再多也只是摆设。",
      },
      {
        type: "list",
        items: [
          "UiState 是否存在非法组合，是否用 sealed interface 表达互斥",
          "一次性事件是否被塞进了状态，旋转后会不会重放",
          "ViewModel 是否持有 Context、View 或导航控制器",
          "UseCase 是否只是透传，能否合并回 Repository",
          "错误状态是否携带可操作信息（重试、登录、联系客服）",
        ],
      },
    ],
    interview: [
      {
        q: "MVVM 与 MVI 的核心差别是什么？在什么规模下值得选 MVI？",
        a: "MVVM 的核心是可观察状态加方法调用，ViewModel 暴露若干字段，View 调用方法触发修改，状态由多个字段组合而成。MVI 的核心是单一不可变 State 加意图与 reducer：所有修改都变成 Intent，reducer 是纯函数，新状态由旧状态推导。MVI 的收益在于状态一致性、可回放与可日志化，调试时能把动作序列重放出来；代价是样板代码多，每个交互都要定义 action 分支。判断标准是状态复杂度与协作人数：单页面、状态字段少于五个时 MVVM 更经济；多来源状态、需要审计或回放、多人并行修改同一屏幕时 MVI 收益明显。也可以折中，用单一 State 加方法调用，不引入完整 reducer。",
        level: "高频",
      },
      {
        q: "为什么一次性事件不能放进 StateFlow？你会怎么实现？",
        a: "StateFlow 会保存当前值并在新订阅者加入时立即重放，配置变更导致的重建、或从后台返回重新订阅，都会让上一次的 Toast 或导航事件再次触发。事件语义是“发生过一次”，与“当前是什么状态”本质不同。实现上可以用 Channel(BUFFERED) 加 receiveAsFlow，保证单消费者且不重放；也可以用 SharedFlow(replay = 0, extraBufferCapacity = 1)，但要注意订阅者离场期间事件会丢。更稳妥的是把事件降级为状态：state 中放一个 pendingMessage，UI 展示后调用 consumeMessage 清除，这样旋转后不会重放，代价是需要显式消费。选择依据是事件是否允许丢失，以及是否需要多个消费者。",
        level: "高频",
      },
      {
        q: "UseCase 什么时候是必要的，什么时候是过度设计？",
        a: "UseCase 在三种情况下必要：需要跨多个仓库组合操作、需要表达领域规则（权限、配额、状态机）、需要给测试一个稳定的业务入口。它在另一种情况下是过度设计：只是把 repository.getX() 原样转发，既不组合也不校验，只是多了一层文件与一次跳转。判断方法很简单——如果删掉这个 UseCase，调用方需要多写几行、多依赖几个东西，那它有价值；如果只是把 import 换了个位置，就该合并。团队规模也影响判断，多人协作时统一的业务入口能降低沟通成本，此时即便薄也有规范价值，但要避免每个方法都机械地配一个类。",
        level: "进阶",
      },
      {
        q: "如何保证 ViewModel 可测且不依赖 Android 框架？",
        a: "第一，不持有 Context、View、NavController，需要字符串就用资源 id 或领域错误类型，让 UI 层负责翻译；需要导航就发事件。第二，时间、随机数、UUID 这类不确定依赖通过构造参数注入 Clock 或 Provider，测试时可以固定。第三，协程调度器通过构造参数或测试规则替换，runTest 配合 StandardTestDispatcher 控制虚拟时间，避免 delay 让测试变慢。第四，Repository 用 fake 实现接口，fake 可以精确控制返回顺序与异常。做到这四点，ViewModel 测试就是纯 JVM 单测，毫秒级完成，也不需要 Robolectric。反过来，如果发现必须启动 Activity 才能测 ViewModel，说明分层已经被打破。",
        level: "进阶",
      },
      {
        q: "单一 State 对象在 Compose 中有什么副作用？如何权衡？",
        a: "单一 State 便于一致性与测试，但在 Compose 中，任何字段变化都会产生新的 State 实例，读取整个对象的 composable 都会被标脏，重组范围被放大。如果 State 很大，copy 也有成本，尤其在每帧更新的场景。权衡方式是按消费边界拆分：把屏幕拆成头部、内容、底部操作栏两三个状态，各自独立更新；或者在叶子节点用 derivedStateOf 只订阅需要的字段。另一种做法是保持单一 State 但把读取下沉，让每个子组件只读自己关心的部分——不过 Compose 的快照追踪以 State 对象为粒度，读同一个 State 的不同字段仍会互相触发，所以拆分 State 往往更直接。",
        level: "系统",
      },
      {
        q: "导航应该由 ViewModel 决定还是由 UI 决定？",
        a: "导航是表现层职责，因为它依赖返回栈、转场、多窗口与预测性返回这些平台语义，ViewModel 不应知道 NavController 的存在。ViewModel 应该表达“发生了什么”：详情已删除、需要登录、表单校验失败；由 UI 决定是弹对话框、跳登录页还是 popBackStack。实现上可以把导航意图建模成一次性事件，或用状态表达“当前应处于哪个页面”，后者在进程恢复时更稳，因为状态可以重建而事件会丢。需要警惕的是把导航参数塞进事件再让 UI 解析，这等于把路由逻辑藏进了字符串，类型安全与测试都会变差。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "用 data class(isLoading: Boolean, data: T?, error: String?) 表示页面状态的主要问题是？",
        options: [
          "无法在 Compose 中使用",
          "不能被 StateFlow 持有",
          "每次更新都必须重新请求网络",
          "允许出现多种非法组合，UI 必须写防御分支",
        ],
        answer: 3,
        explanation: "三个独立字段可以组合出“既 loading 又有 error 又有 data”等非法状态，类型系统无法排除，UI 只能靠约定与防御代码。sealed interface 让状态互斥，when 可以穷尽。",
      },
      {
        q: "下列哪种方式最可能导致旋转屏幕后 Toast 重复弹出？",
        options: [
          "用 Channel(BUFFERED) 发送一次性事件",
          "把 toastMessage 字段放进 UiState，并在 UI 中直接展示",
          "用 SharedFlow(replay = 0) 发送事件",
          "在 UI 层消费事件后立即清除标记",
        ],
        answer: 1,
        explanation: "UiState 会被重建并在新订阅者加入时重放当前值，因此消息字段会再次被 UI 读到并展示。一次性事件应使用不重放的通道，或展示后显式消费清除。",
      },
      {
        q: "关于 UseCase 的职责，下列说法最准确的是？",
        options: [
          "每个 Repository 方法都必须对应一个 UseCase",
          "UseCase 应承载跨仓库组合与领域规则，纯透传可以省略",
          "UseCase 只能调用一个 Repository，以保证单一职责",
          "UseCase 应该直接持有 Context 以便访问资源",
        ],
        answer: 1,
        explanation: "UseCase 的价值在组合、校验与可测试的业务入口；纯转发只会增加层级。它属于 domain 层，不应依赖 Android Context。",
      },
    ],
  },
  {
    id: "coroutines-flow",
    domainId: "android-app",
    module: "架构与工程",
    title: "协程与 Flow：结构化并发、背压与异常",
    subtitle: "取消是正常的生命周期事件，异常才需要策略；把两者混在一起就会出事故。",
    minutes: 42,
    difficulty: 3,
    tags: ["Coroutines", "StateFlow", "结构化并发", "背压"],
    keyPoints: [
      "结构化并发保证父等子、父取消子、子失败向父传播",
      "CancellationException 必须透传，catch (Exception) 会破坏取消",
      "Main.immediate 在已处于主线程时直接执行，省掉一次 post",
      "flowOn 只影响上游，不能用来让 collect 在后台运行",
      "WhileSubscribed 的宽限期要覆盖旋转与短暂切后台",
    ],
    sections: [
      {
        type: "p",
        text: "协程的核心不是“轻量线程”，而是结构化并发：每个协程都有父 Job，父等子结束、父取消时递归取消子、子失败向父传播。这带来可预测的资源回收——离开页面时取消 scope，所有子任务被取消，finally 与 use 块照常执行。破坏这一点的写法会在生产里表现为泄漏、重复请求和不可复现的崩溃：GlobalScope、未绑定生命周期的自建 scope、在 suspend 函数里偷偷创建线程。判断一段协程代码是否健康，先看它的 scope 属于谁、取消时会发生什么。选择 scope 有一条简单规则：谁的生命周期最长，就由谁创建 scope。界面用 lifecycleScope，页面用 viewModelScope，应用级用 Application 的 scope，需要跨重启的用 WorkManager。不要为了省事挂到 GlobalScope，它没有父 Job，取消、异常上报与测试都无从下手；也不要在函数里临时创建 scope 却不保存引用，那等于制造孤儿任务。",
      },
      {
        type: "h",
        text: "调度器与线程模型",
      },
      {
        type: "p",
        text: "Dispatchers.Main 绑定主线程 Looper，Main.immediate 在已处于主线程时直接执行，避免一次消息投递，viewModelScope 默认就是它；Default 面向 CPU 密集任务，并行度等于核数（至少 2）；IO 默认 64 个线程，适合阻塞式调用，但 64 是上限而非建议值，大量阻塞仍会耗尽；需要自定义并发度时用 limitedParallelism(n)，它创建受视图限制的调度器而不新建线程池。suspend 函数不应假设自己在哪个线程执行，只在边界用 withContext 显式切换，这就是“主线程安全”：仓库内部切到 IO，调用方就可以放心从主线程调用，而不需要每个调用点都包一层。runBlocking 只应出现在测试与 main 函数里，在主线程使用会直接阻塞 UI 甚至触发 ANR；需要桥接回调式 API 时用 suspendCancellableCoroutine，并在 invokeOnCancellation 里释放资源。另一个误区是把 suspend 当成“自动切后台”，它只是可能挂起，执行线程仍由上下文决定，一个纯计算的 suspend 函数照样跑在主线程上。",
      },
      {
        type: "p",
        text: "异常与取消的规则容易记混。CancellationException 是正常取消信号，catch (e: Exception) 会把它一起吞掉，导致协程无法结束、结构化并发失效，必须重新抛出。launch 的异常会立即传播给父 Job 并取消兄弟协程；async 的异常在 await 时才抛出，如果不 await 就会静默丢失。CoroutineExceptionHandler 只对根协程（没有父的 launch）生效，装在子协程上没有任何作用。supervisorScope 或 SupervisorJob 阻断失败向兄弟传播，但子协程各自的异常仍需处理，否则会变成未捕获异常并可能崩溃。这些规则合起来只有一句话：取消向上传播，异常向下传播，边界处必须显式处理。超时也是取消的一种：withTimeout 抛出的 TimeoutCancellationException 是 CancellationException 的子类，外层若用 catch (e: Exception) 统一处理，会把超时当成业务失败，也会吞掉真正的取消。正确写法是先捕获具体的超时类型，再单独处理取消；或者用 withTimeoutOrNull 把超时变成可空结果，让调用方显式判断。",
      },
      {
        type: "code",
        title: "让失败互不影响，同时保留取消语义",
        language: "kotlin",
        code: `suspend fun loadFeed(): Feed = supervisorScope {
    // 头部失败不应拖垮列表：各自 runCatching，但取消必须透传
    val header = async { runCatching { api.header() }.getOrDefault(Header.EMPTY) }
    val items = async { retryWithBackoff { api.feed() } }

    Feed(header.await(), items.await())
}

private suspend fun <T> retryWithBackoff(
    times: Int = 3,
    block: suspend () -> T,
): T {
    var waitMs = 500L
    var last: Throwable? = null
    repeat(times) {
        try {
            return block()
        } catch (e: CancellationException) {
            throw e                       // 取消不是失败，不能被重试吞掉
        } catch (e: Exception) {
            last = e
            delay(waitMs)                 // delay 本身可被取消
            waitMs *= 2
        }
    }
    throw last ?: IllegalStateException("retry failed")
}`,
      },
      {
        type: "p",
        text: "Flow 是冷的、按收集者独立执行的描述：每次 collect 都重新执行上游，所以不要在 builder 里假设“只执行一次”。背压由挂起天然解决——上游 emit 是 suspend 函数，下游慢就挂起上游；buffer(n) 引入缓冲换吞吐，conflate 只保留最新值（适合进度、位置），collectLatest 取消上一个值的处理（适合搜索、详情切换）。flowOn 只改变上游的执行上下文，不能用来“让 collect 在后台”，collect 永远在调用者的上下文里执行。SharedFlow 的默认 onBufferOverflow 是 SUSPEND，改成 DROP_OLDEST 才是有损策略，这个选择要和业务语义对齐。操作符顺序会显著影响行为：flowOn 只作用于它上游，buffer 放在 flowOn 前后，缓冲的是不同阶段的元素；map 里做阻塞调用时，即使加了 flowOn，同一个上游协程仍会被阻塞，需要 channelFlow 或 flatMapMerge 才能并行。理解“每个算子都是一层协程边界”，比背 API 更能解释实际观测到的时序问题，也更容易定位为什么某个请求没有被取消。",
      },
      {
        type: "code",
        title: "用 stateIn 把冷流变成可共享的界面状态",
        language: "kotlin",
        code: `class FeedViewModel(private val repo: FeedRepository) : ViewModel() {
    private val query = MutableStateFlow("")

    val state: StateFlow<FeedUiState> = query
        .debounce(300)
        .distinctUntilChanged()
        .flatMapLatest { q -> repo.observe(q) }   // 新查询取消旧请求
        .map<List<Item>, FeedUiState> { FeedUiState.Content(it) }
        .catch { emit(FeedUiState.Error(it.message ?: "未知错误")) }
        .stateIn(
            scope = viewModelScope,
            // 不可见 5 秒后停止上游；旋转与短暂切后台不会中断
            started = SharingStarted.WhileSubscribed(5_000),
            initialValue = FeedUiState.Loading,
        )
}`,
      },
      {
        type: "p",
        text: "StateFlow 与 SharedFlow 的选择可以用三个问题判断：有没有初始值、需不需要重放、允不允许丢。StateFlow 有初始值、天然去重（equals）、始终持有当前值，适合状态；SharedFlow 无初始值、可配置 replay 与缓冲策略，适合事件与广播；Channel 是点对点队列，多个收集者会分摊元素，适合一次性事件。StateFlow 的并发更新必须用 update { } 而不是 value = value.copy()，后者在并发下会丢更新，因为读和写不是原子的；update 内部是 CAS 循环，冲突时重试。并发控制还有两个常用原语：Mutex 保护临界区，withLock 是可挂起的锁，不会阻塞线程；Semaphore 限制并发数，比如同时最多三个上传。它们与取消协作良好，在 withLock 或 acquire 期间被取消会正确释放，不需要手写 try/finally。需要串行化的场景优先用 Mutex，而不是单线程调度器，后者会占住一个线程且难以测试。",
      },
      {
        type: "p",
        text: "还有一层常被忽略的语义是 Job 的状态机。Job 会经历 New、Active、Completing、Completed 与 Cancelling、Cancelled，join 等待的是终态，cancelAndJoin 是“取消并等待清理完成”。父 Job 进入 Completing 后仍在等子 Job，此时它已不接受新的子任务，这也是为什么在 onCleared 之后再 launch 会得到已取消的协程。把状态机与结构化并发一起理解，才能解释“为什么 finally 执行了但协程还没结束”这类现象。",
      },
      {
        type: "table",
        headers: ["类型", "冷/热", "初始值", "重放", "典型用途"],
        rows: [
          ["Flow", "冷", "无", "每次收集重新执行", "一次性请求、数据库查询"],
          ["StateFlow", "热", "必须有", "总是重放当前值", "页面状态"],
          ["SharedFlow", "热", "可无", "可配置 replay", "事件、广播、多订阅"],
          ["Channel", "热", "无", "不重放，元素被消费", "单消费者一次性事件"],
        ],
      },
      {
        type: "p",
        text: "失败模式几乎都围绕生命周期。在 ViewModel 里 flowOn(IO) 后又在 UI 收集，误以为收集在后台；stateIn 用 Eagerly 导致页面不可见仍在跑；WhileSubscribed(0) 在旋转时中断上游，应该给 5 秒宽限；在 map 里做阻塞调用，把整条流卡住；用 lifecycleScope 直接 collect 而不是 repeatOnLifecycle，导致后台仍在收集；用 try/catch 包住整个 collect，顺手吞掉了取消异常。还有一个隐蔽问题是把 StateFlow 当成事件总线，多个页面共享同一个实例，状态互相污染。还有一个与启动时机相关的细节：viewModelScope 使用 Main.immediate，在 init 里同步启动的协程会立即执行到第一个挂起点，构造期间的异常会直接抛出而不是被协程捕获。需要延迟执行时用 launch(start = CoroutineStart.UNDISPATCHED)，或者干脆把触发点从 init 移到显式的 onStart 或 load 调用，测试也更好控制。取消是协作式的，这一点决定了清理逻辑的写法。协程只有在挂起点才会检查取消，一个长循环如果不调用 ensureActive 或挂起函数，就不会响应 cancel；文件、游标、连接要在 finally 或 use 块里释放，并用 withContext(NonCancellable) 包住必须完成的收尾。反过来，不要在 finally 里执行可能再次挂起的业务逻辑，那会让已经取消的任务继续占用资源。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "catch 只能捕获上游",
        text: "flow.catch { } 只处理它上游的异常，下游 map、collect 里抛出的异常不会被它捕获。需要兜底时把 catch 放在链尾之前，或在收集端用 try/catch 并显式重抛 CancellationException。",
      },
      {
        type: "p",
        text: "测试与观测要一起设计。协程测试用 runTest 加 TestDispatcher 控制虚拟时间，advanceTimeBy 与 advanceUntilIdle 驱动 debounce 和重试，不需要真的等待；Flow 断言用 Turbine 逐项收集，比 toList 更能表达时序。线上用 CoroutineExceptionHandler 兜底上报未捕获异常，但要注意它只对根协程有效，业务代码仍应各自处理预期内的失败。Debug 构建可以替换 Main 调度器，统计主线程任务耗时与队列积压，这比在真机上凭手感判断“卡不卡”可靠得多。",
      },
      {
        type: "list",
        items: [
          "每个 CoroutineScope 是否绑定了明确的生命周期",
          "catch 块是否会吞掉 CancellationException",
          "stateIn 的启动策略是否与页面可见性匹配",
          "Flow 链中是否有阻塞调用，是否需要用 flowOn 切换上游",
          "StateFlow 更新是否使用了 update 而不是直接赋值",
        ],
      },
    ],
    interview: [
      {
        q: "什么是结构化并发？它解决了什么问题？",
        a: "结构化并发要求每个协程都归属于一个 scope，scope 之间形成父子树：父协程会等待所有子协程结束才结束，取消父级会递归取消子级，子协程失败会向父级传播并取消兄弟。它解决的是“协程泄漏与生命周期错配”：在 ViewModel 里启动的任务随 viewModelScope 取消，在页面里启动的随 lifecycleScope 取消，不会出现界面已经销毁但请求还在跑的情况。它也保证了异常不会被静默丢弃，因为失败会沿树向上传播。破坏结构化并发的典型写法是 GlobalScope.launch，任务脱离了任何生命周期，取消无从谈起。",
        level: "高频",
      },
      {
        q: "launch 与 async 的异常行为有什么区别？CoroutineExceptionHandler 什么时候生效？",
        a: "launch 返回 Job，异常会立即抛给父协程并触发兄弟取消，属于“立即失败”模型；async 返回 Deferred，异常被保存在结果里，直到 await 时才抛出，如果不 await 就静默丢失。CoroutineExceptionHandler 只对根协程生效，也就是没有父协程的 launch；装在子协程上无效，因为子协程的异常会先交给父级。对于 async，即使装在根上也不会生效，异常通过 await 传递。工程上的建议是：需要并行结果时用 async 并确保 await，或在 supervisorScope 中隔离失败；不要指望全局 handler 兜住所有异常，它只是最后一道上报。",
        level: "高频",
      },
      {
        q: "StateFlow 和 SharedFlow 应该怎么选？StateFlow 为什么必须用 update？",
        a: "StateFlow 适合状态：有初始值、始终持有当前值、按 equals 去重、新订阅者立即收到当前值。SharedFlow 适合事件与广播：可以没有初始值、可以配置 replay 与缓冲溢出策略、默认不重放。选择依据是数据的语义——描述“现在是什么”用 StateFlow，描述“发生了什么”用 SharedFlow 或 Channel。StateFlow 的 value 赋值是读改写三步，多线程并发时两个协程可能读到同一个旧值，后写的覆盖先写的，造成更新丢失；update 内部用 CAS 循环，冲突时基于最新值重算，保证每次修改都作用于当前值。对集合类状态尤其要注意，value = value + item 在并发下几乎必丢。",
        level: "进阶",
      },
      {
        q: "Flow 的背压是怎么处理的？buffer、conflate、collectLatest 分别适用什么场景？",
        a: "Flow 的背压由挂起天然解决：emit 是 suspend 函数，下游处理慢时上游被挂起，不会像 RxJava 那样抛 MissingBackpressureException。buffer 在上游与下游之间加一个有界缓冲，让上游可以继续生产，提升吞吐，代价是延迟与内存；conflate 只保留最新值，中间值被丢弃，适合进度、位置这类只关心最新状态的场景；collectLatest 在新值到来时取消上一个值的处理协程，适合搜索联想、详情页快速切换，因为它能及时放弃过期工作。三者不是互斥的，collectLatest 常与 buffer 组合，但要清楚丢的是中间值还是整段处理。选择依据是“旧值是否还有意义”。",
        level: "进阶",
      },
      {
        q: "WhileSubscribed 的 stopTimeout 为什么常设 5000 毫秒？",
        a: "WhileSubscribed 在没有订阅者时停止上游，stopTimeout 是停止前的等待窗口。如果设为 0，屏幕旋转导致 Activity 销毁重建的瞬间，订阅者数量降为零，上游立即取消，重建后重新订阅又要重新请求，用户会看到闪烁与重复加载；设一个几秒的宽限期，旋转与短暂切后台都能复用已有上游，只有真正长时间不可见才停止。设得太长则后台耗电与资源占用增加，所以 5 秒是常见折中。这个值与业务也有关：数据库观察流可以短一些，网络轮询可以长一些。注意 stopTimeout 只影响 WhileSubscribed，不影响 Lazily 与 Eagerly。",
        level: "系统",
      },
      {
        q: "如何避免协程导致的内存泄漏与重复请求？",
        a: "内存泄漏通常来自 scope 生命周期过长：GlobalScope、单例里的自建 scope、把 Activity 作为 CoroutineScope 的宿主却忘记取消。解决方式是让 scope 跟随最合适的生命周期：ViewModel 用 viewModelScope，界面用 lifecycleScope 加 repeatOnLifecycle，全局任务用 Application 级 scope 并配合 WorkManager。重复请求的根因往往是重建：旋转时 Activity 重建，如果在 onCreate 或 LaunchedEffect(Unit) 里发请求，就会重复；应该把请求放在 ViewModel 的 init 或被 stateIn 的订阅驱动，让配置变更复用同一个 ViewModel。另一个来源是快速点击，需要在 UI 层做防抖或按钮禁用，而不是在仓库层加锁。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在 flow 的 collect 块里写 catch (e: Exception) { log(e) }，最严重的后果是？",
        options: [
          "编译失败",
          "吞掉 CancellationException，导致协程无法正常取消",
          "导致上游重复执行",
          "使 Flow 变成热流",
        ],
        answer: 1,
        explanation: "CancellationException 也是 Exception 的子类，被 catch 后没有重抛，协程会继续运行，取消信号失效，结构化并发被破坏，可能造成泄漏与重复工作。",
      },
      {
        q: "关于 flowOn(Dispatchers.IO)，下列说法正确的是？",
        options: [
          "它只改变上游操作的执行上下文",
          "它让 collect 在 IO 线程执行",
          "它等价于 withContext(IO) 包住整个链",
          "它只能在 flow 构建器内部调用",
        ],
        answer: 0,
        explanation: "flowOn 影响的是它上游的算子与数据源所在上下文，collect 仍在调用者上下文执行。要让下游切换线程，需要在收集端使用 withContext 或 launch 到对应调度器。",
      },
      {
        q: "StateFlow 中执行 value = value + 1 在多协程并发更新时的主要问题是？",
        options: [
          "会抛 ConcurrentModificationException",
          "读改写不是原子操作，可能丢失更新",
          "会自动切换线程导致崩溃",
          "StateFlow 不支持数值类型",
        ],
        answer: 1,
        explanation: "value 的读写分离，两个协程可能读到同一个旧值，后写覆盖先写。应使用 update { it + 1 }，它基于 CAS 重试，保证每次修改作用于最新值。",
      },
    ],
  },
  {
    id: "jetpack-data",
    domainId: "android-app",
    module: "架构与工程",
    title: "Jetpack 数据链路：ViewModel、Room、DataStore 与 Hilt",
    subtitle: "每个库都有自己的作用域与失效语义，选型先问数据要活多久。",
    minutes: 44,
    difficulty: 3,
    tags: ["ViewModel", "Room", "DataStore", "Hilt"],
    keyPoints: [
      "ViewModel 跨配置变更但不跨进程死亡，SavedStateHandle 才跨进程",
      "Room 的失效通知是表级的，写事务提交后相关查询会重新执行",
      "DataStore 同一文件只能有一个实例，重复创建会抛异常",
      "WorkManager 保证最终执行，周期性任务最小间隔 15 分钟",
      "PagingData 是消耗型流，不能存在 StateFlow 里被多次收集",
    ],
    sections: [
      {
        type: "p",
        text: "这批库的共同点是把“生命周期”与“持久化”的复杂度从业务代码里抽走，但每个库都有自己的作用域、线程模型与失效语义，误用时的表现都很像：数据不刷新、内存泄漏、启动变慢。选型前先问三个问题——这份数据要活多久、谁拥有它、失效时谁负责重建。回答清楚这三个问题，再决定用 ViewModel、SavedStateHandle、Room 还是 DataStore，比记 API 更有效。另一个判断维度是“谁是唯一真相”。同一份数据既在 ViewModel、又在数据库、还有网络缓存时，必须明确权威来源，否则会出现界面显示 A、下拉刷新变 B 的诡异现象。通常的做法是数据库作为本地唯一真相，网络只负责写入，UI 只观察数据库。",
      },
      {
        type: "h",
        text: "ViewModel 的边界在哪里",
      },
      {
        type: "p",
        text: "ViewModel 由 ViewModelProvider 创建并存放在 ViewModelStore 中，配置变更时通过 NonConfigurationInstance 保留，Store 清空时回调 onCleared；viewModelScope 是 SupervisorJob 加 Dispatchers.Main.immediate，在 onCleared 时取消。SavedStateHandle 作为构造参数注入，底层是 SavedStateRegistry 与 Bundle，能跨进程死亡，但只适合小数据：id、草稿、筛选条件。用 Hilt 时 @HiltViewModel 加 hiltViewModel() 会自动提供 SavedStateHandle，不需要自己写 Factory；自定义 Factory 应使用 CreationExtras，而不是持有 Activity 或 Fragment 引用。ViewModel 的创建还有几个细节：默认 Factory 只能创建无参构造的 ViewModel，带参数的必须提供 Factory 或用 Hilt；CreationExtras 能拿到 Application、SavedStateHandle 与 Intent extras，比持有 Activity 安全。onCleared 在宿主销毁时触发，此时不应再访问 UI，清理逻辑要保证幂等。",
      },
      {
        type: "p",
        text: "Room 的失效通知是表级的：写事务提交后，InvalidationTracker 找到受影响表的所有活跃查询并重新执行，所以 DAO 返回的 Flow 会在写入后自动发射。这带来两个注意点：查询应尽量投影出需要的列，避免整表对象；多表或 @Relation 的查询要用 @Transaction 包住，否则可能读到不一致的中间态。迁移必须写 Migration，fallbackToDestructiveMigration 会清空用户数据，只适合 Debug 或可丢弃的缓存库。Room 默认使用 WAL，读写并发更好，但目录里会多出 -wal 与 -shm 文件，备份与清理时要一并考虑。Room 还有几个工程细节：用 exportSchema 把 schema 导出到版本库，迁移测试才能基于真实 schema 跑；为高频查询字段建索引，但索引会增加写入成本；TypeConverter 会在每次读写时执行，别在里面做重活。返回 Flow 的查询在 Room 自己的线程执行，但 map 等下游算子仍在收集者上下文里，容易误判线程。",
      },
      {
        type: "code",
        title: "DAO：观察、分页与事务性替换",
        language: "kotlin",
        code: `@Entity(tableName = "article")
data class ArticleEntity(
    @PrimaryKey val id: String,
    val title: String,
    val updatedAt: Long,
)

@Dao
interface ArticleDao {
    @Query("SELECT * FROM article ORDER BY updatedAt DESC")
    fun observeAll(): Flow<List<ArticleEntity>>

    @Query("SELECT * FROM article WHERE title LIKE '%' || :q || '%'")
    fun search(q: String): PagingSource<Int, ArticleEntity>

    @Upsert
    suspend fun upsertAll(items: List<ArticleEntity>)

    @Query("DELETE FROM article")
    suspend fun clear()

    // 同一事务内替换，观察者只会收到一次发射，不会看到空列表的中间态
    @Transaction
    suspend fun replaceAll(items: List<ArticleEntity>) {
        clear()
        upsertAll(items)
    }
}`,
      },
      {
        type: "p",
        text: "DataStore 用来替代 SharedPreferences：异步、事务性、不会在主线程做磁盘 IO，因此没有 apply 丢失与 ANR 风险。Preferences DataStore 适合键值，Proto DataStore 适合结构化配置并有类型安全。同一个文件只能创建一个 DataStore 实例，重复创建会抛 IllegalStateException，所以必须用顶层属性或 Hilt 单例；读写异常要配置 corruptionHandler 与 ReplaceFileCorruptionHandler 兜底，否则文件损坏后每次启动都会崩。迁移时用 SharedPreferencesMigration，一次性把旧键值搬过来。DataStore 的更新必须走 edit，它是原子的读改写；不要读出来再写回，那会丢并发更新。Proto DataStore 需要定义 schema 并生成序列化器，适合配置项多、需要版本演进的结构；Preferences 适合少量开关与字符串。两者都不适合存大对象或列表。",
      },
      {
        type: "p",
        text: "WorkManager 保证“最终执行”，不保证准时。PeriodicWork 的最小间隔是 15 分钟，实际触发受 Doze、电池优化与厂商策略影响；约束（联网、充电、空闲）是调度条件而不是立即触发条件。唯一任务用 enqueueUniquePeriodicWork 配合 REPLACE 或 KEEP，链式任务用 beginWith().then()，加急任务在配额内可立即运行，超出配额会降级为普通任务。它不适合秒级定时（用 AlarmManager 或前台服务），也不适合需要精确顺序的 UI 操作。判断标准是：任务是否允许延迟、是否需要重试与持久化，两者都满足才用 WorkManager。调试 WorkManager 时用 adb shell dumpsys jobscheduler 看任务是否被调度，测试里用 WorkManagerTestInitHelper 同步执行；线上通过 WorkInfo 的 LiveData 或 Flow 观察状态。周期性任务的首次执行时间不确定，如果业务要求“每天首次打开时同步”，用一次性任务加去重更合适。",
      },
      {
        type: "p",
        text: "Paging 3 把加载建模成状态机：PagingSource 负责单页与刷新，RemoteMediator 负责网络加本地数据库的双向同步，LoadState 表达加载中、出错、到底。PagingData 是消耗型流，每次收集都需要独立实例，所以正确做法是暴露 Flow<PagingData<T>>，在 UI 层用 collectAsLazyPagingItems()，需要缓存时用 cachedIn(viewModelScope)。常见错误是把 PagingData 存进 StateFlow，第一次收集正常、第二次为空；另一个是把 RemoteMediator 的 REFRESH 与 PREPEND 混用，导致重复写入。Paging 的调试成本主要在状态不可见：LoadState 的三种状态与 PagingSource 的 refresh 键容易混，建议在 UI 上把 loadState.refresh、append、prepend 分别渲染成占位、底部加载与错误重试，而不是只用一个 isLoading 布尔值。测试时用 PagingSource 的 TestPagingSource 或直接对 RemoteMediator 的 load 结果做断言，比启动整个界面更可靠。",
      },
      {
        type: "code",
        title: "Hilt：把数据库与 DataStore 收敛为单例",
        language: "kotlin",
        code: `@Module
@InstallIn(SingletonComponent::class)
object DataModule {

    @Provides
    @Singleton
    fun provideDatabase(@ApplicationContext ctx: Context): AppDatabase =
        Room.databaseBuilder(ctx, AppDatabase::class.java, "app.db")
            .addMigrations(MIGRATION_1_2)
            .build()

    @Provides
    @Singleton
    fun provideSettings(@ApplicationContext ctx: Context): DataStore<Preferences> =
        PreferenceDataStoreFactory.create(
            corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() },
            produceFile = { ctx.preferencesDataStoreFile("settings") },
        )
}`,
      },
      {
        type: "p",
        text: "Hilt 的组件层次在编译期生成：SingletonComponent、ActivityRetainedComponent（跨配置变更）、ViewModelComponent、ActivityComponent、FragmentComponent、ViewComponent。选错作用域会导致“每个 Activity 一份”或“Activity 泄漏进单例”；@ActivityRetainedScoped 适合跨旋转保留的对象，@Singleton 里绝不能持有 Activity 或 View，只能持有 Application Context。Hilt 的收益是编译期校验依赖图，缺绑定会直接编译失败而不是运行时崩溃；代价是构建变慢与学习成本。用 KSP 替代 KAPT 后编译明显加快，但要确认注解处理器支持增量与 KSP。Hilt 的测试支持要提前设计：@HiltAndroidTest 配合 HiltTestApplication，用 @UninstallModules 替换真实绑定，用 @BindValue 注入 fake。如果生产代码里到处是 @Singleton 的具体类而不是接口，测试只能启动真实依赖，既慢又不稳定。",
      },
      {
        type: "p",
        text: "Navigation 从 2.8 起支持基于 kotlinx.serialization 的类型安全路由：用 @Serializable data class Detail(val id: String) 声明目的地，参数自动进入 NavBackStackEntry 的 SavedStateHandle，不再有手写字符串拼接与类型转换。返回栈形状由 popUpTo 与 inclusive 决定，deep link 与 singleTop 一起影响是否复用已有 entry。Navigation 的 ViewModel 作用域是 destination，配合 hiltViewModel() 自动获得该 entry 的 SavedStateHandle。Compose 场景不要把 NavController 传进深层组件，用 lambda 把导航动作上抛，保持可预览与可测试。深层链接要与返回栈一起设计：从外部直接进入详情页时，系统需要合成返回栈，否则用户按返回会直接退出应用。用 navDeepLink 声明并显式设置 popUpTo 的起点，才能保证返回路径符合预期；测试时用 NavController 的 navigate 与 currentBackStackEntry 断言栈形状。类型安全路由还有一个迁移成本：从字符串路由迁到 @Serializable 对象时，旧的 deep link 与 push 通知里的 URI 仍然按字符串匹配，需要保留兼容映射，否则老版本客户端发来的链接会打不开。迁移期可以用 navDeepLink 同时声明新老两种格式，等覆盖率足够再删除旧路由。",
      },
      {
        type: "table",
        headers: ["组件", "数据存活范围", "进程死亡后", "典型误用"],
        rows: [
          ["ViewModel", "配置变更内", "丢失", "持有 Context、当作持久化"],
          ["SavedStateHandle", "配置变更 + 进程死亡", "恢复", "塞入大对象或列表"],
          ["Room", "永久，直到卸载", "保留", "主线程查询、破坏性迁移"],
          ["DataStore", "永久，直到卸载", "保留", "同一文件重复创建实例"],
          ["WorkManager", "跨进程、跨重启", "保留", "当作精确闹钟使用"],
          ["PagingData", "单次收集", "不保留", "存进 StateFlow 后多次收集"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "DataStore 的单例不是建议而是约束",
        text: "同一个文件被创建两次会直接抛 IllegalStateException，且异常发生在首次读写时，容易被误判为文件损坏。用顶层属性或 Hilt 单例提供，不要在函数里每次 create。",
      },
      {
        type: "list",
        items: [
          "ViewModel 是否注入了 Context、View 或导航控制器",
          "Room 迁移是否有测试覆盖，是否误用了破坏性迁移",
          "DataStore 是否全局唯一，是否配置了损坏兜底",
          "WorkManager 的约束与重试策略是否符合业务预期",
          "Paging 的 PagingData 是否每次收集都重新构建",
        ],
      },
    ],
    interview: [
      {
        q: "ViewModel、SavedStateHandle、Room 三者的生命周期边界分别是什么？",
        a: "ViewModel 活在 ViewModelStore 里，跨配置变更存活，随宿主销毁而清除，进程死亡后丢失。SavedStateHandle 基于 SavedStateRegistry 与 Bundle，跟随 ActivityRecord 保存，能跨进程死亡，但只适合小数据，且需要类型可序列化。Room 是磁盘持久化，跨进程、跨重启都存在，直到应用卸载或数据被清除。三者是递进关系而不是替代关系：页面级数据放 ViewModel，恢复所需的最小入口放 SavedStateHandle，需要长期保留的业务数据放 Room。常见错误是把三者混用，例如把列表塞进 SavedStateHandle 导致 TransactionTooLargeException，或者把用户收藏只放在 ViewModel 里，进程一死就丢。",
        level: "高频",
      },
      {
        q: "Room 的 Flow 查询为什么会在写入后自动更新？原理是什么？",
        a: "Room 在编译期为每个查询生成代码，并在执行时把查询注册到 InvalidationTracker，同时记录它依赖哪些表。写操作在事务提交后触发 invalidation，Tracker 找到受影响表的所有活跃查询，通知对应的 Flow 重新执行查询并发射新结果。这个过程是表级的，不是行级的，所以同表任何写入都会让查询重跑，这也是为什么更新频繁的大表要谨慎使用整表观察。为了减少开销，查询应尽量投影需要的列，并用 distinctUntilChanged 过滤内容相同的结果。多表查询与 @Relation 需要 @Transaction 保证读到一致快照。",
        level: "高频",
      },
      {
        q: "DataStore 相比 SharedPreferences 解决了什么问题？",
        a: "SharedPreferences 的 commit 是同步磁盘写，apply 是异步但仍有主线程排队与 ANR 风险，且没有事务语义，多次修改之间可能被其他写入穿插。DataStore 基于协程与 Flow，读写都在 IO 线程，提供事务性更新（edit 是原子的），并且以 Flow 暴露变化，天然适配响应式 UI。它还支持 Proto 的类型安全与 corruptionHandler 的损坏恢复。代价是 API 是挂起的、首次读取有初始化成本，且必须保证单例。迁移可以用 SharedPreferencesMigration，一次性把旧数据搬过来，避免两套存储并存。",
        level: "进阶",
      },
      {
        q: "WorkManager 适合什么任务？不适合什么任务？",
        a: "适合：必须完成但可以延迟的任务，例如日志上传、数据同步、图片压缩、定期清理，尤其是需要约束（联网、充电）与失败重试的场景。它把任务持久化到数据库，进程被杀或设备重启后仍会恢复执行。不适合：需要精确时间点的任务（闹钟、日程提醒），因为 Doze 与厂商策略会让执行时间漂移；需要秒级响应的任务；需要长时间占用前台的任务（应使用前台服务）；以及必须严格顺序执行的 UI 操作。周期性任务最小间隔 15 分钟，这也是硬约束，不能用它做实时轮询。",
        level: "进阶",
      },
      {
        q: "Hilt 的组件层次是怎样的？作用域选错会有什么后果？",
        a: "Hilt 在编译期生成组件树：SingletonComponent 是根，下面有 ActivityRetainedComponent（跨配置变更存活）、ViewModelComponent、ActivityComponent、FragmentComponent、ViewComponent，还有 ServiceComponent 与 BroadcastReceiverComponent。绑定安装在哪个组件，决定了它的生命周期与可见范围。选错作用域有两个后果：把 Activity 级对象装进 Singleton，会导致 Activity 无法回收，形成泄漏；把需要跨页面共享的对象装进 ActivityComponent，会导致每个 Activity 一份，状态不一致。判断依据是谁拥有这份状态：应用级配置用 Singleton，跨旋转的用 ActivityRetainedScoped，跟随界面的用 Activity 或 Fragment。",
        level: "系统",
      },
      {
        q: "Paging 3 的 RemoteMediator 解决什么问题？常见坑有哪些？",
        a: "RemoteMediator 解决“网络分页加本地缓存”的组合：它把远端数据写入 Room，UI 只观察数据库，于是离线可用、进程重启后仍能展示、翻页不会因为网络抖动而丢失位置。它在 load 中返回 MediatorResult.Success(endOfPaginationReached)，由 Paging 决定何时触发 REFRESH、PREPEND、APPEND。常见坑有三个：REFRESH 时没有清空旧数据，导致重复条目；把网络请求放在 PagingSource 而不是 RemoteMediator，导致缓存与网络两份真相；以及 PagingData 被多次收集，第二次拿到空流。正确做法是 REFRESH 在事务里清表再写入，PagingData 通过 cachedIn 或每次重新构建 flow 提供。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "下列哪种数据最适合放进 SavedStateHandle？",
        options: [
          "包含上千条记录的列表",
          "页面的文章 id 与未提交的搜索草稿",
          "Bitmap 缩略图",
          "Room 的 Database 实例",
        ],
        answer: 1,
        explanation: "SavedStateHandle 底层是 Bundle，受 Binder 事务大小限制，只适合 id、草稿、筛选条件这类小数据；大列表、Bitmap、数据库实例都不应放入。",
      },
      {
        q: "对同一个文件创建两个 DataStore 实例，最可能发生什么？",
        options: [
          "两个实例共享缓存，正常工作",
          "后创建的实例自动覆盖前一个",
          "编译期报错",
          "首次读写时抛 IllegalStateException",
        ],
        answer: 3,
        explanation: "DataStore 要求同一文件全局唯一实例，重复创建会在使用时抛 IllegalStateException。应通过顶层属性或依赖注入提供单例。",
      },
      {
        q: "关于 WorkManager 的周期性任务，下列说法正确的是？",
        options: [
          "最小间隔为 1 分钟",
          "最小间隔为 15 分钟，且实际执行时间可能因 Doze 推迟",
          "可以精确到秒执行",
          "进程被杀后任务会丢失",
        ],
        answer: 1,
        explanation: "PeriodicWorkRequest 的最小周期是 15 分钟，实际触发受系统省电策略影响；任务持久化在数据库中，进程被杀或重启后仍会恢复。",
      },
    ],
  },
  {
    id: "android-performance-anr",
    domainId: "android-app",
    module: "架构与工程",
    title: "启动、掉帧、ANR 与内存：性能问题怎么量化",
    subtitle: "先把“卡”变成时间线，再谈优化；没有度量就没有优化。",
    minutes: 45,
    difficulty: 3,
    tags: ["启动优化", "ANR", "Baseline Profiles", "Perfetto"],
    keyPoints: [
      "debug 构建与 release 构建的启动数据差一倍以上，测量必须用 release",
      "Baseline Profile 把热点方法提前 AOT，首次启动与滚动都能受益",
      "ANR 阈值按类型不同：输入 5 秒、前台广播 10 秒、前台服务 20 秒",
      "主线程空闲却 ANR，往往是 Binder 对端或 InputDispatcher 在等",
      "掉帧要区分主线程与 RenderThread，两者的工具与修复手段不同",
    ],
    sections: [
      {
        type: "p",
        text: "Android 上的性能问题最终只会落在三类可观测对象上：时间（启动、帧、ANR）、内存（堆、泄漏、GC）、以及 IO 与电量。三者的共同点是必须先在真实设备上量化，再做归因；模拟器、debug 构建和“我这边很流畅”都不能作为证据。尤其启动与帧率，debug 构建关闭了 R8、开启了调试校验与 JIT 策略差异，数据可能差一倍以上，用这种数据做优化等于闭眼开车。指标口径也要先统一：冷启动、温启动还是热启动，计时从进程创建还是点击图标开始，首帧是窗口可见还是 reportFullyDrawn。不同口径能差出几百毫秒，团队必须先约定一套，否则优化前后无法比较。",
      },
      {
        type: "h",
        text: "启动：把冷启动切成三段",
      },
      {
        type: "p",
        text: "冷启动可以切成三段：进程创建与 Application 初始化、Activity 创建到首帧、首帧到完全可交互。用户感知最强的是首帧可见与可交互，用 reportFullyDrawn 或 Macrobenchmark 的 StartupTimingMetric 度量。Application.onCreate 里做 SDK 初始化是最大杀手，用 androidx.startup 的 Initializer 把初始化拆成依赖图，只保留首屏必需的，其余延后到首帧之后或按需触发。Android 12 起系统强制 SplashScreen，应使用 SplashScreen API 而不是自己写主题，否则会出现白屏或图标重复。另一个常被忽略的点是 ContentProvider：第三方 SDK 常在 Provider 的 onCreate 里初始化，它发生在 Application.onCreate 之前，必须用 Startup 或懒加载收敛。还要理解安装后的编译状态：APK 安装时系统做 dexopt，但为了缩短安装时间，多数应用只做校验与部分编译，热点方法靠 JIT 在运行时编译。这解释了同一版本在不同设备上的启动差异：CPU、存储速度、系统调度策略，以及是否命中 profile 都会影响结果。测量时要固定设备与系统版本，并记录是否已经 warm up。",
      },
      {
        type: "p",
        text: "Baseline Profiles 把热点方法提前 AOT 编译：用 Macrobenchmark 的 BaselineProfileRule 在设备上跑关键路径，生成 baseline-prof.txt 随 APK 发布；设备上由 androidx.profileinstaller 在首次启动时写入，下一次 dexopt 生效。没有 profile 时应用依赖 JIT，冷启动阶段大量方法走解释执行，这就是“装上的第一天慢、用几天变快”的原因。Google Play 还会下发 cloud profiles，用真实用户路径补充覆盖。它不改变代码逻辑，但会显著影响启动与滚动，因此应纳入发布流程并用 Macrobenchmark 验证收益。生成流程也要工程化：在 CI 中用 Gradle managed device 或真机跑 BaselineProfileRule，产物放 src/main/baselineProfiles，构建时自动打包；升级 Compose 或大改首屏后要重新生成，否则 profile 覆盖不到新的热点。验证方式是对比同一设备上有无 profile 的启动耗时，差异通常在百分之十到三十，达不到说明热点没被覆盖。",
      },
      {
        type: "code",
        title: "把初始化纳入依赖图，并给关键路径打点",
        language: "kotlin",
        code: `class ImageLoaderInitializer : Initializer<Unit> {
    override fun create(context: Context) {
        Trace.beginSection("init:imageLoader")
        try {
            ImageLoader.init(context)   // 只有被依赖的模块才会被提前执行
        } finally {
            Trace.endSection()          // 保证异常时也能闭合切片
        }
    }

    // 声明依赖后，Startup 会做拓扑排序，无需手写初始化顺序
    override fun dependencies(): List<Class<out Initializer<*>>> = emptyList()
}

// Activity 首帧真正可见时上报，比 onCreate 结束更接近用户感知
class MainActivity : ComponentActivity() {
    override fun onStart() {
        super.onStart()
        reportFullyDrawn()
    }
}`,
      },
      {
        type: "p",
        text: "掉帧要分清主线程与 RenderThread。主线程超时通常来自 bind、measure、JSON 解析、锁等待或 Binder 同步调用；RenderThread 超时通常来自过度绘制、大图上传纹理、Shader 编译与复杂裁剪。Choreographer 的 doFrame 里既有输入、动画、traversal，也有业务 post 的任务，所以要按切片看，而不是看平均 FPS。Perfetto 的 frame timeline 能显示每一帧的期望起止与实际起止时间，直接指出是哪一帧超时；JankStats 能在线上按页面归因，并附带当时的界面状态。判断卡顿还要区分“掉帧”与“卡顿感”：偶发一帧超时用户几乎无感，连续多帧超时才会被感知。JankStats 记录的是单帧是否超过阈值，产品侧更关心连续掉帧的分布。把帧耗时按页面与操作聚合，才能排出优先级，而不是被一个孤立的高耗时帧带偏。",
      },
      {
        type: "p",
        text: "ANR 的判定发生在 system_server，不由应用自己决定。输入事件分发 5 秒未处理、前台广播 10 秒（后台 60 秒）、前台服务 20 秒（后台 200 秒）、ContentProvider 发布 10 秒，都会触发 ANR。现场在 /data/anr 的 traces 里，看主线程栈是在等锁、等 Binder、等 IO，还是在执行长任务。如果主线程栈显示空闲，ANR 往往来自 Binder 对端卡住或 InputDispatcher 等待，这类问题看应用栈是找不到答案的，需要结合系统 trace。SharedPreferences.commit、主线程数据库查询、同步网络请求、持锁做耗时操作，是最常见的四类主线程阻塞。还要注意前后台判定：应用是否处于前台由系统根据焦点与进程状态决定，后台广播的超时阈值更宽松，但这不意味着可以在 onReceive 里做长任务，主线程被占用同样会拖慢其他组件。广播接收器只应做入队，把工作交给 WorkManager 或前台服务。",
      },
      {
        type: "table",
        headers: ["ANR 类型", "超时阈值", "现场位置", "典型原因"],
        rows: [
          ["输入事件分发", "5 秒", "InputDispatcher", "主线程阻塞、锁竞争"],
          ["前台广播", "10 秒（后台 60 秒）", "BroadcastQueue", "onReceive 中做 IO"],
          ["前台服务", "20 秒（后台 200 秒）", "ActiveServices", "onCreate 或 onStartCommand 耗时"],
          ["ContentProvider", "10 秒", "ActivityManagerService", "Provider 初始化过重"],
        ],
      },
      {
        type: "p",
        text: "内存问题通常表现为两类：分配速率过高导致 GC 频繁抢占 CPU，以及泄漏导致堆持续增长最终 OOM。ART 的并发复制 GC 让大部分回收不暂停应用，但高频分配仍会带来可见卡顿；Bitmap 与大数组进入 Large Object Space，碎片化后更容易失败。泄漏的典型形态是长生命周期对象持有 Activity 或 View：单例、静态 Handler、未注销的监听器、非静态内部类、协程捕获了 Activity、Compose 的 remember 持有 Context。LeakCanary 在 Debug 下自动检测并给出引用链，线上可以用 ActivityLifecycleCallbacks 加 WeakReference 做轻量哨兵，只上报不阻断。内存指标不要只看 Java 堆：Android 8 之后 Bitmap 的像素数据放在 native 堆，Java 堆数字根本看不到这部分占用；native 内存、Code Cache、线程栈同样推高整体占用，OOM 也常发生在 native 分配失败时。用 Perfetto 的 heapprofd 或 Profiler 的 native 采样看真实分布，比盯着一个堆数字更有意义。",
      },
      {
        type: "code",
        title: "开发期用 StrictMode 抓主线程违规，线上用 JankStats 归因",
        language: "kotlin",
        code: `class App : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.DEBUG) {
            StrictMode.setThreadPolicy(
                StrictMode.ThreadPolicy.Builder()
                    .detectDiskReads().detectDiskWrites().detectNetwork()
                    .penaltyLog().build(),
            )
            StrictMode.setVmPolicy(
                StrictMode.VmPolicy.Builder()
                    .detectLeakedClosableObjects()
                    .detectActivityLeaks()
                    .penaltyLog().build(),
            )
        }
    }
}

// 线上：把当前页面带进每一帧，才能回答“哪个页面在什么操作下掉帧”
JankStats.createAndTrack(window) { frame ->
    if (frame.isJank) {
        reporter.jank(frame.durationUptimeMillis, currentScreenName())
    }
}`,
      },
      {
        type: "p",
        text: "工具链要按问题选。Macrobenchmark 做可重复的启动与滚动测量，必须跑 release 并带 profile；Perfetto 做系统级时间线，能同时看到应用切片、ftrace、GC 与调度；Android Studio Profiler 适合单次归因，看 CPU 热点、堆分配与锁竞争；Layout Inspector 看层级与重组次数；LeakCanary 看引用链。上线后用 Play Vitals 的 ANR 与崩溃聚类，按设备型号、系统版本、内存档位分组，避免只在高端机上做优化。",
      },
      {
        type: "p",
        text: "优化永远有代价，必须写清取舍。为启动速度延后初始化，会牺牲首屏的部分能力；为帧率简化动画，会影响观感与品牌一致性；为内存把图片改成采样加载，会增加解码次数与流量。所有优化都应绑定一个用户可感知指标与一条回归防线，例如 CI 中的 Macrobenchmark 门禁、启动耗时的 P90 阈值、ANR 率的上限。没有防线的优化会在几个版本后被新代码悄悄抵消。最后是组织层面：性能问题需要明确的 owner，否则“大家都觉得该优化”等于没人负责。把关键指标放进发布检查清单，把 trace 采集做成可一键复现的脚本，让定位成本从几天降到几小时，优化才会持续发生。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "ANR 不是崩溃，trace 才是证据",
        text: "线上拿不到 /data/anr 时，可以用 Play Vitals 的 ANR 聚类，或自建 watchdog 监控主线程消息耗时，超过阈值主动 dump 栈并上报。没有栈的“疑似卡死”反馈无法定位。",
      },
      {
        type: "list",
        items: [
          "测量是否在 release 构建、真实设备、带 Baseline Profile 的条件下进行",
          "Application 与 ContentProvider 中是否还有可延后的初始化",
          "主线程是否存在磁盘读写、同步 Binder 或大 JSON 解析",
          "泄漏检测是否覆盖 Activity、Fragment、View 与协程",
          "每项优化是否有对应的指标与回归门禁",
        ],
      },
    ],
    interview: [
      {
        q: "冷启动的耗时由哪些部分组成？你会先优化哪一段？",
        a: "冷启动包含进程 fork 与 Application 创建、ContentProvider 初始化、Activity 创建与首帧渲染、以及首帧到可交互。多数应用的瓶颈在前两段：Application.onCreate 里同步初始化大量 SDK，或第三方 Provider 在 attachBaseContext 之后抢先执行。优化顺序通常是先做“减法”——把非首屏必需的初始化延后或用 Startup 拆依赖图，再处理首帧的布局层级与图片解码，最后才考虑 Baseline Profile 与 dex 优化。度量要用 reportFullyDrawn 或 StartupTimingMetric，而不是只看 onCreate 耗时。判断优先级的方法是看 trace 里各段占比，而不是凭经验猜。",
        level: "高频",
      },
      {
        q: "ANR 的常见类型与阈值是什么？拿到 trace 后你怎么看？",
        a: "输入事件分发 5 秒、前台广播 10 秒（后台 60 秒）、前台服务 20 秒（后台 200 秒）、ContentProvider 发布 10 秒。拿到 trace 先看主线程栈顶：如果停在锁等待，找持有锁的线程在做什么；如果停在 Binder 调用，看对端是谁、是否在同一进程；如果停在 IO 或数据库，说明主线程做了磁盘操作；如果主线程空闲，则可能卡在 InputDispatcher 或系统服务，需要结合系统 trace 与日志。还要看是否发生在低内存或大量 GC 时，因为 GC 停顿也会表现为“主线程没响应”。最后要区分首次发生与重复发生，后者往往有稳定的触发路径。",
        level: "高频",
      },
      {
        q: "Baseline Profile 的原理是什么？它能解决所有启动问题吗？",
        a: "Baseline Profile 是一份热点方法列表，随 APK 发布后由 profileinstaller 写入设备的 ART profile 目录，系统在下一次 dexopt 时对这些方法做 AOT 编译，减少冷启动阶段的解释执行与 JIT 开销。它通过 Macrobenchmark 在真实设备上跑关键用户路径生成，也可以由 Play 的 cloud profiles 补充。它不能解决代码层面的问题：如果 Application.onCreate 里同步做了 500 毫秒的网络请求，AOT 也救不了；它主要降低“代码执行”的成本，对 IO、锁等待、布局层级无能为力。因此它应该排在“减法优化”之后，作为放大器而不是救命稻草。",
        level: "进阶",
      },
      {
        q: "如何区分主线程卡顿与渲染线程卡顿？",
        a: "看 Perfetto 的 frame timeline：主线程的 doFrame 切片如果超时，说明 measure、layout、draw 或业务任务占满了预算；如果主线程正常但帧仍然超时，就看 RenderThread 的 DrawFrame 与 GPU 完成时间，通常是过度绘制、大图纹理上传、Shader 编译或复杂裁剪。开发期还可以用 Profile GPU Rendering 的柱状图快速判断是“蓝色（绘制）”还是“红色（命令提交）”偏高。修复手段完全不同：主线程问题要减少绑定与布局，渲染问题要减少过度绘制、降低图片分辨率、避免在 draw 中创建对象。混淆两者会导致优化方向完全错误。",
        level: "进阶",
      },
      {
        q: "内存泄漏你是怎么发现和定位的？",
        a: "开发期用 LeakCanary，它在 Activity 或 Fragment 销毁后挂一个弱引用观察者，若对象未被回收就触发堆转储并计算最短引用链，直接指出是谁持有它。线上没有 LeakCanary 时，可以用 ActivityLifecycleCallbacks 注册弱引用哨兵，在 onDestroy 后延迟检查并按页面聚合上报，只上报计数与类名，避免隐私与性能问题。定位后按引用链分类：单例持有、静态 Handler、未注销监听器、非静态内部类、协程捕获、Compose 的 remember 持有 Context。修复后要复测，因为泄漏常常是多条链叠加，修掉一条另一条仍在。",
        level: "系统",
      },
      {
        q: "为什么说没有回归门禁的性能优化会退化？",
        a: "性能不是一次性状态，而是持续被新代码侵蚀的结果：新加的埋点、新的 SDK、一次布局改动、一个新动画，都可能把启动时间推高几十毫秒。没有门禁时，优化成果只能靠人工感知，而人对 100 毫秒级的退化几乎无感。门禁的形式可以是 CI 中跑 Macrobenchmark 并对启动耗时与帧耗时设阈值，也可以是灰度阶段对比 P90 指标，超阈值阻断发布。关键是选择稳定、可重复、与用户感知相关的指标，并接受一定的波动区间，否则会因为噪声频繁误报而被团队关掉。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "输入事件分发导致的 ANR，系统等待的阈值通常是？",
        options: ["2 秒", "5 秒", "10 秒", "20 秒"],
        answer: 1,
        explanation: "输入事件分发是 5 秒；前台广播 10 秒（后台 60 秒）；前台服务 20 秒（后台 200 秒）；ContentProvider 发布 10 秒。不同场景阈值不同，不能用统一数字回答。",
      },
      {
        q: "关于 Baseline Profile，下列说法正确的是？",
        options: [
          "它在运行时动态生成，不需要随 APK 发布",
          "它可以解决主线程的同步网络请求问题",
          "它只在 debug 构建中生效",
          "它把热点方法提前 AOT 编译，减少冷启动时的解释执行",
        ],
        answer: 3,
        explanation: "Baseline Profile 通过 Macrobenchmark 生成后随 APK 发布，由 profileinstaller 写入并在 dexopt 时生效，减少 JIT 与解释执行成本；它无法消除 IO 或锁等待。",
      },
      {
        q: "主线程栈显示空闲，但仍然发生 ANR，最可能的原因是？",
        options: [
          "应用发生了内存泄漏",
          "Binder 对端阻塞或 InputDispatcher 等待，问题不在应用栈内",
          "Baseline Profile 未生效",
          "Gradle 构建配置错误",
        ],
        answer: 1,
        explanation: "主线程空闲说明它没有在跑应用代码，ANR 可能来自同步 Binder 调用等待对端、系统服务卡住或输入分发链路问题，需要结合系统 trace 与对端进程分析。",
      },
    ],
  },
];
