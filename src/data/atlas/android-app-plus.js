// Native Atlas · Android 客户端工程（domainId: android-app）· 扩容专题
// 四个模块各扩 4 章：组件与状态、架构与工程、平台能力、质量与体验。
// 写法与 android-app.js、android-app-extended.js 一致：先讲系统机制，再讲取舍与失败模式，最后给可观测性与面试追问。
// 代码片段为示意，省略 import 与部分样板代码；全部使用普通字符串书写，避免模板字面量。

export const ANDROID_APP_PLUS_TOPICS = [
  {
    id: "fragment-lifecycle",
    domainId: "android-app",
    module: "组件与状态",
    title: "Fragment 状态机、视图生命周期与重建路径",
    subtitle: "Fragment 不是小 Activity，而是 FragmentManager 管理的一段可重建状态。",
    minutes: 40,
    difficulty: 3,
    tags: ["Fragment", "FragmentManager", "viewLifecycleOwner", "FragmentFactory"],
    keyPoints: [
      "Fragment 的状态由 FragmentManager 的事务推进，而不是由开发者按回调顺序驱动",
      "back stack 中的 Fragment 实例存活但 View 被销毁，两者生命周期必须分开管理",
      "系统重建走无参构造，参数与依赖只能通过 arguments、FragmentFactory 或字段注入提供",
      "childFragmentManager 拥有独立的返回栈与 ViewModelStore，不能与父管理器混用",
      "Fragment Result API 按 key 定向投递，双方进入 STARTED 后才交付，重建不丢结果",
    ],
    sections: [
      {
        type: "p",
        text: "Fragment 常被当成小一号的 Activity，但它实际上是 FragmentManager 状态机管理的可重建片段。Activity 的创建由 AMS 驱动，Fragment 的状态推进只由事务驱动：add、replace、hide、detach、popBackStack 会把一组 Fragment 推向某个目标状态，中间的迁移由 FragmentStateManager 完成，而不是开发者按顺序调用回调。状态值从 INITIALIZING、CREATED、VIEW_CREATED、AWAITING_EXISTENCE_CHANGE、STARTED 一路推进到 RESUMED，回退时反向执行，且只有当前状态与目标状态之间存在差异的回调才会被触发。状态机的输入是事务，输出是回调，因此不要用 isAdded、isVisible 这类布尔值拼装生命周期判断，它们在事务执行到一半时会给出误导结果。理解这一点之后，回调没走、View 已经没了、结果收不到这类问题，都能先从状态机的位置得到解释。换句话说，先确认 Fragment 当前处于状态机的哪一格，再问回调为什么没来，比在回调里加日志更有效。状态机的迁移是幂等的，重复执行同一个事务不会重复触发同一组回调。把状态机想成一张有向图，事务是边，回调是节点上的副作用，就能理解为什么有的回调只发生一次、有的会重复。",
      },
      {
        type: "h",
        text: "实例栈与视图栈是两条线",
      },
      {
        type: "p",
        text: "Fragment 实例的生命周期与它的 View 生命周期并不同步。进入 back stack 的 Fragment 只会被推进到 CREATED，View 被销毁，但实例保留在 FragmentStore 中，目的是让界面重建时复用同一个实例与其 ViewModel。FragmentStateManager 在销毁视图时调用 performDestroyView，随后把状态置回 CREATED；再次回到前台时重新执行 onCreateView 与 onViewCreated。因此任何挂在实例上的 View 引用都必须断开，binding 置空不是代码风格问题，而是正确性问题：Fragment 持有 binding，binding 持有 root View，root View 又持有 Activity 的 Window，这条链会让已销毁的界面无法回收。如果 View 在 onDestroyView 之后仍被协程访问，典型表现是空指针，更隐蔽的后果是整棵 DecorView 无法回收。AWAITING_EXISTENCE_CHANGE 这个中间态也值得注意：add 之后立即 remove 时，事务会在一次执行中合并，避免创建又立刻销毁 View 的浪费。这种合并也意味着同一个事务内多次操作同一个 Fragment 时，只有最终状态会触发回调。View 的创建与销毁可能发生多次，而 Fragment 的 onCreate 只发生一次，这个次数差异是许多初始化副作用的来源。",
      },
      {
        type: "code",
        title: "把参数放 arguments，把收集绑到 viewLifecycleOwner",
        language: "kotlin",
        code: "class DetailFragment : Fragment(R.layout.fragment_detail) {\n    private val args: DetailArgs by lazy { DetailArgs.fromBundle(requireArguments()) }\n    private var _binding: FragmentDetailBinding? = null\n    private val binding get() = _binding!!\n\n    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {\n        _binding = FragmentDetailBinding.bind(view)\n        viewLifecycleOwner.lifecycleScope.launch {\n            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {\n                viewModel.state.collect { binding.title.text = it.title }\n            }\n        }\n    }\n\n    override fun onDestroyView() {\n        _binding = null\n        super.onDestroyView()\n    }\n}",
      },
      {
        type: "p",
        text: "重建路径必须与首次创建路径一致。系统恢复时通过 FragmentFactory.instantiate 构造实例，默认实现要求类有公开的无参构造函数；如果 Fragment 只有带参构造函数，进程恢复会直接抛 InstantiationException。参数要写进 arguments，因为 arguments 会被 FragmentState 序列化进 Bundle，而普通字段不会。依赖也不应塞进构造函数：Hilt 的 @AndroidEntryPoint 在编译期生成注入代码，在 attach 时机完成字段注入，系统重建时仍能拿到依赖。setRetainInstance 已经废弃，替代品是 ViewModel，区别在于 ViewModel 不持有 View，且能在配置变更时被转交。自定义 FragmentFactory 适合需要注入构造参数的场景，但要在 super.onCreate 之前把工厂设置给 FragmentManager，否则恢复路径仍走默认工厂。这也解释了一个常见困惑：为什么在 onCreate 里设置工厂对已经恢复的 Fragment 不生效。如果必须在构造期拿到依赖，宁可把依赖做成无状态的 provider，也不要让构造函数承担参数传递。工厂替换后要回归从最近任务恢复的用例，这条路径最容易漏测。arguments 的序列化也意味着参数必须是基本类型或可序列化对象，复杂模型要转成 id 再在页面内查询。",
      },
      {
        type: "h",
        text: "childFragmentManager 是另一套事务域",
      },
      {
        type: "table",
        headers: ["场景", "应使用的管理器", "关键结果"],
        rows: [
          ["页面内切换子页面", "childFragmentManager", "子事务不进入 Activity 返回栈"],
          ["Fragment 内弹 DialogFragment", "childFragmentManager", "父 Fragment 销毁时一起清理"],
          ["与宿主 Activity 共享状态", "activityViewModels", "作用域是 Activity 的 ViewModelStore"],
          ["导航图内多页面共享", "navGraphViewModels", "作用域是 NavBackStackEntry"],
          ["跨页面回传结果", "setFragmentResult", "按 key 投递，双方 STARTED 后交付"],
        ],
      },
      {
        type: "p",
        text: "childFragmentManager 维护子 Fragment 的独立返回栈。父 Fragment 的 replace 只替换父容器里的内容，子事务由子管理器维护，两者不共享返回栈，也不共享 ViewModelStore。这带来两个直接后果：子 Fragment 里按返回键是否退出父页面，取决于你是否把子事务 addToBackStack；父 Fragment 被移除时子管理器随之销毁，但如果在父 Fragment 的 onDestroy 里手动清理子事务，反而可能触发 already added 异常。DialogFragment 必须用 childFragmentManager 展示，否则旋转后可能出现两个对话框：Activity 的管理器恢复了一份，父 Fragment 的管理器又恢复了一份。ViewPager2 的 FragmentStateAdapter 同样使用子管理器，它会在离屏页面上调用 remove，因此不要在子 Fragment 的 onDestroy 里执行只有退出页面才该做的清理。判断子管理器是否该独立，可以看子页面是否需要自己的返回栈和 ViewModel 生命周期。子管理器的结果不会跨到父管理器，跨层级通信要显式通过父 Fragment 转发。",
      },
      {
        type: "h",
        text: "事务时机与结果传递",
      },
      {
        type: "callout",
        tone: "warn",
        title: "commit 只是入队，不是执行",
        text: "commit 把事务排到主线程下一次调度，commitNow 同步执行但禁止 addToBackStack。commit 之后立刻 findFragmentById 可能拿到 null；在 onSaveInstanceState 之后提交会抛 IllegalStateException，此时要么收敛导航入口，要么明确接受状态丢失。",
      },
      {
        type: "p",
        text: "Fragment 之间通信有三条常见路径：接口回调、共享 ViewModel、Fragment Result API。接口回调最直接，但要求双方互相持有引用，重建后容易指向旧实例；共享 ViewModel 适合同一作用域内的页面，作用域选错就会把页面数据提升到 Activity 甚至进程级；Fragment Result API 用 key 定向投递，发送方 setFragmentResult，接收方 setFragmentResultListener，FragmentManager 负责在双方都进入 STARTED 之后交付，旋转或重建都不会丢结果。它的边界是只在同一管理器内有效，跨 Activity 仍要用 ActivityResult 或 deep link。如果传递的是一次性事件，用 replay 为 0 的 SharedFlow 或 Channel 配合 viewLifecycleOwner，不要用 observeForever 把订阅泄漏到进程结束。选择标准是结果的消费者与生产者是否共享生命周期，而不是个人偏好。无论选哪条路径，都要保证发送与接收使用同一个 key 常量，避免重构后静默失配。如果结果需要跨进程保留，仍要落到数据库，Fragment Result 只解决界面内的交付问题。如果结果需要在配置变更后仍然有效，应该把结果写入 ViewModel 或 SavedStateHandle，而不是只依赖 FragmentManager 的暂存。这也意味着 Fragment 的结果协议更适合页面内的短程通信，而不是跨页面的持久状态。",
      },
      {
        type: "list",
        items: [
          "onDestroyView 之后仍收到状态回调：检查是否误用了 Fragment 自身的 lifecycleScope",
          "旋转后出现两个 DialogFragment：统一用 childFragmentManager 展示并只注册一次监听",
          "进程恢复崩溃 InstantiationException：确认无参构造可用，参数只走 arguments",
          "返回栈里重复页面：检查事务是否在每次 onViewCreated 里重复提交",
          "结果回调丢失：确认接收方在发送前已注册，且 key 没有拼写漂移",
        ],
      },
    ],
    interview: [
      {
        q: "为什么 Fragment 进入 back stack 后 View 被销毁，实例却还在？",
        a: "FragmentManager 把返回栈中的条目视为可恢复状态，只把状态推进到 CREATED，并调用 destroyFragmentView 释放视图树，实例仍保存在 FragmentStore 中。这样 pop 回来时可以复用同一个实例与它的 ViewModel，避免重新构造和状态丢失。代价是实例可能比 View 活得久，所有 View 引用、监听器与协程都必须挂在 viewLifecycleOwner 上。如果实例也重建，返回栈里的 Fragment 状态就需要完整序列化，成本和失败面都会更大。",
        level: "高频",
      },
      {
        q: "把参数放进构造函数会发生什么？正确做法是什么？",
        a: "进程死亡后系统通过 FragmentFactory 重建 Fragment，默认实现反射调用无参构造函数，带参构造会直接抛 InstantiationException，表现为从最近任务恢复时崩溃。正确做法是把参数写进 arguments，由系统随 FragmentState 一起保存和恢复；需要复杂依赖时用 Hilt 的字段注入或自定义 FragmentFactory。arguments 只适合小数据，列表与 Bitmap 应存 id 后重新拉取。",
        level: "高频",
      },
      {
        q: "childFragmentManager 与父管理器有哪些实质差异？",
        a: "childFragmentManager 有独立的返回栈、独立的 FragmentStore 和独立的 ViewModelStore，生命周期跟随父 Fragment 的视图。父管理器管理的是宿主 Activity 空间里的 Fragment，两者的事务互不清理。子 Fragment 的返回行为由子事务是否 addToBackStack 决定，不会自动影响 Activity 返回栈。DialogFragment 必须挂在子管理器上，否则配置变更后父子两条恢复路径会各恢复一份，出现重复对话框。",
        level: "进阶",
      },
      {
        q: "Fragment Result API 相比接口回调解决了什么问题？",
        a: "接口回调要求双方持有引用，重建后引用可能指向旧实例，且没有统一的交付时机。Fragment Result API 以 key 为地址，由 FragmentManager 在双方都进入 STARTED 后交付，发送方不必知道接收方是谁，旋转与重建也不会丢结果。它只保证同一管理器内有效，跨 Activity 或跨任务仍要走 ActivityResult 或 deep link。使用时要注意接收方必须先注册，且 key 应集中定义避免漂移。",
        level: "进阶",
      },
      {
        q: "FragmentManager 在进程重建时具体恢复了哪些东西？",
        a: "FragmentManager 把活动 Fragment 的 FragmentState 写进 Activity 的 saved state，包括类名、tag、id、arguments、返回栈顺序、是否隐藏，以及各 Fragment 自己的 saved state。重建时 FragmentController 先恢复 FragmentStore，再按返回栈顺序重建实例，最后把 View 状态与 SavedStateHandle 回投。View 层级的状态由各 View 的 onSaveInstanceState 单独保存，需要 id 才能定位。未被加入管理器的 Fragment、临时字段和 View 引用都不在恢复范围内。",
        level: "系统",
      },
      {
        q: "事务在 onSaveInstanceState 之后提交，为什么系统要抛异常？",
        a: "提交之后系统无法保证新状态被写入已生成的 Bundle，重建时会出现 UI 与状态不一致，所以 FragmentManager 用 state loss 检查把这种不确定性暴露出来。commit 是异步入队，检查发生在执行时；commitNow 同步执行，检查更早。真正的问题是调用方把异步回调当成了同步 UI 操作，正确做法是导航前检查 isStateSaved，或把导航收敛到 STARTED 之后的单一入口。commitAllowingStateLoss 只适用于可以丢弃的 UI 变化，不应作为消除崩溃的常规手段。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Fragment 处于 back stack 中时，其状态通常停在哪个阶段？",
        options: [
          "RESUMED，因为实例仍然存在",
          "CREATED，实例存活但 View 已销毁",
          "INITIALIZING，等待重新 attach",
          "DESTROYED，实例与 View 都已回收",
        ],
        answer: 1,
        explanation: "返回栈中的条目被推进到 CREATED，视图被销毁而实例保留，pop 回来时重建视图以复用实例与 ViewModel。",
      },
      {
        q: "在 onViewCreated 中用 fragment.lifecycleScope 收集状态流，主要风险是？",
        options: [
          "收集会阻止 Fragment 进入后台",
          "每次重组都会重复注册导致内存翻倍",
          "View 销毁后收集仍在运行并访问已分离的 binding",
          "lifecycleScope 在 API 21 以下不可用",
        ],
        answer: 2,
        explanation: "Fragment 实例可能比 View 活得久，只有 viewLifecycleOwner 会在 onDestroyView 时取消收集。",
      },
      {
        q: "关于 FragmentFactory，哪条描述是准确的？",
        options: [
          "它只能用于创建 DialogFragment",
          "它必须在 super.onCreate 之前设置给 FragmentManager 才会作用于恢复路径",
          "它会绕过 arguments 的序列化，因此可以传任意对象",
          "它只在首次创建时被调用，重建时不会调用",
        ],
        answer: 1,
        explanation: "恢复发生在 super.onCreate 期间，工厂必须提前设置；它仍然要求参数可序列化，重建时同样会被调用。",
      },
    ],
  },
  {
    id: "activity-state-restore",
    domainId: "android-app",
    module: "组件与状态",
    title: "Activity 状态保存、进程死亡与恢复时序",
    subtitle: "进程会被杀，Bundle 不会；把恢复当成契约，而不是异常兜底。",
    minutes: 42,
    difficulty: 3,
    tags: ["onSaveInstanceState", "SavedStateRegistry", "进程死亡", "Bundle"],
    keyPoints: [
      "保存发生在 onStop 之后，且只适用于系统认为可能重建的场景",
      "View 层级状态按 id 遍历保存，没有 id 的 View 不会进入 Bundle",
      "SavedStateRegistry 把保存职责拆成可组合片段，供 ViewModel 与第三方组件接入",
      "Bundle 跨进程走 Binder，整个事务缓冲区约 1MB，超限会抛异常",
      "恢复发生在 onStart 之后、onResume 之前，此时只能读状态，不能再写回",
    ],
    sections: [
      {
        type: "p",
        text: "进程死亡不是异常，而是 Android 内存管理的常态。系统在回收应用进程前不会给你任何回调，能留下的只有 ActivityRecord 里保存的 Bundle。因此状态恢复不是可选的兜底，而是页面设计的一部分：任何在重建后必须立刻呈现的内容，要么来自这个 Bundle，要么来自本地数据库。把恢复当成契约之后，很多争论会自然消失，比如为什么旋转后数据还在、切后台回来却白屏，因为前者是配置变更，后者可能已经换了进程。判断一个页面是否健壮，可以打开不保留活动，把应用切到后台再回来，看它能否在无网络时给出可用的首帧。这类验收比任何代码规范都更能暴露恢复逻辑的缺口：如果页面依赖服务端返回才能渲染，说明状态分层没有做完，缓存策略也需要一起补上。恢复的目标不是还原每一个像素，而是让用户回到中断前的任务上下文，因此优先级要按业务影响排序。",
      },
      {
        type: "h",
        text: "保存与恢复的真实时序",
      },
      {
        type: "p",
        text: "保存与恢复有两条时间线。保存发生在 onStop 之后：系统先暂停、停止，再调用 onSaveInstanceState，最后才可能杀进程；Android P 之前它在 onPause 之后、onStop 之前，从 P 开始移到 onStop 之后。用户按返回键主动退出时不会调用它，因为系统知道这个界面不会再回来。恢复发生在 onStart 之后、onResume 之前，onRestoreInstanceState 只在存在保存状态时调用；onCreate 里的 savedInstanceState 也可能为空，不能假设它一定存在。多窗口让时序更绕：窗口失焦不等于停止，onSaveInstanceState 可能在 Activity 仍可见时被调用，因此它必须足够快，不能做 IO。这也意味着把数据库写入放在这个回调里，会直接拖慢转场。onSaveInstanceState 里做序列化会占用主线程，状态越大，转场越容易掉帧，这也是它必须只放小数据的原因之一；把耗时写入放到后台线程又会让保存时序失去保证，正确做法是压根不在这里写大对象。在 onStop 之后保存意味着应用已经不可见，此时再触发网络或数据库写入很容易被系统冻结，保存逻辑必须自包含。",
      },
      {
        type: "code",
        title: "只保存小状态，把恢复动作放到 onRestoreInstanceState",
        language: "kotlin",
        code: "class EditorActivity : ComponentActivity() {\n    private val vm: EditorViewModel by viewModels()\n\n    override fun onCreate(savedInstanceState: Bundle?) {\n        super.onCreate(savedInstanceState)\n        // SavedStateHandle 由系统在重建时回投，这里不要重复写入\n        setContent { EditorScreen(vm.state.collectAsStateWithLifecycle()) }\n    }\n\n    override fun onSaveInstanceState(outState: Bundle) {\n        super.onSaveInstanceState(outState)\n        // 只放小数据：草稿文本、当前步骤、列表锚点\n        outState.putString(KEY_DRAFT, draftText)\n        outState.putInt(KEY_STEP, currentStep)\n    }\n\n    override fun onRestoreInstanceState(savedInstanceState: Bundle) {\n        super.onRestoreInstanceState(savedInstanceState)\n        // 此时 View 树已恢复，可以安全地滚动到上次位置\n        binding.list.scrollToPosition(savedInstanceState.getInt(KEY_POS))\n    }\n}",
      },
      {
        type: "p",
        text: "View 层级的状态由系统遍历保存。dispatchSaveInstanceState 会为每个有 id 的 View 调用 onSaveInstanceState，把 SparseArray 写进 Bundle；没有 id 的 View 不会被保存，动态添加的输入框旋转后内容消失正是这个原因。saveEnabled 设为 false 可以关闭某个子树，saveFromParentEnabled 控制父容器是否代为保存。RecyclerView 依靠 LayoutManager 的 onSaveInstanceState 记录锚点位置，因此自定义 LayoutManager 必须实现它，否则恢复后滚动位置会回到顶部。理解这条遍历路径后，就能判断一个 View 的状态到底会不会被保存：看 id、看 saveEnabled、看父容器是否参与。如果 View 的状态还需要跨进程恢复，必须确保它的 id 在重建前后保持一致。如果 View 的 id 在重建前后发生变化，系统同样找不到它，因此动态生成的 id 要在保存与恢复之间保持稳定，不能每次创建都调用 generateViewId。保存与恢复是一对镜像操作，任何只在保存侧加字段而不在恢复侧消费的改动，都会留下无声的垃圾数据。View 的保存顺序与添加顺序一致，恢复时按相反顺序回投，因此自定义 ViewGroup 不要依赖兄弟节点的保存时机。",
      },
      {
        type: "h",
        text: "SavedStateRegistry 把状态切成片段",
      },
      {
        type: "table",
        headers: ["数据", "承载方式", "存活范围", "注意点"],
        rows: [
          ["输入框文本、滚动位置", "View 自身 onSaveInstanceState", "随 Activity 重建", "需要稳定 id"],
          ["页面 id、筛选条件", "SavedStateHandle", "随 ViewModel 重建", "只放小数据"],
          ["草稿全文", "本地数据库或文件", "跨进程、跨版本", "写入要防抖"],
          ["一次性事件", "不保存，重建后重算", "随进程消失", "不要塞进 Bundle"],
          ["大图与长列表", "磁盘缓存", "独立于进程", "设计清理策略"],
        ],
      },
      {
        type: "p",
        text: "SavedStateRegistry 把保存职责拆成可组合的片段。Activity 在 onCreate 里创建 SavedStateRegistryController 并 performRestore，注册的 SavedStateProvider 会在保存阶段被逐个调用，各自的 Bundle 合并成一个总 Bundle；恢复时 consumeRestoredState 只允许消费一次，之后注册的 provider 拿到的是已恢复数据的视图。ViewModel 通过 SavedStateHandle 接入这套机制：SavedStateViewModelFactory 从 CreationExtras 里取出 SAVED_STATE_REGISTRY_OWNER_KEY 与 DEFAULT_ARGS_KEY，构造出带默认值的 handle。多个组件用相同的 key 会互相覆盖，因此 key 要像数据库列名一样集中管理。它也解释了为什么在 init 里写 handle 的值会覆盖恢复值：构造顺序早于消费顺序。SavedStateHandle 的默认值只在没有恢复数据时生效，不能用它判断是不是首次创建，否则恢复路径会被误判为冷启动，从而重复初始化或重复请求。SavedStateProvider 的 key 应该由组件自己声明，避免宿主与库之间因为同名 key 互相覆盖。",
      },
      {
        type: "h",
        text: "失败模式：大对象、时序与复用",
      },
      {
        type: "callout",
        tone: "warn",
        title: "Bundle 不是缓存",
        text: "Bundle 跨进程走 Binder，事务缓冲区约 1MB 且由进程内所有进行中的事务共享。把 Bitmap、长列表或整段 JSON 塞进去，轻则丢状态，重则直接抛 TransactionTooLargeException。只存 id、位置与短文本，其余重新加载。",
      },
      {
        type: "p",
        text: "最常见的失败是把 Bundle 当缓存。图片、列表、JSON 都应该只存 id 或文件路径，内容在重建后重新拉取；如果首帧必须离线可用，就先读本地缓存再发网络请求，而不是等网络返回再渲染。第二个失败是时序：恢复发生在 onStart 之后，如果 UI 在 onCreate 里就发起导航，会在状态回投之前跳走，表现为恢复后仍停在默认页。第三个失败是启动模式：singleTask 复用实例时不会重新走 onCreate，新 Intent 只送到 onNewIntent，页面必须把新参数解析成状态再刷新，而不是继续用旧字段。线上排查时先看 dumpsys 里的 ActivityRecord 状态与 icicle 是否存在，再判断是保存没写、写入被覆盖，还是恢复后又被业务逻辑重置。排查时把保存内容打印成 key 与字节数，比笼统地看内存曲线更快定位问题，也能提前发现某个字段悄悄膨胀成列表。Bundle 的序列化是同步的，key 越多耗时越线性，冷启动阶段尤其明显。如果恢复后的状态需要与服务端对齐，应该带上版本号或时间戳，避免用过期草稿覆盖新数据。版本号不匹配时宁可丢弃草稿，也不要把旧结构强行套在新版本上。",
      },
      {
        type: "list",
        items: [
          "恢复后白屏：确认首帧不依赖网络，且缓存读取早于请求",
          "旋转后滚动位置丢失：检查 RecyclerView 的 id 与 LayoutManager 状态保存",
          "偶发 TransactionTooLargeException：统计 Bundle 大小，移除大对象",
          "恢复后停在错误页面：检查是否在 onCreate 里重放了导航动作",
          "singleTask 页面显示旧数据：在 onNewIntent 中重新解析参数并更新状态",
        ],
      },
    ],
    interview: [
      {
        q: "Android P 前后 onSaveInstanceState 的时机有什么变化？为什么这样调整？",
        a: "P 之前它在 onPause 之后、onStop 之前执行，P 开始移到 onStop 之后。调整的原因是让保存与停止更贴近：应用进入后台后先完成停止流程，再统一保存状态，减少在可见状态下做序列化对转场的影响。无论哪个版本，它都不是销毁回调，用户主动返回时不会调用。因此不能把数据落盘完全寄托在这个回调上，重要数据应在产生时就持久化。",
        level: "高频",
      },
      {
        q: "为什么没有 id 的 EditText 旋转后内容会丢？",
        a: "系统保存 View 状态时按 id 建立 SparseArray 索引，没有 id 的 View 无法在重建后被定位，因此不会被写入也不会被恢复。动态添加的输入框通常没有分配 id，旋转后新创建的实例自然是空的。解决方式是通过 View.generateViewId 分配稳定 id，或把内容提升到 ViewModel 与 SavedStateHandle。还要注意 saveEnabled 与父容器的保存策略，它们会让有 id 的 View 也不参与保存。",
        level: "高频",
      },
      {
        q: "SavedStateHandle 与 onSaveInstanceState 应该怎么分工？",
        a: "onSaveInstanceState 面向 View 层级与 Activity 自身的瞬态状态，适合滚动位置、临时输入；SavedStateHandle 面向 ViewModel 的输入参数与页面状态，能直接参与数据流，也便于测试。两者最终都写进同一个 Bundle，容量约束相同。业务数据不应放在任何一边，而应落数据库；恢复时用 id 重新查询。分工的判断标准是这份状态属于视图还是属于页面模型。",
        level: "进阶",
      },
      {
        q: "进程死亡恢复后，如何避免重复请求与重复导航？",
        a: "核心原则是让 UI 由状态驱动，而不是由事件驱动。导航目标从 SavedStateHandle 读取，恢复时只重建当前页面，不重放历史 navigate 调用；请求由 ViewModel 的 init 触发，并用缓存或请求去重避免重复。如果必须在 UI 层判断，用 savedInstanceState 是否为空区分首次创建与恢复，但更稳的是让数据层幂等。最后要验证飞行模式下杀进程恢复，页面应显示缓存而不是空白或无限加载。",
        level: "进阶",
      },
      {
        q: "TransactionTooLargeException 的底层原因是什么？如何定位？",
        a: "Activity 的状态通过 Binder 事务回传给 system_server，Binder 的进程共享缓冲区约 1MB，所有并发事务共同占用。保存的 Bundle 过大时事务失败，应用侧看到 TransactionTooLargeException，system_server 侧可能只记录一次失败。定位时可以在 onSaveInstanceState 里统计各 key 的序列化大小，或抓取 traces 与 logcat 中的事务失败记录。规避方式是只存标识与小状态，大数据放磁盘，并用 SavedStateHandle 控制写入量。",
        level: "系统",
      },
      {
        q: "任务栈里有多个 Activity 时，进程重建后系统如何恢复？",
        a: "AMS 为任务栈中的每个 ActivityRecord 保存状态，进程重建后按栈顺序恢复 Activity，只有栈顶可见的实例会走到 RESUMED，其余在创建后停在 STOPPED 或 CREATED。每个 Activity 的 Bundle 独立回投，因此各自都要满足恢复契约。singleTask 或 singleInstance 会影响任务归属与返回栈形态，但不改变“每个 Activity 各自保存状态”的事实。排查多页面恢复问题时，要逐层看 dumpsys activity activities 中的状态与任务结构。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "从 Android P 开始，onSaveInstanceState 通常在什么之后调用？",
        options: [
          "onPause 之后、onStop 之前",
          "onStop 之后",
          "onDestroy 之后",
          "与 onCreate 同时",
        ],
        answer: 1,
        explanation: "P 起保存移到 onStop 之后；它不保证一定调用，用户主动返回时不会保存。",
      },
      {
        q: "把一张大图直接放进 onSaveInstanceState 的 Bundle，最可能的结果是？",
        options: [
          "系统自动压缩后保存",
          "TransactionTooLargeException 或状态丢失",
          "图片被保存到应用私有目录",
          "只保存缩略图，不影响其他状态",
        ],
        answer: 1,
        explanation: "Bundle 走 Binder，事务缓冲区约 1MB，大对象会导致事务失败；图片应存路径或 id。",
      },
      {
        q: "系统保存 View 层级状态时，定位 View 的依据是？",
        options: [
          "View 的类名与顺序",
          "View 的 id",
          "View 的宽高",
          "View 在布局中的层级深度",
        ],
        answer: 1,
        explanation: "dispatchSaveInstanceState 用 id 作为 SparseArray 的 key，没有 id 的 View 无法被保存与恢复。",
      },
    ],
  },
  {
    id: "view-touch-dispatch",
    domainId: "android-app",
    module: "组件与状态",
    title: "触摸事件分发、拦截与滑动冲突",
    subtitle: "触摸是一条责任链，ACTION_DOWN 决定归属，ACTION_CANCEL 负责收尾。",
    minutes: 38,
    difficulty: 3,
    tags: ["MotionEvent", "事件分发", "滑动冲突", "NestedScrolling"],
    keyPoints: [
      "事件从 Activity 经 Window 到 DecorView 逐层下发，返回值决定是否消费",
      "onInterceptTouchEvent 只影响后续事件，已下发的事件不会回收",
      "ACTION_DOWN 无人消费时后续事件不再下发，这是点击失效与冲突的根因",
      "requestDisallowInterceptTouchEvent 只能阻止拦截，不能撤销已发生的事件",
      "父容器夺走事件时会补发 ACTION_CANCEL，子 View 必须复位内部状态",
    ],
    sections: [
      {
        type: "p",
        text: "触摸事件是一条责任链，不是一组回调。系统从 InputDispatcher 把事件送到应用主线程，经 ViewRootImpl 分发给 DecorView，再由 ViewGroup 逐层决定是拦截、分发还是自己消费。整条链上每个节点都要回答两个问题：这个事件是否属于我，以及我是否已经处理了它的起点。ACTION_DOWN 是唯一能建立归属的事件，如果它没有被任何 View 消费，后续的 MOVE 与 UP 就不会再下发，这也是点击没反应与滑动冲突最常见的根因。把分发理解为责任链之后，onInterceptTouchEvent 的返回值、requestDisallowInterceptTouchEvent 的作用范围、ACTION_CANCEL 的语义就有了统一解释。责任链的每一层都可以选择消费、拦截或放行，理解这一点比记住回调顺序更重要，因为冲突往往来自某一层错误地宣布了所有权。真正稳定的做法是把方向判断集中到一处，其他层只负责状态复位。责任链的返回值不仅决定当前事件，还会改变后续事件的路由，因此调试时要同时看 DOWN 与第一个 MOVE 的返回值。",
      },
      {
        type: "h",
        text: "一次触摸的三段式责任链",
      },
      {
        type: "p",
        text: "一次触摸会经过三段：dispatchTouchEvent 负责把事件送到正确的子 View，onInterceptTouchEvent 允许父容器在中途夺走事件，onTouchEvent 是最终消费点。ViewGroup 在 ACTION_DOWN 时遍历子 View，用点和矩形做命中测试，找到第一个愿意接收的子 View 后记录为 TouchTarget；后续事件直接发给它，不再重新命中测试。返回值决定消费：dispatchTouchEvent 返回 true 表示事件已被处理，返回 false 会让父容器有机会自己处理。onInterceptTouchEvent 只对后续事件生效，一旦返回 true，之前已经下发给子 View 的事件不会回收，系统会补一个 ACTION_CANCEL 通知子 View 复位。如果子 View 在 DOWN 时返回 false，父容器会继续询问下一个子 View，直到有人接收或父容器自己处理。TouchTarget 会在 UP 或 CANCEL 后清空，因此下一次手势必须重新从 DOWN 建立归属；如果中途 View 被移除，系统也会给残留的 target 补发 CANCEL。如果父容器在 DOWN 时返回 false，系统会认为整条链路无人处理，连滑动都不会再送来。命中测试会考虑 View 的可见性、enabled 与点击区域，但不会因为 alpha 为 0 就跳过，透明遮罩常常因此拦截事件。",
      },
      {
        type: "code",
        title: "按方向阈值拦截，把点击与纵向滚动留给子 View",
        language: "kotlin",
        code: "class SwipeLayout @JvmOverloads constructor(\n    context: Context,\n    attrs: AttributeSet? = null,\n) : FrameLayout(context, attrs) {\n    private val slop = ViewConfiguration.get(context).scaledTouchSlop\n    private var downX = 0f\n\n    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {\n        when (ev.actionMasked) {\n            MotionEvent.ACTION_DOWN -> downX = ev.x\n            MotionEvent.ACTION_MOVE -> {\n                // 横向位移超过阈值才夺走事件，点击与纵向滚动仍交给子 View\n                if (abs(ev.x - downX) > slop) return true\n            }\n            MotionEvent.ACTION_UP,\n            MotionEvent.ACTION_CANCEL -> downX = 0f\n        }\n        return super.onInterceptTouchEvent(ev)\n    }\n}",
      },
      {
        type: "p",
        text: "滑动冲突的本质是谁来判断手势方向。父容器在 DOWN 时无法知道用户要横滑还是竖滑，只能在 MOVE 阶段根据位移与速度做判断。常用阈值是 scaledTouchSlop，它按密度换算，直接写死像素在不同设备上表现完全不同。判断为横向滑动后，父容器在 onInterceptTouchEvent 返回 true，子 View 收到 ACTION_CANCEL，后续 MOVE 由父容器处理。requestDisallowInterceptTouchEvent 允许子 View 请求父容器不要拦截，但它只影响 onInterceptTouchEvent 的调用，不会撤销已经发生的拦截，也不会阻止父容器在 dispatchTouchEvent 里直接处理。使用时要成对：DOWN 时请求，UP 或 CANCEL 时释放，否则下一次手势会继承上次的禁止状态。速度追踪器要成对使用：DOWN 时 reset，MOVE 时 addMovement，UP 时计算；忘记 reset 会把上一次手势的速度带进来，导致 fling 判断异常，阈值如果取像素每秒还要按密度归一化。速度追踪器与最小滑动阈值要一起调，阈值太小会把轻微抖动识别成滑动，太大则让快速滑动显得迟钝。",
      },
      {
        type: "h",
        text: "滑动冲突的三种解法",
      },
      {
        type: "table",
        headers: ["冲突类型", "常用方案", "主要代价"],
        rows: [
          ["父横滑、子竖滑", "父容器按斜率拦截", "要处理 CANCEL 与边界回弹"],
          ["列表嵌套列表", "NestedScrollingChild 与 Parent", "接入成本高，行为要自己定义"],
          ["点击与长按竞争", "GestureDetector 加状态机", "长按后要吞掉 UP"],
          ["双击与单击", "延迟单击判定", "增加一次点击延迟"],
          ["手势与系统返回", "gesture exclusion 区域", "可能与系统手势冲突"],
        ],
      },
      {
        type: "p",
        text: "三种主流解法各有边界。外部拦截法在父容器里判断方向，代码集中、可控性强，但父容器必须知道子 View 的滚动状态，否则会在子 View 已经滚到边界时仍然拦截。内部拦截法让子 View 调用 requestDisallowInterceptTouchEvent，适合子 View 更了解自身状态的场景，代价是父子耦合。NestedScrolling 把滚动变成协作协议：子 View 在滚动前把消耗量交给父 View，父 View 可以把剩余量用于折叠工具栏或下拉刷新，RecyclerView 与 CoordinatorLayout 都基于它。选择时先问谁拥有滚动状态，再问边界情况由谁处理，答案通常指向嵌套滚动，而不是继续在 onTouchEvent 里加 if。嵌套滚动的关键在于 consumed 的传递：子 View 先消费，再把剩余量交给父 View，父 View 消费后把新的 consumed 回传，双方都不能假设自己是唯一消费者。滚动边界要显式回传，否则父容器会误判子 View 还能继续滚。方向锁一旦建立，本次手势内不应反悔。嵌套滚动还要处理 fling 的传递，否则子 View 停止滚动后父容器不会接管惯性，手感会突然中断。",
      },
      {
        type: "h",
        text: "多指、取消与状态复位",
      },
      {
        type: "callout",
        tone: "warn",
        title: "ACTION_CANCEL 不是可选项",
        text: "父容器拦截后，子 View 会收到 ACTION_CANCEL。此时必须停止动画、清除按压态、释放 VelocityTracker，并把内部状态复位到空闲；只处理 UP 不处理 CANCEL，会留下按不动的按钮或一直高亮的列表项。",
      },
      {
        type: "p",
        text: "多指事件让索引与身份分离。MotionEvent 的 pointerIndex 是数组下标，pointerId 才是手指的稳定身份；中途抬起一根手指会让索引重排，用索引缓存状态会错位。ACTION_POINTER_DOWN 与 ACTION_POINTER_UP 要配合 actionIndex 使用，缩放与旋转要基于两根手指的 id 计算。事件批量到达时，getHistorical 系列方法能拿到两帧之间的采样点，画板类应用必须用它，否则快速滑动会画成折线。Compose 的 pointerInput 用 awaitPointerEvent 暴露同一套数据，但取消了索引概念，改用 PointerId 与 change 列表，迁移时要重新理解消费与取消的语义。如果自定义 View 需要支持无障碍，还要在 onTouchEvent 之外实现 performClick，否则 TalkBack 的点击与手势会产生两套互不一致的路径。触摸事件与无障碍事件最终都汇聚到同一个 View，动作语义一致才能避免双路径。多指手势结束时，剩余手指的 pointerId 不变但索引会重排，所有以索引为 key 的临时状态都要迁移。如果手势中途被系统打断，CANCEL 与 pointer up 的顺序也不应假设。调试时把事件序列打印成 action、id 与坐标三元组，比单看断点更直观。也更接近系统真实行为。",
      },
      {
        type: "list",
        items: [
          "点击无响应：确认 DOWN 是否被某个透明覆盖层消费",
          "横滑时子按钮卡住：在父容器拦截后检查子 View 是否处理 CANCEL",
          "滑动方向判断抖动：用斜率与最小位移双重阈值，不要只看单帧",
          "多指缩放错位：用 pointerId 而非 pointerIndex 记录手指",
          "嵌套列表滚动卡顿：检查 NestedScrolling 的 consumed 计算与 fling 衔接",
        ],
      },
    ],
    interview: [
      {
        q: "onInterceptTouchEvent 返回 true 后，子 View 会收到什么？",
        a: "子 View 会收到一个 ACTION_CANCEL，随后同一手势的 MOVE 与 UP 都改由父容器处理。CANCEL 的作用是告诉子 View 这个手势不再属于它，必须复位按压态、停止动画并释放速度追踪器。已经下发的事件不会被撤回，所以父容器在拦截前造成的影响要由子 View 自己清理。若子 View 之前调用了 requestDisallowInterceptTouchEvent，父容器不会再收到拦截机会。",
        level: "高频",
      },
      {
        q: "为什么 ACTION_DOWN 没有 View 消费时，后续事件不会下发？",
        a: "DOWN 是建立手势归属的唯一时机，系统需要确定这条手势由哪个 View 接收。如果从 DecorView 到子 View 都没有 onTouchEvent 返回 true，ViewRootImpl 会认为本次手势无人处理，后续 MOVE 与 UP 不再派发。常见原因是根布局没有可点击背景、覆盖层拦截后返回 false、或者子 View 被设为不可点击。排查时可以在 dispatchTouchEvent 里打印返回值，确认断点发生在哪一层。",
        level: "高频",
      },
      {
        q: "requestDisallowInterceptTouchEvent 能解决所有滑动冲突吗？",
        a: "不能。它只让父容器跳过 onInterceptTouchEvent，如果父容器在 dispatchTouchEvent 里直接处理事件，或者冲突来自两个兄弟 View，它无从生效。它也不撤销已经发生的拦截，子 View 仍可能已经收到 CANCEL。适合的场景是子 View 明确知道自己要接管手势，比如 ViewPager 内的横向图表。更通用的方案是嵌套滚动协议，把消耗量在父子之间显式传递。",
        level: "进阶",
      },
      {
        q: "如何设计一个同时支持横滑删除与纵向滚动的列表项？",
        a: "先让列表项在 DOWN 时记录起点，MOVE 时比较横纵位移：纵向占优就把事件交还列表，横向占优才接管并调用 requestDisallowInterceptTouchEvent 防止列表中途拦截。接管后要处理 CANCEL、越界回弹与快速滑动，删除动作只在位移与速度同时达标时触发。列表侧应使用 NestedScrolling 或让子项显式声明方向，避免双方都靠斜率猜测。最后要在多指、无障碍与 RTL 布局下验证，滑动方向与阈值都可能不同。",
        level: "进阶",
      },
      {
        q: "MotionEvent 的批量采样是什么？为什么画板必须处理？",
        a: "触摸采样率高于渲染帧率时，系统会把两帧之间的多个采样点合并进一个 MotionEvent，历史点通过 getHistoricalX/Y 读取。如果只处理当前点，快速划动会被简化成折线，笔画出现棱角。画板应按历史点逐段插值并做平滑，同时控制点数量避免过度绘制。Compose 的 PointerEvent 同样提供 historical 信息，需要主动遍历。忽略批量数据不会崩溃，但会直接损失笔迹质量。",
        level: "系统",
      },
      {
        q: "从 InputDispatcher 到 View，一次点击经历了哪些线程与队列？",
        a: "输入事件由 InputReader 从 evdev 读取，交给 InputDispatcher 做命中测试与窗口定位，再通过 socket 发给应用。应用侧 InputEventReceiver 在主线程的 Looper 中反序列化，ViewRootImpl 调用 DecorView 的 dispatchTouchEvent，之后才是 View 树的分发。如果主线程正在处理长任务，事件会在队列里等待，表现为点击延迟甚至 ANR。InputDispatcher 还有 ANR 超时监控，5 秒未处理会记录输入事件超时。理解这条链路就能区分是系统没送到、应用没消费，还是主线程被阻塞。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "父容器在 onInterceptTouchEvent 返回 true 后，正在接收事件的子 View 会收到？",
        options: [
          "ACTION_UP",
          "ACTION_CANCEL",
          "什么都不收到，事件静默转移",
          "一个新的 ACTION_DOWN",
        ],
        answer: 1,
        explanation: "系统补发 ACTION_CANCEL 通知子 View 手势被夺走，子 View 必须复位按压态与内部状态。",
      },
      {
        q: "自定义 ViewGroup 的 onInterceptTouchEvent 对哪个事件第一次生效？",
        options: [
          "当前正在处理的 ACTION_DOWN",
          "下一个 ACTION_MOVE 及之后的事件",
          "只有 ACTION_UP",
          "所有历史事件都会被重新分发",
        ],
        answer: 1,
        explanation: "拦截不会撤回已下发的事件，从后续事件开始生效，并给子 View 补一个 CANCEL。",
      },
      {
        q: "关于 pointerId 与 pointerIndex，正确的说法是？",
        options: [
          "两者始终相等",
          "pointerIndex 是稳定身份，pointerId 是数组下标",
          "pointerId 在手指生命周期内稳定，pointerIndex 会因其他手指抬起而重排",
          "多指场景下只需要 pointerIndex",
        ],
        answer: 2,
        explanation: "pointerId 标识一根手指，pointerIndex 是当前事件数组的下标，会随手指增减变化。",
      },
    ],
  },
  {
    id: "window-insets-edge-to-edge",
    domainId: "android-app",
    module: "组件与状态",
    title: "WindowInsets、Edge-to-Edge 与输入法动画",
    subtitle: "insets 是系统与应用的留白契约，消费它之前先想清楚谁该看到。",
    minutes: 42,
    difficulty: 3,
    tags: ["WindowInsets", "Edge-to-Edge", "IME", "刘海屏"],
    keyPoints: [
      "targetSdk 35 起 edge-to-edge 强制生效，不能再整体退回系统留白模式",
      "insets 描述系统 UI 占用的空间，不等于 padding，也不该无脑消费",
      "statusBars、navigationBars、ime、displayCutout、systemGestures 要分别处理",
      "IME 动画必须用 WindowInsetsAnimationCompat 跟随，不能只监听最终值",
      "消费 insets 会阻断子 View 接收，应用顺序与幂等性比数值更重要",
    ],
    sections: [
      {
        type: "p",
        text: "从 Android 15 起，targetSdk 35 的应用默认强制 edge-to-edge，setDecorFitsSystemWindows 不能再整体退回系统帮我留白的旧模式。这意味着窗口内容会绘制到状态栏与导航栏下方，状态栏图标、手势条、刘海与输入法都可能覆盖界面。insets 就是系统告诉你可以安全绘制到哪里的信息：它不是 padding 的替代品，而是描述系统 UI 占用了多少空间的契约。正确处理 insets 的应用在直板机、折叠屏、横屏与多窗口下都能保持可用；错误处理则表现为内容被遮挡、重复留白，或者键盘弹出时输入框被顶飞。真正的成本不在加 padding，而在重新审视每个页面的绘制层级。更麻烦的是，这些区域不是静态的：状态栏会隐藏，键盘会弹出，折叠屏形态会变化，任何一次性计算出的固定值都会在某个场景下失效。把 insets 处理抽成统一的容器或 Modifier，比在每个页面重复写一遍更可靠。把安全区当成布局输入而不是装饰，能避免在设置页、弹窗与全屏播放器之间出现三套不同的留白逻辑。",
      },
      {
        type: "h",
        text: "从 fitSystemWindows 到 WindowInsets",
      },
      {
        type: "p",
        text: "insets 的类型比想象中多。statusBars 与 navigationBars 描述系统栏，ime 描述输入法，displayCutout 描述刘海与挖孔，systemGestures 描述系统手势的可触区域，tappableElement 描述可点击的系统元素，captionBar 描述桌面模式下的标题栏。每种类型都有可见性与尺寸两组信息：isVisible 告诉你系统栏当前是否显示，getInsets 给出具体像素。旧 API 的 fitsSystemWindows 会把 insets 转成 padding 并消费掉，导致子 View 收不到；现代做法是用 ViewCompat.setOnApplyWindowInsetsListener 自己决定加 padding、加 margin 还是调整布局，并且明确是否消费。targetSdk 35 之后，系统不再替你处理状态栏区域，所有页面都要显式面对这个问题。WindowInsetsCompat 在旧系统上由兼容层模拟，因此不要假设所有类型都同时可用。getInsetsIgnoringVisibility 可以拿到系统栏隐藏时的预留尺寸，适合需要预留稳定布局的场景，但不要用它替代实时可见性判断；类型组合用 or 连接，消费时却要按类型分别判断，不能因为处理了状态栏就把导航栏一起消费。系统栏的可见性会随沉浸式模式变化，isVisible 为 false 时尺寸仍可能非零，布局要区分可见与预留空间。",
      },
      {
        type: "code",
        title: "edge-to-edge 下只加 padding，不消费 insets",
        language: "kotlin",
        code: "class MainActivity : ComponentActivity() {\n    override fun onCreate(savedInstanceState: Bundle?) {\n        super.onCreate(savedInstanceState)\n        enableEdgeToEdge()\n        setContentView(R.layout.activity_main)\n\n        val root = findViewById<View>(R.id.root)\n        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->\n            val bars = insets.getInsets(\n                WindowInsetsCompat.Type.systemBars() or\n                    WindowInsetsCompat.Type.displayCutout()\n            )\n            // 只更新 padding，返回原始 insets，让子 View 仍能收到\n            view.updatePadding(bars.left, bars.top, bars.right, bars.bottom)\n            insets\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "消费与传递的顺序比数值更重要。insets 从根 View 往下分发，任何一层调用 consumeSystemWindowInsets 或返回消费后的 insets，下游就拿不到原始值。常见错误是根布局把 insets 全部消费成 padding，列表项又各自加了一次状态栏高度，结果顶部出现双倍留白。正确做法是只在真正承载内容的容器上应用一次，并在需要全屏绘制的子 View 上显式传入未消费的 insets。ViewCompat 的 listener 可能被调用多次，动画期间每次都会来，所以更新要幂等，不能在里面做请求或写数据库。如果页面有沉浸式视频或图片，应让背景延伸到系统栏后，只给文字与控件加安全区。Compose 的 Scaffold 已经内置了 contentWindowInsets，使用时要避免在内容里再手动加一遍，否则同样会出现双倍留白。在 RecyclerView 或 Compose 列表里逐项加 insets 是常见的性能陷阱，应该在容器上统一处理一次。",
      },
      {
        type: "h",
        text: "IME 与手势导航",
      },
      {
        type: "table",
        headers: ["inset 类型", "触发场景", "处理方式"],
        rows: [
          ["statusBars", "状态栏显示或隐藏", "顶部 padding，或让背景延伸到栏后"],
          ["navigationBars", "手势条或三键导航", "底部 padding，横屏注意左右"],
          ["ime", "键盘弹出或收起", "用动画回调跟随位移"],
          ["displayCutout", "刘海、挖孔、瀑布屏", "安全区取四边最大值"],
          ["systemGestures", "手势导航", "左右边缘留出可滑动区域"],
        ],
      },
      {
        type: "p",
        text: "输入法是 edge-to-edge 最容易翻车的地方。adjustResize 在 edge-to-edge 下不再自动缩小窗口，必须监听 ime insets 并自己调整。只监听最终值会得到键盘先弹、内容后跳的两段式动画，正确做法是用 WindowInsetsAnimationCompat.Callback 拿到当前进度，把内容位移与键盘位置同步；如果只是简单表单，也可以在动画结束后一次性滚动到焦点。Android 11 起 ime 的 insets 在动画期间连续变化，配合 isVisible 可以判断是弹出还是收起。注意不要同时使用 adjustResize 与手动处理，否则会出现双倍位移。Compose 里用 WindowInsets.ime 与 imeNestedScroll 也要遵守同一原则：跟随动画，而不是在键盘完全弹出后补一次 padding。如果页面同时有底部导航栏与输入法，导航栏应随键盘上移或隐藏，而不是让两者叠加把内容挤没；这需要在动画回调里按当前 insets 取最大值。输入法动画的进度与曲线由系统提供，自己用线性插值会与键盘运动不一致，看起来像内容在追键盘。",
      },
      {
        type: "h",
        text: "刘海、横屏与多窗口",
      },
      {
        type: "callout",
        tone: "warn",
        title: "手势排除区有面积上限",
        text: "setSystemGestureExclusionRects 允许控件声明不响应系统返回手势的区域，但系统会限制总高度，滥用会被忽略。更重要的是，排除区只影响手势识别，不改变 insets；布局仍然要按 systemGestures 留出视觉边距。",
      },
      {
        type: "p",
        text: "横屏、折叠屏与多窗口会把假设逐个打破。横屏时导航栏可能跑到侧边，只加底部 padding 会让内容被遮住；折叠屏的铰链区域不是 insets，但布局要避开，通常用 Jetpack WindowManager 的 WindowLayoutInfo 判断。多窗口下应用可能只占屏幕一半，状态栏可能不在顶部，因此不要用固定的状态栏高度常量，一律读实时 insets。刘海区域在竖屏通常只影响顶部，横屏会切到侧边，displayCutout 的安全区要取四边最大值而不是只看 top。验证时至少覆盖竖屏、横屏、分屏、手势导航与三键导航五种组合，任何固定 dp 的假设都会在其中一种下暴露。把安全区处理集中到少数容器，也让后续适配新形态只需改一处。验证时不要只看截图，打开开发者选项里的布局边界与安全区显示，能直接看到内容是否越过了系统区域。折叠屏的铰链与多窗口的分隔条不属于 insets，但会改变可用区域，布局要结合 WindowLayoutInfo 与实时尺寸。每次配置变化都要重新读取，而不是在 Application 启动时缓存一次。这样才能覆盖展开与折叠两种形态。也才能发现跨窗口的边界问题。",
      },
      {
        type: "list",
        items: [
          "顶部双倍留白：检查是否既用了 fitsSystemWindows 又手动加 padding",
          "键盘弹出遮住输入框：用 WindowInsetsAnimationCompat 跟随 ime 位移",
          "横屏内容被导航栏遮挡：按实际 insets 四边计算，不写死底部",
          "刘海屏文字被裁：displayCutout 安全区取四边最大值",
          "子 View 收不到 insets：确认上层是否消费了 systemBars 或 ime",
        ],
      },
    ],
    interview: [
      {
        q: "targetSdk 35 强制 edge-to-edge 后，哪些旧做法会失效？",
        a: "依赖 fitsSystemWindows 自动加 padding 的布局会失效，因为系统不再替应用保留系统栏区域；setDecorFitsSystemWindows(true) 也无法整体退回旧行为。固定写死状态栏高度的页面会在横屏、分屏与刘海设备上错位。依赖 adjustResize 自动缩小窗口的表单，会因为输入法不再改变窗口尺寸而被遮挡。迁移方式是统一用 WindowInsetsCompat 监听并显式应用安全区，同时处理 ime 动画。",
        level: "高频",
      },
      {
        q: "为什么说 insets 不等于 padding？",
        a: "insets 描述系统 UI 占用了多少空间，是输入信息；padding 是一种输出方式，还可以用 margin、偏移或布局约束来响应。把两者等同会导致两个问题：全屏背景也被加上 padding，失去延伸效果；上层消费 insets 后下层拿不到，出现重复或缺失留白。正确做法是先读取对应类型的 insets，再决定由哪个 View 以什么方式应用，并保留未消费的 insets 传给子 View。",
        level: "高频",
      },
      {
        q: "如何让输入法弹出时内容平滑跟随，而不是跳一下？",
        a: "使用 WindowInsetsAnimationCompat.Callback 监听 ime 类型的动画，在 onProgress 里按当前进度插值位移或 padding，而不是等 onApplyWindowInsets 的最终值。动画期间 insets 连续变化，直接设置 padding 也能得到近似效果，但要注意幂等与频率。简单表单可以在动画结束后滚动到焦点，复杂聊天界面应让列表底部随键盘同步抬升。不要同时启用 adjustResize，否则会出现双倍位移。",
        level: "进阶",
      },
      {
        q: "什么情况下应该消费 insets？举例说明。",
        a: "当某个容器已经完整处理了某类 insets，且不希望子 View 重复处理时，才应该消费。例如外层 Scaffold 已经把状态栏区域转成顶部内边距，内部页面就不需要再加一次；或者一个全屏播放器自己处理了刘海避让，内部的视频层应拿到已消费的 insets 以避免二次偏移。消费要限定类型，只消费 systemBars 不应把 ime 一起吃掉。消费后仍要把剩余 insets 继续往下传，而不是直接返回 CONSUMED 切断链路。",
        level: "进阶",
      },
      {
        q: "刘海屏与挖孔屏的 insets 在系统侧是如何计算的？",
        a: "DisplayCutout 由显示驱动与 WindowManager 根据屏幕物理开孔区域计算，包含 safeInsets 与 boundingRects；WMS 在计算窗口框架时把 cutout 合并进 insets，并按屏幕方向旋转坐标。应用拿到的 displayCutout insets 已经是相对当前窗口方向的安全区。因此横竖屏切换时数值会变，不能缓存成固定值。部分厂商还会把圆角与曲面边缘并入 safeInsets，实际值可能大于开孔本身。",
        level: "系统",
      },
      {
        q: "多窗口与折叠屏下，insets 的分发与普通全屏有什么不同？",
        a: "多窗口下应用窗口不再占据整个屏幕，WMS 按窗口实际边界重新计算 systemBars 与 cutout，状态栏可能只与某个窗口相邻，因此同一个页面在不同分屏比例下拿到的 insets 不同。折叠屏还要叠加铰链与折叠状态，WindowLayoutInfo 提供的是显示区域与遮挡信息，不属于 insets。分发路径仍是 ViewRootImpl 到 DecorView 逐层下发，但窗口边界变化会触发新的 insets 分发与配置变更。应用不能缓存首次 insets，必须在每次回调里重新计算布局。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "targetSdk 35 的应用，系统默认如何处理窗口与系统栏的关系？",
        options: [
          "继续由系统自动留出状态栏高度",
          "强制 edge-to-edge，内容绘制到系统栏下方",
          "只在手势导航下强制 edge-to-edge",
          "完全禁止绘制到导航栏区域",
        ],
        answer: 1,
        explanation: "Android 15 对 targetSdk 35 强制 edge-to-edge，应用必须自己读取并应用 insets。",
      },
      {
        q: "只监听 ime insets 的最终值来调整布局，典型表现是？",
        options: [
          "键盘与内容完全同步",
          "键盘先弹出，内容随后跳一下",
          "键盘无法弹出",
          "布局完全不变",
        ],
        answer: 1,
        explanation: "最终值在动画结束后才稳定，中途没有跟随，所以会出现两段式位移。",
      },
      {
        q: "上层 View 返回消费后的 insets，会对子 View 造成什么影响？",
        options: [
          "子 View 收到更大的 insets",
          "子 View 收不到被消费类型的原始值",
          "系统会自动补发一次",
          "只影响绘制，不影响布局",
        ],
        answer: 1,
        explanation: "消费会截断该类型 insets 的向下传递，子 View 只能看到剩余部分或零值。",
      },
    ],
  },
  {
    id: "viewmodel-savedstate",
    domainId: "android-app",
    module: "架构与工程",
    title: "ViewModel 作用域、SavedStateHandle 与创建链路",
    subtitle: "ViewModel 跨越配置变更，SavedStateHandle 跨越进程死亡，两者不能互相替代。",
    minutes: 38,
    difficulty: 3,
    tags: ["ViewModel", "SavedStateHandle", "CreationExtras", "作用域"],
    keyPoints: [
      "ViewModelStore 归 Activity、Fragment 或 NavBackStackEntry 所有，key 决定实例身份",
      "Factory 通过 CreationExtras 读取 SavedStateRegistryOwner，而不是反射持有 Activity",
      "SavedStateHandle 的默认值只在没有恢复数据时生效，不能用来判断首次创建",
      "viewModelScope 在 onCleared 时取消，实例被清理后不应再被复用",
      "导航作用域的 ViewModel 随 NavBackStackEntry 销毁，适合页面内多 Fragment 共享",
    ],
    sections: [
      {
        type: "p",
        text: "ViewModel 的价值不在于保存数据，而在于把页面状态从会重建的 View 层剥离出来。Activity 与 Fragment 会在配置变更时被销毁重建，但 ViewModelStore 通过 NonConfigurationInstance 被交给新实例，因此同一个 ViewModel 对象能跨旋转存活。这个机制有明确边界：它只跨越配置变更，不跨越进程死亡；进程被杀后 Store 随内存消失，能恢复的只有 SavedStateHandle 里的内容。把 ViewModel 当成页面级状态容器，把持久化交给数据库，把瞬时输入交给 SavedStateHandle，三者分工清楚，页面在旋转、切后台、进程重建三种场景下才都有确定行为。反过来，把列表数据塞进 ViewModel 并宣称“已经做了状态保存”，是线上白屏最常见的来源之一。还有一个常被混淆的点：ViewModel 不是 LifecycleOwner，它没有生命周期回调，只有 onCleared；因此它不能感知前后台，需要后台感知时应该用 ProcessLifecycleOwner 或把信号从 UI 传进来。把这三层边界画在架构图上，比在代码里到处判断 savedInstanceState 是否为空可靠得多。把 ViewModel 当成状态容器而不是事件总线，能避免把一次性提示做成会重复消费的 StateFlow。",
      },
      {
        type: "h",
        text: "创建链路决定实例身份",
      },
      {
        type: "p",
        text: "创建链路决定了实例身份。ViewModelProvider.get 先按 key 从 ViewModelStore 取，取不到才调用 Factory.create，创建后放回 Store；默认 key 是 ViewModel 类的 canonicalName，因此同一个 owner 下同类型只有一个实例。Factory 的入参从早期的 create(Class) 演进为 create(Class, CreationExtras)，SavedStateHandle 就是从 CreationExtras 里的 SAVED_STATE_REGISTRY_OWNER_KEY、VIEW_MODEL_STORE_OWNER_KEY 与 DEFAULT_ARGS_KEY 构造出来的。这意味着自定义 Factory 不需要再持有 Activity，也不需要反射；它只要能读到 extras，就能创建带参数的 ViewModel。理解这条链路之后，为什么两个 Fragment 拿不到同一个实例、为什么注入的 SavedStateHandle 是空的，都能直接定位到 key 或 owner 选错了。使用 Hilt 时，@HiltViewModel 生成的 Factory 会从 CreationExtras 中取出 SavedStateRegistryOwner，把 SavedStateHandle 作为可注入绑定提供给构造函数。自定义 key 适合同一 owner 下需要多个同类型实例的场景，例如列表页的多个筛选面板。如果同一个 owner 下确实需要多个同类型实例，key 要显式传入并保持稳定，否则重建后会拿到另一个实例。",
      },
      {
        type: "code",
        title: "用 CreationExtras 构造带 SavedStateHandle 的 ViewModel",
        language: "kotlin",
        code: "class CheckoutViewModel(\n    private val handle: SavedStateHandle,\n    private val repo: OrderRepository,\n) : ViewModel() {\n    val step: StateFlow<Int> = handle.getStateFlow(KEY_STEP, 0)\n\n    fun next() {\n        handle[KEY_STEP] = step.value + 1\n    }\n\n    val summary = repo.observeOrder(handle.get<String>(KEY_ORDER_ID).orEmpty())\n        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)\n\n    companion object {\n        private const val KEY_STEP = \"checkout_step\"\n        private const val KEY_ORDER_ID = \"order_id\"\n    }\n}",
      },
      {
        type: "p",
        text: "作用域由 owner 决定，而不是由代码位置决定。在 Activity 里用 by viewModels()，owner 是 Activity；在 Fragment 里用 by viewModels()，owner 是 Fragment；activityViewModels() 把 owner 换成宿主 Activity；navGraphViewModels() 把 owner 换成 NavBackStackEntry。Navigation 为每个返回栈条目维护独立的 ViewModelStore，pop 掉条目时触发 onCleared，因此页面级共享应该用 navGraphViewModels，而不是把状态提升到 Activity。共享本身没有错，错在共享范围大于业务生命周期：一个只在结算页使用的状态如果挂在 Activity 上，用户离开结算页后它仍然占着内存，也会在下次进入时带着旧值。判断 owner 是否合适，可以问一句：这个状态应该在什么时候被清掉。另一个容易出错的地方是 Fragment 的 viewLifecycleOwner：ViewModel 的作用域是 Fragment 实例，不是它的 View，所以 View 重建不会触发 onCleared，但 View 被销毁后不应再由 ViewModel 直接持有 View 引用。Activity 与 Fragment 的 ViewModel 同名时不会冲突，因为 Store 不同；真正冲突的是在同一个 Store 里用相同 key 创建不同类型。viewModelScope 的取消是协作式的，阻塞在 IO 里的代码不会立刻停止，因此长任务要支持取消或超时。",
      },
      {
        type: "h",
        text: "SavedStateHandle 是恢复通道",
      },
      {
        type: "table",
        headers: ["作用域", "owner", "清理时机", "典型用途"],
        rows: [
          ["Activity", "ComponentActivity", "Activity finish", "跨 Fragment 的页面级状态"],
          ["Fragment", "Fragment", "Fragment 销毁", "仅在当前页面使用的状态"],
          ["导航图", "NavBackStackEntry", "条目弹出返回栈", "页面内多 Fragment 共享"],
          ["View", "View 树", "View 分离", "自定义 View 的临时状态"],
          ["应用", "Application", "进程结束", "全局单例与缓存"],
        ],
      },
      {
        type: "p",
        text: "SavedStateHandle 是 ViewModel 与系统恢复机制之间的桥。它本质是一个键值容器，写入的值会在保存阶段进入 Bundle，恢复阶段回投；getStateFlow 与 getLiveData 让它能直接参与响应式数据流。两个细节经常被忽略：默认值只在没有恢复数据时生效，不能用它判断首次创建；在 init 里给同一个 key 赋值会覆盖恢复值，因为构造发生在消费之前。它适合存 id、筛选条件、步骤这类小数据，不适合列表与图片。测试时可以直接构造 SavedStateHandle(mapOf(\"orderId\" to \"42\"))，不需要真的杀进程，这让恢复逻辑可以被单元测试覆盖，也让“恢复后重复请求”这类缺陷更早暴露。恢复逻辑的测试优先覆盖参数缺失与类型不匹配两条路径。还要注意 handle 的写入是同步的，频繁写入会带来序列化开销；输入框这类高频变化的值应该先放内存，转场或 onStop 前再写入。删除 key 用 remove，读取不存在的 key 返回 null，泛型与类型不匹配时会抛 ClassCastException，因此 key 与类型要成对维护。handle 的读取与写入发生在主线程之外时，要确认线程安全；并发写入同一个 key 会互相覆盖。",
      },
      {
        type: "h",
        text: "泄漏、复用与状态错位",
      },
      {
        type: "callout",
        tone: "warn",
        title: "onCleared 之后不要再碰这个实例",
        text: "onCleared 触发时 viewModelScope 已被取消，之后再调用 launch 不会执行，状态也不会更新。把 ViewModel 缓存进单例或静态变量，会让它跨越本应结束的生命周期，既泄漏又制造难以复现的“点击无效”。",
      },
      {
        type: "p",
        text: "三类失败最常见。第一类是泄漏：ViewModel 持有 Activity、View 或回调，配置变更后旧 Activity 无法回收；正确做法是只持有 Application 级依赖，UI 引用通过观察者传递。第二类是复用：onCleared 之后 viewModelScope 已取消，如果再被外部持有并调用方法，协程不会启动，状态也不会更新，表现为点了没反应；因此不要缓存 ViewModel 引用到单例。第三类是状态错位：把一次性事件放进 StateFlow，旋转后重复消费；应该用 Channel 或带消费标记的事件流。排查时先看 ViewModel 的 owner 与 key，再看它持有了什么，最后看写入与消费的顺序，通常三步就能定位。还有一个隐蔽问题是初始化顺序：在 init 里发起网络请求，而参数来自 SavedStateHandle，如果参数在构造后才写入，请求会带着空值发出；应把参数作为构造参数传入，或在数据流里延迟读取。如果页面需要跨多次进入保留状态，应该把状态放进数据库或 DataStore，而不是把 ViewModel 提升到 Application。把作用域控制在页面内，清理时机才可预测，也更容易做内存回归测试。跨页面共享应该通过导航图或显式的数据层，而不是共享实例。共享实例会把清理责任变得模糊。",
      },
      {
        type: "list",
        items: [
          "旋转后数据重复加载：确认请求在 viewModelScope 且带缓存或去重",
          "两个 Fragment 状态不同步：检查是否用了 Fragment 作用域而非 navGraph",
          "进程恢复后参数为空：确认 SavedStateHandle 从 CreationExtras 注入",
          "退出页面后内存不降：用 LeakCanary 看 ViewModel 是否被单例持有",
          "事件被重复消费：把一次性事件改成 Channel 并只 collect 一次",
        ],
      },
    ],
    interview: [
      {
        q: "旋转屏幕后 ViewModel 为什么还在？进程死亡后为什么就没了？",
        a: "配置变更时 Activity 会销毁重建，但 ViewModelStore 被保存在 NonConfigurationInstance 中，由新 Activity 接管，所以实例没有被清理。进程死亡时整个地址空间被回收，ViewModelStore 随进程消失，系统只能回投之前保存的 Bundle。因此 ViewModel 适合保存可重建的页面状态，不能当作持久化。需要跨进程保留的 id、草稿要放进 SavedStateHandle 或数据库。",
        level: "高频",
      },
      {
        q: "SavedStateHandle 是如何被注入到 ViewModel 的？",
        a: "默认的 SavedStateViewModelFactory 从 CreationExtras 读取 SavedStateRegistryOwner 与 defaultArgs，构造出 SavedStateHandle 后传给 ViewModel 构造函数。CreationExtras 由 Activity 或 Fragment 在创建 Provider 时填充，因此不需要反射持有 Activity。自定义 Factory 只要从 extras 里取同样的 key，就能复现这套行为。如果注入的 handle 为空，通常是用了错误的 owner 或自定义 Factory 没有传递 extras。",
        level: "高频",
      },
      {
        q: "什么情况下应该用 activityViewModels 而不是 viewModels？",
        a: "当多个 Fragment 需要共享同一份页面状态，且共享范围正好是整个 Activity 时，用 activityViewModels。它让所有 Fragment 拿到 Activity 的 ViewModelStore 中的同一个实例，适合宿主与子页面协作的场景。风险是生命周期被拉长：Fragment 退出后 ViewModel 仍然存在，状态可能带着旧值进入下一次流程。如果共享范围只是导航图内的一两个页面，navGraphViewModels 更精确，pop 掉条目就会清理。",
        level: "进阶",
      },
      {
        q: "viewModelScope 与 lifecycleScope 应该如何选择？",
        a: "viewModelScope 跟随 ViewModel 的生命周期，配置变更时不会取消，适合页面级请求与数据加工；lifecycleScope 跟随 View 或 Activity 的生命周期，界面销毁就取消，适合收集 UI 状态与一次性动画。把长任务放在 lifecycleScope 会在旋转时被取消并重启，造成重复请求；把 UI 收集放在 viewModelScope 会在后台继续更新已销毁的 View。判断标准是任务的结果是否应该在配置变更后继续存在。",
        level: "进阶",
      },
      {
        q: "NavBackStackEntry 的 ViewModelStore 是如何创建与销毁的？",
        a: "NavController 为每个 NavBackStackEntry 创建一个 ViewModelStore，并在 entry 进入返回栈时保留；当条目被 pop 或导航图被清除时，NavControllerViewModel 会调用 clear，触发所有 ViewModel 的 onCleared。因此导航作用域的 ViewModel 生命周期与返回栈条目严格一致，而不是与 Activity 一致。同一个 destination 多次入栈会产生多个 entry，也就有多份 ViewModel；需要跨多次入栈共享时，应把作用域提升到导航图。",
        level: "系统",
      },
      {
        q: "SavedStateRegistry 在 Activity 重建时如何把状态分发给多个消费者？",
        a: "Activity 在 onCreate 中调用 performRestore，把 saved state 交给 SavedStateRegistry；注册的 SavedStateProvider 在保存阶段被逐个调用，返回的 Bundle 以 key 合并。恢复时 consumeRestoredState 返回合并后的 Bundle，并且只允许消费一次，之后注册的 provider 通过 registerSavedStateProvider 参与下一轮保存。ViewModel 通过 SavedStateHandle 接入这条链路，因此它拿到的是自己那一段状态。多个组件使用相同 key 会互相覆盖，这是状态错位的常见原因。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "同一个 Activity 中两次调用 ViewModelProvider.get(MyViewModel::class.java)，默认情况下会？",
        options: [
          "创建两个独立实例",
          "返回同一个实例，因为默认 key 是类名",
          "抛出异常，必须显式指定 key",
          "每次返回新实例但共享 SavedStateHandle",
        ],
        answer: 1,
        explanation: "默认 key 是 ViewModel 的 canonicalName，同一个 Store 下同类型只会创建一个实例。",
      },
      {
        q: "SavedStateHandle 中某个 key 设置了默认值，什么时候会用到这个默认值？",
        options: [
          "每次创建 ViewModel 时",
          "只有在没有恢复数据时",
          "每次进程死亡后",
          "永远不会用到",
        ],
        answer: 1,
        explanation: "有恢复数据时以恢复值为准，默认值只作为缺失时的兜底，因此不能用它判断首次创建。",
      },
      {
        q: "把页面级状态放在 Activity 作用域的 ViewModel 中，主要风险是？",
        options: [
          "旋转后状态丢失",
          "状态的生命周期长于页面，可能被旧值污染",
          "ViewModel 无法注入 SavedStateHandle",
          "Activity 无法被回收",
        ],
        answer: 1,
        explanation: "Activity 作用域会跨页面存活，离开页面后状态仍在，下次进入可能带着旧值。",
      },
    ],
  },
  {
    id: "hilt-di",
    domainId: "android-app",
    module: "架构与工程",
    title: "Hilt 组件树、作用域与编译期注入",
    subtitle: "依赖注入的可靠性来自编译期检查，而不是运行时查找的便利。",
    minutes: 40,
    difficulty: 3,
    tags: ["Hilt", "依赖注入", "组件作用域", "KSP"],
    keyPoints: [
      "Hilt 在编译期生成组件与注入代码，运行时只做查找，没有反射扫描",
      "组件层级固定，SingletonComponent 依附 Application，子组件可访问父组件绑定",
      "Scope 决定实例生命周期与可见性，@Singleton 不是性能优化开关",
      "Qualifier 与 multibinding 解决同类型多实例与集合注入",
      "测试与动态特性需要替换组件边界，用 @TestInstallIn 与独立的组件",
    ],
    sections: [
      {
        type: "p",
        text: "Hilt 的本质是编译期依赖注入：注解处理器读取 @Inject、@Module、@InstallIn，生成组件实现与工厂代码，运行时只做一次查找和赋值，没有反射扫描。这让它在启动阶段比运行时 DI 框架更可预测，但也把错误提前到了编译期：缺少绑定、作用域不一致、循环依赖都会直接构建失败。理解生成物比记住注解更重要：每个 @AndroidEntryPoint 的类都会生成一个 Hilt_ 前缀的父类，Activity 的真实继承链被改写，注入发生在 super.onCreate 之前。知道这一点，就能解释为什么不能在构造函数里做注入，也能解释为什么某些反射或热修复方案会与 Hilt 冲突。生成的代码可以直接在 build/generated 下阅读，遇到 MissingBinding 时先看生成的组件类，往往比搜索注解更快。Hilt 的注解本身不产生运行时开销，真正占空间的是生成的工厂类，R8 会按需裁剪。理解这一点，也能解释为什么增量编译时改动一个 @Module 会触发较多重编。生成的组件类可以在 build 目录查看，理解它有助于判断某个绑定到底在哪个作用域被创建。",
      },
      {
        type: "h",
        text: "编译期生成，而不是运行时扫描",
      },
      {
        type: "p",
        text: "组件是一棵固定的树。SingletonComponent 依附 Application，ActivityComponent 依附 Activity，FragmentComponent 依附 Fragment，ViewComponent 依附 View，ViewModelComponent 依附 ViewModel 的创建；此外还有 ServiceComponent 与 BroadcastReceiverComponent。子组件可以访问父组件的绑定，父组件不能访问子组件，这条规则决定了依赖方向。Scope 决定实例的生命周期：@Singleton 的实例在整个进程内只有一个，@ActivityScoped 的实例随 Activity 销毁，@ViewModelScoped 的实例随 ViewModel 销毁。把不该单例的对象标成 @Singleton，会让它持有 Activity 的 Context，最终变成泄漏；反过来，把无状态工具类标成 ActivityScoped 只会增加创建次数。自定义组件用 @DefineComponent 与 @ComponentEntryPoint 扩展，适合有明确生命周期的场景，例如登录会话；但每增加一层组件都会增加生成代码与理解成本，能复用现有层级就不要新建。组件的创建顺序是父先子后，销毁相反，因此子组件可以安全地读取父组件里的对象。组件的创建与销毁顺序固定，子组件销毁时不能假设父组件仍然可用，反向依赖会被编译器阻止。组件层级越深，生成代码越多，启动与编译成本都会上升。",
      },
      {
        type: "code",
        title: "用 Qualifier 区分同类型多实例",
        language: "kotlin",
        code: "@Module\n@InstallIn(SingletonComponent::class)\nobject NetworkModule {\n    @Provides\n    @Named(\"public\")\n    fun publicClient(): OkHttpClient = OkHttpClient.Builder().build()\n\n    @Provides\n    @Named(\"auth\")\n    fun authClient(tokenStore: TokenStore): OkHttpClient =\n        OkHttpClient.Builder()\n            .addInterceptor(AuthInterceptor(tokenStore))\n            .build()\n}\n\nclass Repo @Inject constructor(\n    @Named(\"auth\") private val client: OkHttpClient,\n) {\n    fun load() = client.newCall(Request.Builder().url(URL).build())\n}",
      },
      {
        type: "p",
        text: "模块负责提供绑定。@Binds 用于接口到实现的映射，生成代码最轻；@Provides 用于构造第三方类型或需要额外逻辑的对象。Qualifier 解决同类型多实例：@Named 是最简单的形式，自定义注解更类型安全。Multibinding 把多个绑定聚合成 Set 或 Map，适合插件式注册，例如多个 Analytics 实现或多个 ViewModel 工厂。AssistedInject 处理部分参数由调用方提供、部分由容器提供的场景，比如 Factory 需要运行时传入 id。选择绑定方式时优先构造函数注入，它不需要模块，也最容易测试；只有无法修改构造函数时才用 @Provides。模块的粒度也要控制，一个模块塞十几条绑定会让测试替换变得笨重。Multibinding 的 Map 版本用 @IntoMap 与 @MapKey，适合按 key 分发处理器；Set 版本适合注册一组策略。集合注入的消费者拿到的是不可变集合，顺序不保证，需要顺序时用 Map 或显式排序。AssistedInject 生成的是工厂接口，调用方必须注入工厂再创建对象，不能直接注入目标类型。把无状态工具类做成 @Inject 构造即可，不需要模块；只有接口绑定与第三方类型才值得写 @Provides。",
      },
      {
        type: "h",
        text: "作用域、测试与模块边界",
      },
      {
        type: "table",
        headers: ["组件", "生命周期", "典型绑定"],
        rows: [
          ["SingletonComponent", "进程", "数据库、网络客户端、配置"],
          ["ActivityComponent", "Activity", "页面级协调器、Intent 参数"],
          ["FragmentComponent", "Fragment", "Fragment 专属适配器"],
          ["ViewModelComponent", "ViewModel", "UseCase、页面仓库"],
          ["ServiceComponent", "Service", "后台任务依赖"],
        ],
      },
      {
        type: "p",
        text: "测试与模块化的边界需要提前设计。@TestInstallIn 可以替换某个模块的绑定，配合 HiltTestApplication 与 @HiltAndroidTest，测试不需要启动真实依赖；替换的粒度是模块而不是单个绑定，因此生产模块要按职责切分，避免一个模块里塞十几条绑定导致测试替换范围过大。动态特性模块有自己的组件，不能直接依赖 base 的 ActivityComponent 绑定，跨模块通信要通过接口下沉到 core 模块。Hilt 也会增加构建时间，KSP 比 kapt 快，但仍应避免在每个 feature 模块重复生成整套组件；把 @InstallIn 集中到少数模块能显著减少生成代码量。模块的边界要配合测试策略：单元测试直接 new 对象，不需要 Hilt；集成测试用 HiltTestApplication 替换数据库与网络；端到端测试才启动完整图。把三者混在一起，会让测试又慢又难定位。Multibinding 的集合在编译期确定，运行时不能动态增删，需要动态注册时应改用注册表模式。",
      },
      {
        type: "h",
        text: "启动成本与常见误用",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把 Activity 注入单例",
        text: "把 Activity 或 ActivityContext 存进 @Singleton 绑定，会让整个界面树随单例存活到进程结束。Hilt 只检查类型与作用域是否匹配，不会阻止把子组件对象泄漏到父组件；这类问题要靠代码审查与 LeakCanary 发现。",
      },
      {
        type: "p",
        text: "启动成本常被低估。Hilt 在 Application 创建时构建 SingletonComponent，所有 @Singleton 绑定的构造不会自动执行，但组件的初始化、模块实例化与生成的工厂注册会占用时间；如果某个 @Provides 方法在组件创建时就被调用，它会被算进冷启动。优化方式是延迟创建重对象，用 Provider 或 Lazy 包装，把真正需要的时间点推后。另一个常见问题是把 Context 注入错层：@ApplicationContext 与 @ActivityContext 必须显式标注，注入错类型会在编译期报错，但把 ActivityContext 存进单例则是运行时泄漏，编译器不会阻止。上线前用启动 trace 确认 Hilt 初始化在关键路径上占了多少。另一个隐性成本是 @AndroidEntryPoint 带来的继承链变化：每个入口类都会多一层父类，首次加载时类验证与初始化会略增，但通常不是瓶颈。真正需要关注的是 Application 级绑定里有没有打开数据库、初始化推送或读取大配置。如果启动阶段必须创建重对象，先确认它是否真的需要单例，很多对象做成按需创建反而更快。",
      },
      {
        type: "list",
        items: [
          "编译报错 MissingBinding：确认实现类有 @Inject 构造或模块提供了绑定",
          "旋转后崩溃：检查是否把 Activity 存进了 Singleton 作用域",
          "测试启动慢：用 @TestInstallIn 替换重模块，避免加载真实网络",
          "动态特性编译失败：把共享接口下沉到 core，不要依赖 base 的实现",
          "冷启动变慢：用 Provider 延迟创建重对象，并检查 Application 级绑定",
        ],
      },
    ],
    interview: [
      {
        q: "Hilt 与运行时 DI 框架的本质区别是什么？",
        a: "Hilt 在编译期生成组件、工厂与注入代码，运行时只做直接调用，没有反射扫描与图遍历，因此启动开销可预测、错误在编译期暴露。运行时框架靠反射构建依赖图，配置灵活但启动慢、失败晚、混淆后容易出问题。Hilt 的代价是编译时间增加，且组件层级固定，不适合需要运行时动态替换大量实现的场景。理解生成物之后，调试 Hilt 问题就变成阅读生成的 Java 代码，而不是猜容器行为。",
        level: "高频",
      },
      {
        q: "为什么不能在 Activity 的构造函数里做注入？",
        a: "Hilt 通过生成 Hilt_ 前缀的父类，在 super.onCreate 之前完成字段注入；构造函数执行时注入还没有发生，字段都是空的。此外系统重建 Activity 时调用的是无参构造，构造函数参数无法被框架提供。正确方式是字段注入或 @Inject 构造配合 ViewModel 注入。若必须在早期使用依赖，可以在 onCreate 中读取，但要确保注入已经完成。",
        level: "高频",
      },
      {
        q: "@Singleton 与 @ActivityScoped 混用会发生什么？",
        a: "如果把 Activity 作用域的对象注入到 Singleton 作用域，Hilt 会在编译期报作用域不匹配，因为父组件不能依赖子组件的绑定。反过来，把 Singleton 对象注入 Activity 是允许的，但该对象会活到进程结束。真正危险的是把 ActivityContext 存进 Singleton，编译器无法识别这种间接泄漏。设计时应先确定对象该活多久，再选择组件，而不是先选组件再解释生命周期。",
        level: "进阶",
      },
      {
        q: "@Binds 与 @Provides 应该如何选择？",
        a: "@Binds 用于接口到实现的直接映射，实现类通常已有 @Inject 构造，生成代码只是一个工厂转发，开销最小。@Provides 用于第三方类型、需要构造逻辑或需要在提供时读取配置的对象。能用构造函数注入时优先用 @Inject，其次 @Binds，最后才是 @Provides。模块过多会拖慢编译，应该按职责聚合，而不是每个类一个模块。",
        level: "进阶",
      },
      {
        q: "Hilt 在 Application 启动时具体做了什么？",
        a: "生成的 Hilt_App 在 onCreate 中创建 SingletonComponent，注册所有模块实例与工厂，然后完成 Application 的字段注入。这个过程会实例化模块对象，但通常不会实例化 @Singleton 绑定的返回值，除非模块在构造时主动调用。组件创建发生在 Application.onCreate 之前或之中，因此会进入冷启动关键路径。优化时用 Startup trace 看 component 创建耗时，把重对象改为 Provider 延迟获取。",
        level: "系统",
      },
      {
        q: "动态特性模块如何使用 Hilt？",
        a: "动态特性不是 base 的一部分，不能直接访问 base 的组件实例，需要通过接口把依赖暴露到 core 模块，再在特性模块内用 @InstallIn 声明自己的组件。Hilt 支持在动态特性中生成独立的组件，但入口 Activity 必须等特性安装完成后再启动。跨模块的绑定方向要单向：特性依赖 core，core 不依赖特性。测试时要覆盖未安装、下载中、安装完成三种状态，避免在 base 里静态引用特性类。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Hilt 中 @Singleton 的含义是？",
        options: [
          "整个应用只有一个实例，且随进程存活",
          "每个 Activity 一个实例",
          "每次注入都创建新实例",
          "只允许在 Application 中注入",
        ],
        answer: 0,
        explanation: "@Singleton 绑定在 SingletonComponent 中，实例随进程存活，不等于线程安全或全局缓存。",
      },
      {
        q: "要把 Activity 作用域的对象注入 Singleton 作用域，Hilt 会？",
        options: [
          "自动提升为单例",
          "编译期报作用域不匹配",
          "运行时抛出空指针",
          "静默创建新实例",
        ],
        answer: 1,
        explanation: "父组件不能依赖子组件绑定，作用域方向错误会在编译期被拒绝。",
      },
      {
        q: "同一类型需要两个不同配置的 OkHttpClient，最合适的做法是？",
        options: [
          "用两个不同的类名",
          "用 Qualifier 区分绑定",
          "在运行时用反射替换",
          "把两个客户端合并成一个",
        ],
        answer: 1,
        explanation: "Qualifier 为同类型绑定提供身份，注入点按注解选择，比改类名更清晰。",
      },
    ],
  },
  {
    id: "navigation-deeplink",
    domainId: "android-app",
    module: "架构与工程",
    title: "Navigation Deep Link、返回栈与参数校验",
    subtitle: "链接能打开页面只是开始，返回键落在哪里才决定体验是否成立。",
    minutes: 40,
    difficulty: 3,
    tags: ["Navigation", "Deep Link", "返回栈", "参数校验"],
    keyPoints: [
      "deep link 是 URI 到 destination 的映射，参数在匹配后做类型转换",
      "隐式 deep link 需要合成返回栈，否则返回键会直接退出应用",
      "TaskStackBuilder 负责跨 Activity 的任务栈，NavController 只负责图内导航",
      "外部 URI 参数不可信，必须白名单校验后才能参与路径或授权判断",
      "类型安全路由覆盖应用内导航，但外部入口仍然是字符串 URI",
    ],
    sections: [
      {
        type: "p",
        text: "Deep link 是把外部 URI 映射到应用内页面的机制，Navigation 组件把它抽象成 NavDeepLink：一个 destination 可以声明多个 URI 模式，参数用路径变量表示，匹配成功后由 NavController 解析成 Bundle 并执行类型转换。它解决的不只是点链接能打开，还包括打开后返回键去哪里。一个没有合成返回栈的 deep link 会让用户从详情页直接退出应用，体验上像是从外部掉进来；合成返回栈则按导航图的父子关系补齐上层页面，让返回行为符合直觉。理解 URI 匹配、参数解析与返回栈合成这三件事，才能把 deep link 做成产品能力而不是事故来源。还有一个产品层面的细节：deep link 的 URI 一旦发布就成为对外契约，路径与参数名不能随意改；需要演进时保留旧模式并做重定向，而不是直接替换。把 URI 设计与版本策略放在一起评审，比上线后再兼容便宜得多。短链服务要保留原始参数，否则重定向后会丢失。URI 的 scheme 与 host 一旦确定就应保持稳定，路径可以扩展但不要改变已有语义。短链跳转会影响 host 校验，App Links 需要覆盖短链域名。",
      },
      {
        type: "h",
        text: "URI 如何匹配到 destination",
      },
      {
        type: "p",
        text: "URI 匹配遵循精确优先与模式匹配规则。scheme、host、path 逐段比较，path 中的花括号变量匹配一段，通配符可以匹配剩余部分；query 参数按名称提取，缺失时使用默认值或报错。NavDeepLink 会把字符串参数转换成目标参数声明的类型，Int、Long、Boolean、枚举与自定义 NavType 都支持，但转换失败会抛 IllegalArgumentException，因此外部输入必须视为不可信。Android 12 起还要求显式声明 android:exported，带 intent-filter 的 Activity 必须导出，否则安装即失败。多个 destination 匹配同一 URI 时，系统按注册顺序与具体程度选择，调试时可以用 adb 的 am start 命令验证实际落点。manifest 里的 intent-filter 还要声明 category DEFAULT 与 BROWSABLE，否则浏览器不会把链接交给应用；多个 data 标签是或的关系，组合条件要写在同一个 data 里。scheme 自定义时注意与其它应用冲突，http 与 https 则要走 App Links 验证。参数默认值只适合可选字段，必填字段缺失时应明确报错，而不是静默落到首页。",
      },
      {
        type: "code",
        title: "处理外部 URI，匹配失败时给出明确落点",
        language: "kotlin",
        code: "fun openFromExternal(activity: ComponentActivity, uri: Uri): Boolean {\n    val nav = activity.findNavController(R.id.nav_host)\n    val handled = nav.handleDeepLink(uri)\n    if (handled) return true\n    // 未匹配时不要停在空白页，给用户一个确定的落点\n    nav.navigate(R.id.fallback)\n    return false\n}\n\nfun routeFor(raw: String?): Int {\n    val id = raw?.toIntOrNull() ?: return R.id.fallback\n    // 只接受白名单范围内的 id，避免越权与越界\n    return if (id in 1..MAX_ITEM_ID) R.id.detail else R.id.fallback\n}",
      },
      {
        type: "p",
        text: "参数解析要注意空值与编码。path 参数里的斜杠、问号与中文必须编码，否则会被拆成语义不同的段；query 参数里的加号与空格在不同解析器下行为不同，跨端传递时应统一用 URLEncoder。可选参数要用 nullable 类型并给默认值，否则缺失时会直接崩溃。列表参数在 URI 里通常用重复 query 或逗号分隔，解析后要校验长度与元素范围。最危险的是把 URI 参数直接当文件路径、SQL 条件或跳转目标：攻击者可以构造路径穿越或外部 URL，造成越权读取与开放重定向。正确做法是白名单校验，只接受已知的 id 格式，其余一律拒绝并落到安全页。编码问题在跨端场景更明显：服务端生成的链接如果用了错误的编码，客户端解析出的参数会少一段或带多余字符，表现为偶发 404。联调时应把原始 URI 与解析后的 Bundle 一起打日志，并覆盖中文、空格、斜杠与 emoji 四类输入。返回栈合成后，父页面的参数可能缺失，页面要能处理只有 id 的最小状态。多 Activity 场景下，任务栈的 affinity 也会影响返回落点。",
      },
      {
        type: "h",
        text: "返回栈：合成还是重建",
      },
      {
        type: "table",
        headers: ["入口", "返回栈来源", "注意点"],
        rows: [
          ["应用内 navigate", "NavController 返回栈", "launchSingleTop 防止重复条目"],
          ["显式 PendingIntent", "NavDeepLinkBuilder 合成", "指定 graph 与参数，避免空栈"],
          ["浏览器隐式链接", "handleDeepLink 合成", "仅对图内父子关系有效"],
          ["通知进入多 Activity", "TaskStackBuilder", "按 parentActivity 链构造"],
          ["已有任务复用", "onNewIntent", "重新解析参数并刷新状态"],
        ],
      },
      {
        type: "p",
        text: "返回栈合成是 deep link 最容易被忽略的部分。显式 deep link 通过 NavDeepLinkBuilder 或 PendingIntent 构造，可以指定 graph 与参数，系统会按图补齐父页面；隐式 deep link 从浏览器或其它应用进入，NavController.handleDeepLink 会尝试用 synthetic back stack 补齐，但只对导航图内声明的父子关系有效。如果目标页面在另一个 Activity，返回栈需要 TaskStackBuilder 构造，它按 parentActivity 链生成任务栈，而不是依赖 NavController。singleTop 与 singleTask 会影响是否复用实例：复用时要处理 onNewIntent，并在新 Intent 到来时重新解析参数。判断返回行为是否正确，最直接的方法是 dumpsys activity activities 看任务栈结构。还有一个细节是 Intent 的 flag：FLAG_ACTIVITY_NEW_TASK 只影响任务归属，不保证清栈；FLAG_ACTIVITY_CLEAR_TOP 会销毁目标之上的页面，但没有 singleTop 时会重建目标实例。排查叠栈问题时，先打印 Intent 的 flags 与 launchMode，再看任务栈。如果 deep link 会触发敏感操作，必须要求登录与二次确认，不能仅凭 URI 参数放行。",
      },
      {
        type: "h",
        text: "安全边界与类型安全路由",
      },
      {
        type: "callout",
        tone: "warn",
        title: "URI 参数不是可信输入",
        text: "deep link 可以被任何应用构造，参数可能包含超长字符串、负数、路径穿越片段或外部 URL。跳转目标、文件路径、WebView 地址与权限判断都不能直接使用这些值；先做格式白名单，再做业务校验，最后才渲染。",
      },
      {
        type: "p",
        text: "类型安全路由是 Navigation 2.8 之后的改进：destination 与参数用 Kotlin 序列化类声明，编译期生成路由对象，navigate 时传对象而不是拼字符串，参数名与类型错误会变成编译错误。但外部 deep link 仍然只能以字符串 URI 到达，类型安全只覆盖应用内导航，不能替代外部输入的校验。迁移时可以把内部调用改成类型安全路由，deep link 的 URI 模式保持不变；两者共用同一个 destination 定义，避免出现两套参数名。测试要覆盖三类入口：应用内 navigate、显式 PendingIntent、浏览器隐式链接，并分别验证返回栈与参数。类型安全路由的序列化类要避免放复杂对象，参数最终仍会变成 URI 或 Bundle，超过一定大小会失败。路由对象应保持扁平，只放 id 与必要标志，其余状态在页面内根据 id 加载。类型安全路由的序列化类要与后端字段解耦，避免接口变更直接破坏导航。路由参数应该只放定位信息，展示数据由页面根据 id 拉取，这样 deep link 的稳定性不依赖接口字段。这是长期维护的关键，值得在评审中强调。否则线上链接会悄悄失效。",
      },
      {
        type: "list",
        items: [
          "从链接进入后返回直接退出：检查是否缺少合成返回栈",
          "重复打开同一页面：用 launchSingleTop 并处理 onNewIntent",
          "参数类型转换崩溃：对可选参数给默认值，外部输入先校验",
          "通知打开后任务栈错乱：用 TaskStackBuilder 构造 parent 链",
          "跨应用跳转被劫持：避免隐式 intent 携带敏感数据，使用显式组件",
        ],
      },
    ],
    interview: [
      {
        q: "隐式 deep link 的返回栈是如何合成的？",
        a: "NavController 解析 URI 匹配到 destination 后，会读取导航图中声明的 parent 关系，把这些父 destination 依次压入返回栈，再放目标页面。这样用户按返回会回到父页面而不是直接退出。合成只对图内父子关系有效，跨 Activity 或跨任务的入口需要 TaskStackBuilder。如果父页面需要参数，合成时可能拿不到，需要在目标页面内自行补齐或使用默认值。",
        level: "高频",
      },
      {
        q: "deep link 的参数可以直接用来做页面跳转或文件读取吗？",
        a: "不可以。deep link 可被任意应用触发，参数完全不可信，直接拼接可能造成路径穿越、开放重定向或越权访问。应该先做格式白名单，例如只接受数字 id 并限制范围，再做业务层校验，确认当前用户有权限访问该资源。文件路径必须用 content URI 与 FileProvider，不能把外部字符串当路径。WebView 加载前也要校验域名白名单。",
        level: "高频",
      },
      {
        q: "NavDeepLinkBuilder 与 TaskStackBuilder 分别解决什么问题？",
        a: "NavDeepLinkBuilder 面向导航图，用 graph 与参数构造 PendingIntent，返回栈由导航图合成；TaskStackBuilder 面向 Activity，按 parentActivity 链构造任务栈，适合没有使用 Navigation 或跨 Activity 的入口。两者都能让通知进入正确的返回路径，但作用层级不同。混用时容易出现两套返回栈，应该统一入口策略。判断标准是目标页面是否在同一个 NavHost 内。",
        level: "进阶",
      },
      {
        q: "类型安全路由能替代 deep link 的参数校验吗？",
        a: "不能。类型安全路由在编译期保证应用内调用的参数名与类型正确，但外部 URI 仍然以字符串进入，运行时才解析。攻击者可以构造合法类型但业务上越界的值，例如负数 id 或他人资源 id，编译期无法阻止。因此类型安全解决的是内部调用的一致性问题，安全校验仍然要在解析后做。两者可以共用同一个 destination 定义，减少参数名漂移。",
        level: "进阶",
      },
      {
        q: "从浏览器点击链接到页面显示，系统侧经历了哪些环节？",
        a: "浏览器发出 ACTION_VIEW Intent，PackageManager 根据 scheme、host 与 intent-filter 做匹配，AMS 启动目标 Activity 并把 URI 放进 Intent。应用进程启动后，Activity 在 onCreate 或 onNewIntent 中把 Intent 交给 NavController，NavController 解析 URI、匹配 destination、构造返回栈并执行导航。Android 12 之后 exported 与 intent-filter 的校验更严格，未导出的组件无法被外部启动。理解这条链路有助于区分是匹配失败、启动失败还是导航失败。",
        level: "系统",
      },
      {
        q: "App Links 的自动验证是怎么工作的？",
        a: "应用在 manifest 中声明 autoVerify 与 intent-filter，安装时系统会拉取域名的 assetlinks.json，校验包名与签名指纹。验证通过后，该域名的链接默认直接进入应用，不再弹选择框；验证失败则退化为普通 deep link。证书轮换、域名跳转与多包名都会影响验证结果。服务端文件必须可公开访问且 Content-Type 正确，否则验证会失败。线上排查可以用 adb 的 pm get-app-links 查看验证状态。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "隐式 deep link 进入详情页后按返回键直接退出应用，最可能缺少什么？",
        options: [
          "launchSingleTop",
          "合成返回栈",
          "exported 声明",
          "FLAG_ACTIVITY_NEW_TASK",
        ],
        answer: 1,
        explanation: "没有父页面入栈，返回栈只有详情页，按返回自然退出；需要合成或构造父链。",
      },
      {
        q: "关于 deep link 参数，正确的做法是？",
        options: [
          "直接拼接到文件路径",
          "信任 scheme 与 host 即可",
          "做格式白名单与业务权限校验",
          "只在 debug 构建校验",
        ],
        answer: 2,
        explanation: "外部 URI 可被任意构造，必须校验格式、范围与访问权限后才能使用。",
      },
      {
        q: "目标页面位于另一个 Activity 时，构造返回栈应优先使用？",
        options: [
          "NavDeepLinkBuilder",
          "TaskStackBuilder",
          "FragmentManager",
          "PendingIntent 的 FLAG_ONE_SHOT",
        ],
        answer: 1,
        explanation: "TaskStackBuilder 按 parentActivity 链构造任务栈，适合跨 Activity 的入口。",
      },
    ],
  },
  {
    id: "modularization-build",
    domainId: "android-app",
    module: "架构与工程",
    title: "模块化边界、Gradle 依赖图与构建性能",
    subtitle: "模块化的收益来自约束与并行，不是把包名换成目录。",
    minutes: 45,
    difficulty: 3,
    tags: ["模块化", "Gradle", "Convention Plugin", "R8"],
    keyPoints: [
      "模块化的核心收益是依赖方向约束与并行编译，不是目录拆分",
      "api 会把依赖泄漏给消费者，implementation 才能形成编译边界",
      "convention plugin 把构建逻辑收敛到 build-logic，避免逐模块复制",
      "动态特性受 Play 分发与 base 依赖约束，依赖方向必须单向",
      "R8、resource shrinking 与 baseline profile 属于发布构建的一部分",
    ],
    sections: [
      {
        type: "p",
        text: "模块化经常被当成目录整理，真正的收益来自依赖方向约束与并行编译。把代码拆成 feature 与 core 模块之后，编译器可以只重编受影响的部分，Gradle 也能并行执行互不依赖的任务；更重要的是，模块的 api 与 implementation 声明把谁能看见谁变成了编译期错误，架构约束不再依赖代码评审。一个健康的依赖图是单向的：feature 依赖 core，core 之间按能力分层，不允许 feature 互相依赖，也不允许 core 反向依赖 feature。判断模块化是否成功，不看模块数量，而看删除一个 feature 时是否需要改动其它 feature。模块划分应按变更频率与团队边界，而不是按技术分层；一个每天改三次的模块和一年不改的模块放在一起，编译收益会被抵消。判断标准可以量化为：删除一个 feature 模块，其它模块的改动行数应该接近零。模块边界确定后，公共 API 要尽量小而稳定，内部实现才能自由重构。一个模块只暴露接口，实现类留在内部，消费者就无法绕过边界。",
      },
      {
        type: "h",
        text: "依赖图就是架构",
      },
      {
        type: "p",
        text: "api 与 implementation 的区别不只是语义。api 依赖会出现在消费者的编译类路径上，消费者可以直接使用其类型；implementation 依赖只出现在当前模块的编译与运行时，消费者看不到。把本应 implementation 的依赖写成 api，会把 OkHttp、Retrofit 这类实现细节泄漏到整个工程，升级时牵连大量模块，也会让编译增量失效。反过来，把需要在公开签名中出现的类型写成 implementation，会导致消费者编译失败。判断标准是：这个类型是否出现在模块对外暴露的 API 中，包括 public 方法的参数、返回值与父类型。依赖声明应该按这个标准逐条审查，而不是图省事全部用 api。依赖版本冲突也常由 api 放大：同一个库被多个模块以不同版本传递，最终解析到较高版本，行为可能变化。用 dependencyInsight 查看某条依赖是从哪里来的，比在 build.gradle 里全局强制版本更可控。依赖声明要跟着公开签名走，不要因为编译方便把实现库提升为 api。依赖冲突要尽量在约束层解决，而不是在每个模块里逐个 exclude。",
      },
      {
        type: "code",
        title: "模块声明只暴露接口，实现留在内部",
        language: "kotlin",
        code: "// feature/checkout/build.gradle.kts\nplugins {\n    id(\"example.android.feature\")\n}\n\ndependencies {\n    implementation(project(\":core:designsystem\"))\n    implementation(project(\":core:network\"))\n    // 对外只暴露订单接口，OkHttp 不进入消费者类路径\n    api(project(\":core:orders-api\"))\n    implementation(libs.okhttp)\n    implementation(libs.hilt.android)\n    ksp(libs.hilt.compiler)\n}",
      },
      {
        type: "p",
        text: "convention plugin 把构建逻辑从每个模块的 build.gradle.kts 收敛到 build-logic。以前每个模块复制一遍 compileSdk、minSdk、编译选项与插件，升级时改几十个文件；现在模块只声明自己的差异，公共配置由插件注入。version catalog 解决版本号散落的问题，把依赖坐标与版本集中到 libs.versions.toml，配合类型安全的 project accessors 让依赖声明可读。这两件事的收益在模块数量超过十个之后非常明显，但也要注意不要过度抽象：插件里塞太多条件分支，会让构建脚本比复制更难懂。构建逻辑本身也需要测试，至少保证 clean build 与增量构建都能通过。version catalog 的别名要按用途命名，而不是按库名堆砌；别名一旦被大量引用，重命名成本很高。build-logic 本身是一个 included build，修改后会影响所有模块，因此它也需要代码评审与 CI 验证。convention plugin 要版本化并单独测试，否则一次改动可能同时影响几十个模块。",
      },
      {
        type: "h",
        text: "构建速度与正确性",
      },
      {
        type: "table",
        headers: ["症状", "常见原因", "处理"],
        rows: [
          ["改一行全量重编", "依赖写成 api 或模块循环", "收敛 implementation，打破环"],
          ["配置阶段很慢", "build.gradle 里做 IO 或网络", "启用 configuration cache"],
          ["注解处理拖慢编译", "kapt 与重复处理器", "迁移 KSP，只在需要的模块启用"],
          ["产物过大", "未启用 R8 与资源压缩", "release 开启 shrinker"],
          ["动态特性启动失败", "依赖了 base 的 implementation", "接口下沉到 core"],
        ],
      },
      {
        type: "p",
        text: "构建速度要从多个层面看。配置阶段用 configuration cache 避免每次重复解析，执行阶段用 build cache 复用任务输出，编译阶段用 KSP 替代 kapt 减少存根生成，运行时用 R8 与 resource shrinking 去掉未使用代码。并行编译受模块图影响，feature 之间如果互相依赖，就无法并行；把共享代码下沉到 core 能让 feature 真正独立。另一个常见误区是把注解处理器加到每个模块，处理器本身会拖慢编译，应该只在需要生成的模块启用。度量方式是用 Gradle 的 build scan 看关键路径，而不是凭感觉觉得慢。冷启动与增量构建是两条不同的优化路径：前者看 DEX 数量、类加载与初始化，后者看任务图与缓存命中。不要用一次 clean build 的时间判断日常开发体验，真正影响效率的是改一行代码后的增量时间。构建缓存命中率下降时，先检查任务输入是否包含时间戳或绝对路径。配置缓存与构建缓存要分开看，它们的失效原因不同。",
      },
      {
        type: "h",
        text: "动态特性与发布构建",
      },
      {
        type: "callout",
        tone: "warn",
        title: "动态特性不能依赖 base 的实现",
        text: "动态特性按需下载，运行时 base 可能已经启动，两者不能形成双向依赖。特性只能依赖 base 暴露的 api 或独立 core 模块；base 若静态引用特性类，未安装时会直接崩溃。入口要通过 SplitInstallManager 判断安装状态。",
      },
      {
        type: "p",
        text: "动态特性模块有额外的分发约束。它按需下载，不能依赖 base 模块的 implementation，只能依赖 base 暴露的 api 或独立 core 模块；反向依赖更不允许，否则 base 无法在特性未安装时运行。动态特性里的 Activity 需要在 manifest 中声明，入口通过 SplitInstallManager 触发下载，下载完成后再启动。R8 在 App Bundle 构建时按模块做 shrink，动态特性的代码不会被 base 的规则误删，但混淆规则要跟着模块走。发布前要在内部测试轨道验证按需下载、断网重试与安装后启动三条路径，这些在本地 debug 构建里通常不会被覆盖。如果动态特性包含资源，安装后要重新创建 Activity 才能拿到新资源；已经在运行的页面不会自动刷新。发布时还要确认 base 的 manifest 没有把特性组件声明进去，否则未安装时会解析失败。动态特性的下载失败要有重试与降级，不能假设用户网络始终可用。下载策略要区分 Wi-Fi 与流量，并提供暂停与续传，避免用户在地铁里被静默消耗。安装完成后要提示重启页面，否则用户看不到新功能。这一点常被忽略。",
      },
      {
        type: "list",
        items: [
          "模块间循环依赖：把共享接口下沉，或引入事件总线解耦",
          "增量编译失效：检查 api 泄漏与注解处理器范围",
          "构建脚本重复：抽 convention plugin 到 build-logic",
          "动态特性安装后崩溃：确认入口 Activity 已声明且依赖单向",
          "release 包体积异常：检查 R8 规则是否 keep 过多类",
        ],
      },
    ],
    interview: [
      {
        q: "模块化真正解决了什么问题？",
        a: "它把架构约束变成编译期约束：模块只能看到自己声明的依赖，越界会直接编译失败，减少代码评审漏网。它也让 Gradle 能并行编译互不依赖的模块，并只重编受影响的部分，从而缩短增量构建时间。此外，模块边界让团队可以按 feature 分工，减少合并冲突。代价是构建配置变复杂、跨模块重构成本变高，需要 convention plugin 与清晰的依赖规则兜底。",
        level: "高频",
      },
      {
        q: "api 与 implementation 的区别是什么？误用会有什么后果？",
        a: "api 依赖会进入消费者的编译类路径，消费者能直接使用其中的类型；implementation 只在当前模块内部可见。把实现细节写成 api 会让整个工程依赖同一个库，升级时牵连面大，也会破坏编译避免，让增量编译退化为全量。反过来，公开签名里出现的类型必须用 api，否则消费者编译失败。审查方法是看该类型是否出现在模块对外 API 的签名中。",
        level: "高频",
      },
      {
        q: "convention plugin 的价值与风险分别是什么？",
        a: "它把 compileSdk、插件、编译选项等公共配置集中到 build-logic，模块只声明差异，升级时改一处即可，也避免复制粘贴导致的漂移。风险是抽象过度：插件里堆满条件分支后，构建行为变得难以追踪，新成员理解成本反而更高。实践上应保持插件小而专，一个插件对应一种模块类型，并用构建测试保证 clean 与增量构建都可用。",
        level: "进阶",
      },
      {
        q: "如何定位构建变慢的具体环节？",
        a: "先用 build scan 看总耗时与关键路径，区分配置阶段、执行阶段与任务内部耗时；再开启 configuration cache 与 build cache 对比收益。任务层面看哪个任务被频繁执行、是否命中缓存，常见原因是输入不稳定或依赖写成 api 导致重编。编译层面检查注解处理器与 KSP 的范围，避免每个模块都跑一遍。最后用 profiler 看 Gradle daemon 的 GC 与内存，排除机器资源问题。",
        level: "进阶",
      },
      {
        q: "R8 在模块化工程中如何处理跨模块的 keep 规则？",
        a: "R8 在最终打包时对整个应用做全局分析，模块内的 consumer-rules.pro 会合并进最终规则，因此库模块应把自己的 keep 规则放在 consumer-rules 中，而不是只放在 proguard-rules。跨模块反射调用的类必须显式 keep，否则会被裁剪或重命名。App Bundle 场景下，动态特性的规则随模块合并，base 不应假设特性类一定存在。发布前要用 mapping 文件回读崩溃栈，确认关键类没有被误删。",
        level: "系统",
      },
      {
        q: "动态特性的分发与安装过程在系统侧是怎样的？",
        a: "Play Core 通过 SplitInstallManager 请求模块，Play 商店下发 split APK，PackageManager 安装后把新 split 合并进应用的资源与代码路径。应用进程如果已经启动，需要重新创建 Activity 或重启进程才能看到新代码。安装状态由 SplitInstallSessionState 回调，失败要区分网络、存储与签名问题。系统侧 split 的加载依赖 ApplicationInfo 的 split 列表，因此不要在 base 里静态引用特性类。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "把 OkHttp 声明为 api 依赖，最直接的后果是？",
        options: [
          "编译速度变快",
          "消费者模块能直接看到 OkHttp 类型，依赖被泄漏",
          "R8 会自动移除它",
          "只影响运行时，不影响编译",
        ],
        answer: 1,
        explanation: "api 会把依赖放进消费者的编译类路径，实现细节扩散并破坏增量编译。",
      },
      {
        q: "动态特性模块依赖 base 的 implementation 依赖，会发生什么？",
        options: [
          "正常编译，运行时也正常",
          "编译失败或运行时找不到类",
          "自动被提升为 api",
          "只会增加包体积",
        ],
        answer: 1,
        explanation: "implementation 不暴露给消费者，特性模块无法编译或运行；应通过 core 或 api 暴露。",
      },
      {
        q: "configuration cache 主要优化哪个阶段？",
        options: [
          "DEX 编译",
          "Gradle 配置阶段",
          "资源压缩",
          "运行时启动",
        ],
        answer: 1,
        explanation: "configuration cache 复用配置阶段的结果，避免每次构建重新解析项目模型。",
      },
    ],
  },
  {
    id: "android-notifications",
    domainId: "android-app",
    module: "平台能力",
    title: "通知渠道、运行时权限与前台服务通知",
    subtitle: "渠道决定打扰方式，权限决定能否展示，前台服务决定进程能否继续跑。",
    minutes: 38,
    difficulty: 2,
    tags: ["NotificationChannel", "POST_NOTIFICATIONS", "PendingIntent", "前台服务"],
    keyPoints: [
      "渠道创建后重要性不可上调，行为由用户在系统设置中长期掌控",
      "Android 13 起 POST_NOTIFICATIONS 是运行时权限，拒绝后普通通知不展示",
      "PendingIntent 必须显式声明可变性，隐式 Intent 会带来劫持风险",
      "前台服务通知必须匹配 FGS 类型，Android 14 起需声明用途与时限",
      "分组、直答与气泡依赖 channel 配置与对应 template 的正确组合",
    ],
    sections: [
      {
        type: "p",
        text: "通知不是一条文本，而是系统 UI 的一次代理展示。应用把标题、内容、图标、动作与跳转意图交给 system_server，由 SystemUI 决定怎么排版、何时打扰用户、是否折叠进分组。Android 8.0 引入渠道之后，重要性、声音、震动、亮灯这些行为从单条通知上移到了渠道，由用户长期掌控；应用只能在创建渠道时给出建议值，之后不能把重要性调高。Android 13 又把通知权限变成运行时权限，用户可以整体拒绝。理解渠道与权限这两道门，才能解释为什么同一条代码在有的设备上弹横幅、有的只静默进抽屉，以及为什么我已经发了通知在用户拒绝权限后完全不成立。把通知当成需要用户授权的产品能力，而不是一条 API 调用，设计时就会先想清楚打扰等级。通知的展示还受应用是否在前台、用户是否正在使用该应用影响，前台时系统通常不会弹横幅，而是直接更新界面，这一点在做提醒功能时要提前验证。通知的视觉样式由模板决定，MessagingStyle、BigTextStyle 与 InboxStyle 不能混用，选错会丢内容。样式选择要与内容结构匹配，而不是为了好看。",
      },
      {
        type: "h",
        text: "渠道与权限：用户掌控的两道门",
      },
      {
        type: "p",
        text: "渠道在第一次创建时定型。createNotificationChannel 传入 importance、声音、震动与亮灯配置，系统据此建立用户的控制项；渠道已存在时再次调用只能更新名称与描述，重要性等行为不会被覆盖。这意味着把渠道重要性从 LOW 改成 HIGH 需要新建渠道 id，而不是改常量。渠道数量也要克制，每个业务场景一个渠道会让设置页变成列表地狱，通常按打扰等级划分，例如交易、社交、系统。Android 13 的 POST_NOTIFICATIONS 是运行时权限，拒绝后普通通知不会展示，但前台服务通知仍会出现在任务管理器；应用要在发通知前检查权限，并在拒绝后提供解释与设置入口。渠道被用户手动改成静音后，应用侧无法感知，也无法绕过，只能接受。渠道分组用 setGroup 可以把多个渠道折叠到同一个设置分组，减少设置页噪音；渠道 id 一旦发布就不要复用，删除后重建会丢失用户设置。渠道的声音与震动一旦被用户修改，应用侧读到的是用户设置，不能假设仍是创建时的值。",
      },
      {
        type: "code",
        title: "创建渠道并发送带 immutable PendingIntent 的通知",
        language: "kotlin",
        code: "private fun createChannel(context: Context) {\n    val channel = NotificationChannel(\n        CHANNEL_ID,\n        \"订单更新\",\n        NotificationManager.IMPORTANCE_DEFAULT,\n    ).apply {\n        description = \"订单状态变化提醒\"\n        setShowBadge(true)\n    }\n    context.getSystemService(NotificationManager::class.java)\n        .createNotificationChannel(channel)\n}\n\nfun notifyOrder(context: Context, orderId: String) {\n    if (!hasNotificationPermission(context)) return\n    val intent = Intent(context, OrderActivity::class.java)\n        .putExtra(EXTRA_ORDER_ID, orderId)\n    val pending = PendingIntent.getActivity(\n        context, orderId.hashCode(), intent,\n        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,\n    )\n    val notification = NotificationCompat.Builder(context, CHANNEL_ID)\n        .setSmallIcon(R.drawable.ic_order)\n        .setContentTitle(\"订单已发货\")\n        .setContentText(\"点击查看物流详情\")\n        .setContentIntent(pending)\n        .setAutoCancel(true)\n        .build()\n    NotificationManagerCompat.from(context).notify(orderId.hashCode(), notification)\n}",
      },
      {
        type: "p",
        text: "PendingIntent 是通知点击的入口，也是安全边界。Android 12 起必须显式指定 FLAG_IMMUTABLE 或 FLAG_MUTABLE，前者表示接收方不能修改内部 Intent，后者只在需要系统填充 extras 时使用，例如直答。隐式 Intent 放进 PendingIntent 会让任何应用都能声明匹配的组件，造成劫持，因此应使用显式组件并只传必要参数。每个 PendingIntent 还要有稳定的 requestCode，否则相同 Intent 会复用旧实例，出现点击后打开上一单的缺陷。通知里的 action 同样要显式化，删除、回复、标记已读都应各自有独立的 requestCode 与 immutable 标志。还有一个容易被忽略的限制：PendingIntent 的创建者身份决定权限，通知被转发到其它设备或用户时，接收方以创建者的身份执行，因此不要在里面放敏感操作。requestCode 相同且 Intent 相同时，系统会复用已存在的 PendingIntent，FLAG_UPDATE_CURRENT 只更新 extras，不会改变身份；需要多个独立入口就必须用不同 requestCode 或不同 action。通知的 action 数量有限，超过三个会被折叠，重要操作应放在内容点击与第一个 action 上。PendingIntent 的 extras 要小，避免 Binder 传输超限。",
      },
      {
        type: "h",
        text: "前台服务与通知形态",
      },
      {
        type: "table",
        headers: ["场景", "渠道重要性", "推荐形态"],
        rows: [
          ["即时消息", "HIGH", "MessagingStyle 加直答"],
          ["订单状态", "DEFAULT", "标准通知加跳转"],
          ["后台同步", "LOW", "静默进度通知"],
          ["前台服务", "LOW 或 MIN", "常驻通知加停止动作"],
          ["营销提醒", "DEFAULT", "分组加 summary 折叠"],
        ],
      },
      {
        type: "p",
        text: "前台服务通知不是普通通知的加强版，而是服务存活的可见凭证。startForeground 必须在服务启动后短时间内调用，否则系统会抛 ANR 或直接杀进程；Android 14 起还要在 manifest 声明 foregroundServiceType 并在运行时说明用途，类型与 API 不匹配会抛异常。媒体播放用 mediaPlayback，定位用 location，上传下载用 dataSync，各自有时限与后台启动限制。通知本身要提供停止入口，用户点击停止后服务应真正停止，而不是只把通知撤掉。Android 15 对 dataSync 与 mediaProcessing 又加了累计时限，长任务要改用 WorkManager 或用户主动触发的前台服务。把前台服务当万能后台方案，最终会在新版本上逐个撞墙。startForeground 的第二个参数是通知 id，同一个 id 重复调用会更新通知而不是新建；服务结束时用 stopForeground 与 stopSelf 成对清理。前台服务的通知不能被用户单独关闭，只能停止服务；滥用会让用户直接卸载。",
      },
      {
        type: "h",
        text: "分组、直答与失败模式",
      },
      {
        type: "callout",
        tone: "warn",
        title: "权限被拒后不要假装通知成功",
        text: "POST_NOTIFICATIONS 被拒时 notify 不会抛异常，只是不展示。业务侧若把通知当送达凭证，会出现状态永远不更新。发送前检查权限，被拒时走应用内提醒，并提供跳转设置的入口。",
      },
      {
        type: "p",
        text: "分组解决通知堆积。同一个 group key 下的通知会被折叠，summary 通知负责展示汇总，子通知单独更新；summary 必须设置 setGroupSummary 与 setGroup，否则不会折叠。直答用 RemoteInput 加 action，接收方在广播或服务里读取输入，回复后要用 MessagingStyle 追加一条消息，否则用户看不到自己发的内容。气泡是另一种形态，需要 channel 允许气泡、应用处于前台或用户已授权。失败模式集中在权限与频率：Android 会限制每秒通知数量，过度发送会被静默丢弃；勿扰模式下是否打扰取决于渠道与用户设置，应用无法强制突破。测试时要覆盖权限拒绝、渠道被改成静音、分组折叠与直答四条路径。通知的点击与 action 都要考虑应用未启动、进程被杀、任务栈已存在三种状态，PendingIntent 的 flag 与 launchMode 要配合验证。发送通知前先判断应用是否在前台，前台时用应用内提示往往比系统通知更合适。",
      },
      {
        type: "list",
        items: [
          "通知不显示：先查 POST_NOTIFICATIONS 与渠道是否被用户关闭",
          "点击打开旧页面：检查 PendingIntent 的 requestCode 与 FLAG_UPDATE_CURRENT",
          "通知不折叠：确认 summary 设置了 setGroupSummary 与相同 group key",
          "前台服务被系统终止：检查 startForeground 时机与 FGS 类型是否匹配",
          "直答内容丢失：确认 RemoteInput 的 key 与接收端读取一致",
        ],
      },
    ],
    interview: [
      {
        q: "为什么渠道创建后不能把重要性调高？",
        a: "渠道的重要性是用户可见的打扰契约，用户可能已经根据它决定是否允许该应用发声。如果应用能随意调高，用户设置就失去意义，因此系统只允许应用在首次创建时建议重要性，之后由用户掌控。应用可以新建一个渠道 id 来获得新的默认值，但用户仍会在设置里看到两个渠道，滥用会被视为骚扰。正确做法是上线前一次规划好渠道，而不是靠新增渠道绕过用户选择。",
        level: "高频",
      },
      {
        q: "Android 13 上用户拒绝了通知权限，应用还能做什么？",
        a: "普通通知无法展示，notify 不会报错但静默失败，因此应用要在发送前用 areNotificationsEnabled 或权限检查确认状态。前台服务通知仍会出现在任务管理器与系统状态中，但不会进入通知抽屉。应用应提供应用内提醒、角标或页面内提示作为降级，并在用户主动触发相关功能时解释权限用途、提供跳转设置的入口。不要反复弹权限请求，系统在多次拒绝后不会再显示弹窗。",
        level: "高频",
      },
      {
        q: "PendingIntent 的 FLAG_IMMUTABLE 与 FLAG_MUTABLE 如何选择？",
        a: "默认应使用 FLAG_IMMUTABLE，表示接收方不能修改内部 Intent 的 extras 与 action，能有效防止劫持与参数注入。只有需要系统或接收方回填数据的场景才用 FLAG_MUTABLE，例如 RemoteInput 直答、部分系统快捷方式。使用 mutable 时要限制接收方，并避免把敏感操作暴露成可被任意应用触发的入口。两者必须显式声明，否则 Android 12 以上直接抛异常。",
        level: "进阶",
      },
      {
        q: "前台服务通知为什么必须及时调用 startForeground？",
        a: "系统给服务一个很短的窗口完成前台化，超时未调用会认为应用在滥用后台，触发 ANR 或直接杀进程。startForeground 把服务与一条通知绑定，用户因此知道应用在运行。Android 14 还要求 FGS 类型与用途声明，类型不匹配会抛异常，后台启动也受限制。实践上应在 onCreate 或 onStartCommand 的最前面调用，先让服务合法，再做耗时初始化。",
        level: "进阶",
      },
      {
        q: "通知分组在 SystemUI 侧是如何排序与折叠的？",
        a: "SystemUI 按 group key 聚合通知，组内排序通常按时间与优先级，summary 通知承担组的头部展示。没有 summary 时系统可能自动生成一个，但样式不可控；有 summary 时子通知折叠在其下。排序还受 channel 重要性、是否正在响铃、用户是否置顶影响。应用无法直接指定跨应用排序，只能通过 group、importance 与 setSortKey 在自身范围内影响。理解这一点就不会试图用通知去抢系统级排序。",
        level: "系统",
      },
      {
        q: "系统如何限制通知频率与打扰？",
        a: "NotificationManagerService 对每个应用有速率限制，短时间大量通知会被丢弃或合并，具体阈值随版本变化。渠道重要性、勿扰模式、应用是否在前台、用户是否最近交互都会影响是否响铃与是否弹横幅。系统还会对长时间未使用的渠道做降级提示。应用侧能做的是合理分组、合并更新、使用 setOnlyAlertOnce，而不是尝试绕过限制。线上观察通知到达率时，要把系统丢弃与应用未发送区分开。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "通知渠道已经创建后，应用再次用更高 importance 调用 createNotificationChannel，结果是？",
        options: [
          "重要性被提升",
          "重要性保持不变，只有名称与描述可能更新",
          "渠道被删除重建",
          "抛出异常",
        ],
        answer: 1,
        explanation: "渠道行为由用户掌控，应用无法在创建后调高重要性；需要新行为只能新建渠道 id。",
      },
      {
        q: "Android 12 起 PendingIntent 未显式声明可变性会？",
        options: [
          "默认 immutable",
          "默认 mutable",
          "抛异常",
          "只在 targetSdk 31 以下抛异常",
        ],
        answer: 2,
        explanation: "必须显式指定 FLAG_IMMUTABLE 或 FLAG_MUTABLE，否则创建时直接失败。",
      },
      {
        q: "通知权限被拒绝后调用 notify，表现是？",
        options: [
          "抛出 SecurityException",
          "通知正常展示但没有声音",
          "不展示且通常不报错",
          "自动跳转权限设置",
        ],
        answer: 2,
        explanation: "系统静默丢弃，应用需要主动检查权限并做降级，不能把发送成功当作用户已看到。",
      },
    ],
  },
  {
    id: "android-location-sensors",
    domainId: "android-app",
    module: "平台能力",
    title: "定位精度、后台限制与传感器采样",
    subtitle: "位置是订阅而不是查询，精度、频率与电量永远在互相拉扯。",
    minutes: 40,
    difficulty: 3,
    tags: ["FusedLocationProvider", "后台定位", "SensorManager", "坐标系"],
    keyPoints: [
      "定位精度由权限、provider 与请求参数共同决定，任何一层降级都会反映到结果",
      "后台定位是独立权限，Android 10 起需要单独申请并说明用途",
      "更新频率与最小位移要按场景设置，否则会变成电量灾难",
      "传感器采样率只是请求上限，系统会按功耗与 Doze 降频",
      "传感器坐标系跟随设备而非屏幕，旋转与方向计算必须自己换算",
    ],
    sections: [
      {
        type: "p",
        text: "定位能力由三层共同决定：权限决定应用能不能拿，provider 决定系统用什么方式拿，请求参数决定拿得多准、多频繁。只申请了粗略定位，即使请求高精度也只能得到模糊结果；申请了精确定位但用低功耗优先级，系统仍会按基站与 Wi-Fi 估算。Android 的 FusedLocationProviderClient 把 GPS、Wi-Fi、基站与传感器融合成一个位置流，应用不需要自己选 provider，但仍要理解 priority 与 interval 的代价。把定位当成一次订阅，而不是一次查询，才能在精度、时延与电量之间做出有意识的取舍。会话结束后及时注销，是定位功能最基本的礼貌。定位权限还可能被系统自动重置：长时间不用的应用会被降权，用户再次打开时需要重新确认，代码不能假设授权永久有效。定位权限的授权状态可能在应用运行期间被用户在设置里撤销，每次使用前都要重新检查。",
      },
      {
        type: "h",
        text: "权限阶梯与请求参数",
      },
      {
        type: "p",
        text: "权限是阶梯而不是开关。ACCESS_COARSE_LOCATION 给出大致位置，ACCESS_FINE_LOCATION 才允许精确坐标；Android 12 起用户可以在设置里只授予大致位置，应用必须处理这种降级。请求参数里，PRIORITY_HIGH_ACCURACY 会同时启用 GPS 与网络，耗电最高；BALANCED_POWER_ACCURACY 主要用 Wi-Fi 与基站，适合城市级别的附近推荐；LOW_POWER 与 PASSIVE 适合后台场景。setMinUpdateIntervalMillis 与 setMinUpdateDistanceMeters 是两道节流阀，前者限制频率，后者过滤微小位移，两者同时生效时以更严格者为准。定位结果还要看 accuracy 字段，半径过大时不应直接用于业务判断。把 accuracy 向上取整后再展示，比给出一个看似精确的坐标更诚实。请求位置时还要检查 LocationSettings，如果用户关闭了系统定位开关，requestLocationUpdates 不会报错但也不会返回结果，应引导用户打开设置。LocationSettingsRequest 可以在请求前检查系统开关与模式，避免拿到空结果才提示用户。高精度模式在室内可能长时间不返回，超时降级比一直等待更友好。",
      },
      {
        type: "code",
        title: "按场景选择优先级并设置节流参数",
        language: "kotlin",
        code: "@SuppressLint(\"MissingPermission\")\nfun startUpdates(context: Context, client: FusedLocationProviderClient) {\n    if (!hasLocationPermission(context)) return\n    val request = LocationRequest.Builder(\n        Priority.PRIORITY_BALANCED_POWER_ACCURACY,\n        30_000L,\n    )\n        .setMinUpdateDistanceMeters(50f)\n        .setWaitForAccurateLocation(false)\n        .build()\n    client.requestLocationUpdates(request, callback, Looper.getMainLooper())\n}\n\nfun stopUpdates(client: FusedLocationProviderClient) {\n    // 页面销毁或用户关闭开关时必须注销，否则回调会一直持有监听者\n    client.removeLocationUpdates(callback)\n}",
      },
      {
        type: "p",
        text: "首屏定位要区分 last known location 与实时请求。getLastKnownLocation 可能返回很久以前的位置，甚至为空，适合先渲染一个大概位置再请求精确值；直接等待实时定位会让页面空白数秒。请求要设置超时与降级，室内环境 GPS 可能一直不返回，应该在超时后回退到网络定位或让用户手动选择。位置更新注册后必须注销，Activity 销毁后仍持有 callback 会导致泄漏与无效耗电。Android 12 起系统还提供 approximate location 的模糊化，应用拿到的坐标可能在数百米范围内随机偏移，不能用来做门禁级判断。如果业务强依赖精确位置，要在申请前解释清楚，而不是在失败后反复弹窗。地理位置来自卫星与网络，室内、地下车库与高铁场景的误差可能达到数十米，业务上要按 accuracy 做距离阈值与降级文案，而不是把坐标当精确点。last known location 要带上时间戳，超过一定时长的位置只能作为兜底，不能当实时结果。",
      },
      {
        type: "h",
        text: "后台定位与地理围栏",
      },
      {
        type: "table",
        headers: ["场景", "所需权限", "推荐频率"],
        rows: [
          ["附近推荐", "COARSE 即可", "分钟级或手动触发"],
          ["导航", "FINE 加前台服务", "秒级，高精度"],
          ["运动轨迹", "FINE 加后台定位", "数秒到数十秒"],
          ["地理围栏", "后台定位", "事件触发，非轮询"],
          ["天气城市", "COARSE 或手动选择", "进入前台时更新"],
        ],
      },
      {
        type: "p",
        text: "后台定位是独立权限。Android 10 起需要 ACCESS_BACKGROUND_LOCATION，并且要单独申请，不能与前台权限一起批量弹；Google Play 还要求提交用途说明视频。后台更新频率受 Doze 与 App Standby 限制，长时间静止的设备可能几十分钟才收到一次位置更新。地理围栏适合低频场景，系统在进入或离开区域时唤醒应用，单个应用最多注册 100 个围栏，且低精度围栏的触发延迟可能达到数分钟。需要持续轨迹的场景应该用前台服务加 location 类型，并在通知里明确告知用户；用后台权限偷偷采集既违反政策，也会被系统限制。围栏的半径不要设得过小，否则在城市峡谷里永远不会触发。后台定位还需要在系统设置里允许应用始终使用位置，部分厂商会额外限制自启动；被限制时围栏与更新都不会触发，应提供检测与引导。围栏的触发广播要在 manifest 注册，应用被杀后仍能收到，但仍受省电策略影响。",
      },
      {
        type: "h",
        text: "传感器采样与坐标",
      },
      {
        type: "callout",
        tone: "warn",
        title: "传感器监听必须跟随生命周期",
        text: "registerListener 持有回调与 Sensor 引用，页面销毁后不注销会持续耗电并泄漏 Activity。应在 onResume 注册、onPause 注销，或使用 LifecycleObserver 绑定；屏幕关闭时系统可能暂停非唤醒传感器，不要假设回调一定连续。",
      },
      {
        type: "p",
        text: "传感器与定位是两套模型。SensorManager 注册监听时传入 samplingPeriodUs，它只是请求上限，系统会按功耗与其它应用的需求降频；SENSOR_DELAY_GAME 在低端机上可能远达不到标称频率。需要高采样率时用 maxReportLatencyUs 做批处理，让硬件缓冲后一次性上报，减少唤醒次数。坐标系是设备坐标，不随屏幕旋转：x 轴沿屏幕短边向右，y 轴向上，z 轴指向用户；计算倾斜或方向时要先用 getRotationMatrix 与 remapCoordinateSystem 把设备坐标转到世界坐标，再按 display rotation 调整。只拿加速度计做水平仪在快速移动时会被线性加速度污染，融合陀螺仪的旋转向量更稳。传感器数据还有时间戳与精度字段，做融合时要按事件时间对齐，不能用到达时间；低精度传感器的读数应丢弃或降权。注册多个传感器时共用同一个 Sampler 可以减少唤醒。传感器批处理会延迟数据到达，实时性要求高的场景要关闭批处理或减小延迟。坐标系转换要用当前屏幕方向，而不是固定竖屏。如果应用支持多窗口，窗口方向与屏幕方向可能不一致，要以窗口为准。这一点在平板上尤其容易出错，需要实机验证，不能只靠模拟器。真机才能看到厂商的差异。",
      },
      {
        type: "list",
        items: [
          "定位一直不返回：设置超时并回退到 last known 或手动选择",
          "后台收不到位置：确认后台权限、电量优化白名单与 FGS 类型",
          "围栏不触发：检查半径、数量上限与是否被省电策略限制",
          "传感器频率偏低：确认采样率只是请求值，并考虑批处理",
          "方向计算错误：先转世界坐标再按屏幕旋转 remap",
        ],
      },
    ],
    interview: [
      {
        q: "粗略定位与精确定位在系统侧有什么区别？",
        a: "精确定位允许应用拿到 GPS 级别的坐标，粗略定位只返回经过模糊化的位置，通常基于网络与基站，并带有较大的 accuracy 半径。Android 12 起用户可以在一次授权里选择大致位置，应用调用 requestLocationUpdates 时系统会按授权级别裁剪结果。应用不能通过技术手段把模糊结果还原成精确坐标。需要精确位置的功能应在使用时解释原因，而不是在启动时批量申请。",
        level: "高频",
      },
      {
        q: "为什么后台定位要单独申请？",
        a: "后台定位能在用户不知情时持续获取位置，隐私影响远大于前台使用，因此 Android 10 把它拆成独立权限，并要求用户单独确认。应用还要在商店声明用途，Google Play 会审核。系统同时用 Doze、App Standby 与后台启动限制约束更新频率。需要持续定位的合法场景应使用前台服务并展示通知，让用户明确知道定位正在进行。",
        level: "高频",
      },
      {
        q: "如何把定位的耗电控制在可接受范围？",
        a: "先按场景选最低够用的 priority，附近推荐用 BALANCED，导航才用 HIGH_ACCURACY。再设置合理的 interval 与最小位移，避免静止时仍高频回调。页面不可见时注销更新，或降级为围栏与被动定位。批量上报与超时降级也能减少唤醒。最后用系统电量统计验证，而不是只看代码里的参数，因为不同厂商的省电策略会改变实际频率。",
        level: "进阶",
      },
      {
        q: "地理围栏为什么不适合做实时进入提醒？",
        a: "围栏由系统在后台评估，受 Doze、缓存与硬件能力影响，触发延迟可能是数十秒到数分钟。单个应用的围栏数量有上限，半径过小会因定位误差无法触发，过大则误报。它适合到店提醒、通勤打卡这类容忍延迟的场景。需要实时性的场景应使用前台服务持续定位，并接受更高的耗电。设计时要把延迟写进产品预期，而不是承诺秒级响应。",
        level: "进阶",
      },
      {
        q: "传感器坐标系与屏幕坐标系如何转换？",
        a: "传感器使用设备自然方向坐标，x 向右、y 向上、z 指向用户，与当前屏幕方向无关。竖屏时两者基本一致，横屏或反向竖屏时需要按 Display.getRotation 做 remapCoordinateSystem，把设备坐标旋转到屏幕坐标。计算世界坐标还要结合 getRotationMatrix 与地磁或重力数据。直接拿加速度计分量当屏幕方向，在横屏下会把左右搞反。",
        level: "系统",
      },
      {
        q: "Doze 与 App Standby 如何影响定位与传感器？",
        a: "Doze 在设备静止、熄屏、未充电时进入，推迟网络与 JobScheduler，定位更新也会被批处理到维护窗口；App Standby 按应用使用频率限制后台网络与任务。两者都会让高频定位变得不连续，前台服务可以部分豁免，但不是无限期。传感器在熄屏后可能暂停非唤醒类型，唤醒传感器会显著增加耗电。设计后台功能时要假设更新会延迟，并用时间戳判断数据新鲜度。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "只授予 ACCESS_COARSE_LOCATION 时，请求高精度定位会？",
        options: [
          "自动升级为精确位置",
          "仍只返回模糊位置",
          "抛出 SecurityException",
          "返回上一次的精确位置",
        ],
        answer: 1,
        explanation: "权限级别是上限，请求参数不能突破授权范围，结果仍会被模糊化。",
      },
      {
        q: "setMinUpdateDistanceMeters 的作用是？",
        options: [
          "限制两次定位之间的最小距离",
          "设置定位超时",
          "提高 GPS 精度",
          "限制围栏数量",
        ],
        answer: 0,
        explanation: "位移小于阈值时不回调，用于过滤静止时的微小抖动，降低功耗。",
      },
      {
        q: "屏幕旋转后，加速度计的读数坐标系会？",
        options: [
          "随屏幕一起旋转",
          "保持设备坐标不变",
          "变成世界坐标",
          "重置为原点",
        ],
        answer: 1,
        explanation: "传感器坐标跟随设备物理方向，与屏幕旋转无关，需要应用自己 remap。",
      },
    ],
  },
  {
    id: "android-audio-focus",
    domainId: "android-app",
    module: "平台能力",
    title: "音频焦点、路由变化与后台播放",
    subtitle: "焦点是协作协议：你请求的是注意力，不是独占权。",
    minutes: 38,
    difficulty: 3,
    tags: ["AudioFocus", "AudioAttributes", "MediaSession", "前台服务"],
    keyPoints: [
      "音频焦点是协作协议，失去焦点后必须真正暂停或降低音量",
      "AudioAttributes 的 usage 决定路由与混音，比 stream type 更能表达意图",
      "AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK 应降低音量而不是暂停",
      "耳机拔出通过 ACTION_AUDIO_BECOMING_NOISY 处理，不依赖焦点回调",
      "后台播放需要前台服务与 mediaPlayback 类型，否则会被系统冻结",
    ],
    sections: [
      {
        type: "p",
        text: "音频焦点是一套协作协议，不是独占锁。应用在播放前向 AudioManager 请求焦点，系统据此协调多个应用：来电时电话优先，导航播报时音乐应短暂降低音量，其它媒体开始播放时当前应用应暂停。焦点请求本身就表达了用途与时长，AUDIOFOCUS_GAIN 表示长期占用，GAIN_TRANSIENT 表示短暂，GAIN_TRANSIENT_MAY_DUCK 表示允许对方压低音量继续播放。很多应用只请求不处理回调，结果是被打断后仍然出声，与其它应用叠在一起。正确实现要同时做三件事：请求前带上正确的 AudioAttributes，收到 loss 时真的改变播放状态，恢复时只在用户仍期望播放的情况下继续。焦点请求还要考虑音频模式：通话、语音助手与导航可能改变系统模式，应用在模式变化后应重新检查焦点与路由，而不是只在启动时请求一次。把焦点当成一次会话而不是一次调用，才能覆盖这些状态变化。焦点请求要与播放状态绑定，暂停时应释放，恢复播放时再请求，避免长期占用。多个播放器实例要共享同一个焦点管理，否则互相抢占。",
      },
      {
        type: "h",
        text: "请求焦点的正确姿势",
      },
      {
        type: "p",
        text: "Android 8.0 起用 AudioFocusRequest 替代旧 API。Builder 需要焦点类型、AudioAttributes、是否延迟获取与回调；setWillPauseWhenDucked 告诉系统你在 duck 时是暂停还是降音量。AudioAttributes 的 usage 比 stream type 更能表达意图：USAGE_MEDIA 用于音乐与播客，USAGE_NAVIGATION_GUIDANCE 用于导航播报，USAGE_VOICE_COMMUNICATION 用于通话，系统会据此决定路由、音量曲线与是否走蓝牙。用错 usage 会导致音量键控制错对象，或通话时被当成媒体混音。请求焦点的结果分两部分：调用立即返回 GRANTED、DELAYED 或 FAILED，后续的音量变化由 listener 通知；只有获得授权后才应真正开始播放。setAcceptsDelayedFocusGain 允许在暂时拿不到焦点时排队，等对方释放后自动获得；适合有声书这类可以等待的场景。请求时还要保存 AudioFocusRequest 对象，abandon 时传同一个对象，否则释放不生效。AudioAttributes 一旦设定，不要在播放中频繁修改，路由与混音决策会随之抖动。AudioAttributes 的 contentType 影响压缩与后处理，语音与音乐不能混用。",
      },
      {
        type: "code",
        title: "按焦点变化调整播放状态",
        language: "kotlin",
        code: "private val focusRequest by lazy {\n    AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)\n        .setAudioAttributes(\n            AudioAttributes.Builder()\n                .setUsage(AudioAttributes.USAGE_MEDIA)\n                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)\n                .build()\n        )\n        .setOnAudioFocusChangeListener { change ->\n            when (change) {\n                AudioManager.AUDIOFOCUS_LOSS -> player.pause()\n                AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> player.pause()\n                AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK ->\n                    player.setVolume(DUCK_VOLUME)\n                AudioManager.AUDIOFOCUS_GAIN -> {\n                    player.setVolume(1f)\n                    if (shouldResume) player.play()\n                }\n            }\n        }\n        .build()\n}",
      },
      {
        type: "p",
        text: "焦点丢失要分类型处理。AUDIOFOCUS_LOSS 是长期丢失，应该暂停并释放播放器，等用户重新点击播放再请求；LOSS_TRANSIENT 是短暂丢失，例如来电，应该暂停并在 GAIN 时恢复；LOSS_TRANSIENT_CAN_DUCK 表示对方允许你继续小声播放，应该把音量降到两成左右并在 GAIN 时恢复。把 CAN_DUCK 也当成长暂丢失处理，会让导航播报时音乐完全停止，用户体验很差。恢复播放前要检查当前页面是否仍在前台、用户是否手动暂停过，否则会出现接完电话自动外放的尴尬。还要在服务销毁时 abandonAudioFocusRequest，避免长期占用。播放器实现上，ExoPlayer 的 setAudioAttributes 要带 handleAudioFocus 参数，由播放器代管焦点；自己管理焦点时要在 onCleared 或 onDestroy 里释放，避免服务重启后重复请求。duck 的音量不要设为 0，否则与暂停无异，用户会以为播放被打断。GAIN 恢复前要确认用户没有手动暂停。",
      },
      {
        type: "h",
        text: "路由、耳机与后台播放",
      },
      {
        type: "table",
        headers: ["焦点事件", "正确反应", "常见错误"],
        rows: [
          ["LOSS", "暂停并释放播放器", "继续后台播放"],
          ["LOSS_TRANSIENT", "暂停，GAIN 时恢复", "直接停止且不恢复"],
          ["LOSS_TRANSIENT_CAN_DUCK", "降低音量继续播放", "完全暂停"],
          ["GAIN", "恢复音量与播放", "无条件自动外放"],
          ["耳机拔出", "暂停播放", "继续从扬声器外放"],
        ],
      },
      {
        type: "p",
        text: "耳机拔出不会触发焦点回调，而是发 ACTION_AUDIO_BECOMING_NOISY 广播。应用必须注册这个广播并在收到时暂停，否则声音会从扬声器突然外放；Android 8 之后广播是隐式的，需要在代码里动态注册，且注册要跟随生命周期。蓝牙与 USB 的路由变化用 AudioManager.getDevices 与 AudioDeviceCallback 监听，切换设备时播放器可能需要重建音频轨道。后台播放需要前台服务并声明 mediaPlayback 类型，同时提供 MediaSession 让系统与耳机按键控制播放；没有前台服务的长播放会在进入缓存进程后被冻结甚至杀死。MediaSession 的回调要与播放器状态同步，否则耳机按键可能触发与界面不一致的操作；锁屏封面与进度来自 Metadata，更新滞后会让用户误以为卡住。通话结束后也要重新请求焦点，因为系统不会自动恢复。蓝牙设备切换时，AudioDeviceCallback 可能连续回调多次，状态更新要幂等。",
      },
      {
        type: "h",
        text: "延迟、通话与失败模式",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用静音其它应用来抢焦点",
        text: "焦点协议没有强制力，应用可以无视回调继续播放，但会被系统与用户视为干扰，也可能在厂商的省电策略里被直接杀掉。正确做法是响应回调，并在长时间丢失后释放播放器与音频轨道。",
      },
      {
        type: "p",
        text: "低延迟场景要单独处理。USAGE_GAME 与 PERFORMANCE_MODE_LOW_LATENCY 会让系统选择更小的缓冲区，但会增加欠载风险；普通媒体不需要开，否则在低端机上容易爆音。通话期间系统会把音频模式切到 MODE_IN_COMMUNICATION，媒体音量与路由都会变化，应用应在 AudioManager 的 mode 变化后重新检查设备。失败模式还有两个：一是请求焦点后忘记 abandon，导致其它应用一直拿不到；二是在 onPause 里暂停却没有在 onResume 恢复，用户回来发现播放器卡住。测试要覆盖来电、导航播报、耳机拔出、蓝牙切换与其它媒体抢占五种打断。音频焦点还可能被系统直接撤销，例如用户在其他设备上接听电话；此时不会再有 GAIN，应用应把状态置为暂停并等待用户操作。连续 duck 与恢复要防抖，避免音量在导航播报间反复跳变。测试时把音量变化录下来，比只看日志更容易发现 duck 未恢复。部分设备切到免提或蓝牙时会强制改变采样率，播放器要能重建音频轨道。通话结束后要重新查询音量与路由，不能沿用通话前的状态。这些状态变化都应该收敛到一个音频状态机里，而不是散落在各个回调。状态机也让测试更容易覆盖，尤其是中断恢复，值得优先重构，这需要实机验证。",
      },
      {
        type: "list",
        items: [
          "音乐与导航叠音：确认收到 CAN_DUCK 时降低音量而非无视",
          "来电后自动外放：恢复播放前检查音频路由与用户意图",
          "耳机拔出外放：动态注册 ACTION_AUDIO_BECOMING_NOISY 并暂停",
          "后台播放被杀：使用 mediaPlayback 前台服务与 MediaSession",
          "音量键控制错对象：检查 AudioAttributes 的 usage 是否正确",
        ],
      },
    ],
    interview: [
      {
        q: "音频焦点是独占的吗？应用可以无视吗？",
        a: "不是独占，系统不会强制阻止应用出声，但焦点协议是应用间的协作约定。无视回调会让多个应用同时播放，用户会手动关掉其中一个，长期看应用会被卸载或限制。正确做法是请求焦点、按 loss 类型暂停或 duck，并在失去焦点一段时间后释放播放器。系统侧也会结合音频模式与路由做混音决策，焦点只是其中一层信号。",
        level: "高频",
      },
      {
        q: "AudioAttributes 与 stream type 有什么区别？",
        a: "stream type 是旧模型的音量分类，AudioAttributes 描述内容用途、类型与来源，系统据此决定路由、音量曲线、是否允许 duck 与是否走蓝牙。USAGE_MEDIA 与 USAGE_VOICE_COMMUNICATION 在通话与回声消除上的处理完全不同。用错 usage 会让音量键控制错对象，或让系统把媒体误判为通话。新代码应统一用 AudioAttributes，stream type 只作为兼容层。",
        level: "高频",
      },
      {
        q: "收到 AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK 时应该怎么做？",
        a: "把播放音量降到较低水平继续播放，例如两成，并在收到 GAIN 时恢复原音量。是否暂停取决于内容类型：导航播报时音乐可以 duck，语音通话或有声书可能更适合暂停。可以在 AudioFocusRequest 里用 setWillPauseWhenDucked 声明行为。不要直接把 CAN_DUCK 当成 LOSS 处理，否则短暂提示音会让音乐完全中断。",
        level: "进阶",
      },
      {
        q: "为什么耳机拔出要单独监听广播？",
        a: "耳机拔出改变的是音频路由，不是焦点归属，系统不会因此发焦点回调。ACTION_AUDIO_BECOMING_NOISY 是专门的通知，应用收到后应暂停，避免声音突然从扬声器外放。Android 8 之后该广播不再支持静态注册，必须在代码中动态注册并跟随生命周期注销。蓝牙断开也可能触发路由变化，需要结合 AudioDeviceCallback 处理。",
        level: "进阶",
      },
      {
        q: "MediaSession 在系统侧承担什么角色？",
        a: "MediaSession 把播放状态、元数据与可执行动作暴露给系统，SystemUI 的媒体控件、锁屏、耳机按键与蓝牙设备都通过它控制播放。没有 MediaSession 的应用只能靠前台通知按钮，体验不一致。会话还参与音频焦点的协调与媒体路由的选择。实现时要同步更新 PlaybackState，否则系统控件会显示错误的播放状态。",
        level: "系统",
      },
      {
        q: "通话期间音频模式变化会如何影响媒体应用？",
        a: "来电时系统把音频模式切到 MODE_IN_COMMUNICATION，媒体流可能被静音或降低，路由切到听筒或蓝牙 SCO。通话结束后模式恢复，但应用不应假设音量与设备回到原样，需要重新查询当前路由与音量。部分设备在通话期间会强制 duck 其它音频。应用应监听 mode 变化与 AudioDeviceCallback，而不是缓存首次的 AudioManager 状态。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "收到 AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK 时，合适的处理是？",
        options: [
          "立即停止播放并释放播放器",
          "降低音量继续播放，GAIN 时恢复",
          "完全忽略，保持原音量",
          "切换到扬声器外放",
        ],
        answer: 1,
        explanation: "CAN_DUCK 表示对方允许你小声共存，降音量是协议期望的行为。",
      },
      {
        q: "耳机拔出时，应用通常通过什么信号暂停播放？",
        options: [
          "AUDIOFOCUS_LOSS",
          "ACTION_AUDIO_BECOMING_NOISY 广播",
          "onPause 回调",
          "MediaSession 的 onStop",
        ],
        answer: 1,
        explanation: "路由变化不会触发焦点回调，系统用 becoming noisy 广播提示应用暂停。",
      },
      {
        q: "后台长时间播放音乐，最关键的配置是？",
        options: [
          "把音量调到最大",
          "使用 mediaPlayback 类型的前台服务",
          "关闭音频焦点请求",
          "只使用 MediaPlayer 不使用 ExoPlayer",
        ],
        answer: 1,
        explanation: "前台服务让进程保持活跃并展示播放通知，否则后台播放会被冻结或杀死。",
      },
    ],
  },
  {
    id: "android-sharing-intents",
    domainId: "android-app",
    module: "平台能力",
    title: "分享 Intent、FileProvider 与 URI 授权",
    subtitle: "分享的难点不在拉起面板，而在把权限刚刚好地交出去。",
    minutes: 36,
    difficulty: 2,
    tags: ["ACTION_SEND", "FileProvider", "ClipData", "Chooser"],
    keyPoints: [
      "ACTION_SEND 的 EXTRA_STREAM 必须是 content URI，file URI 会直接崩溃",
      "授权通过 ClipData 与 FLAG_GRANT_READ_URI_PERMISSION 一起传递",
      "MIME 类型决定候选应用与排序，过宽或过窄都会伤害体验",
      "接收分享要校验来源、大小与 URI 可读性，不能假定文件存在",
      "直享目标与 chooser 排序由系统与用户习惯决定，应用无法硬编码",
    ],
    sections: [
      {
        type: "p",
        text: "分享是应用之间最松耦合的协作方式：发送方只描述内容与 MIME 类型，由系统选择能处理的接收方。ACTION_SEND 传一段文本或一个 URI，ACTION_SEND_MULTIPLE 传一组 URI，接收方通过 Intent 拿到内容。它看起来简单，实际有三个容易出错的点：URI 必须是 content 且带授权，MIME 类型决定候选列表，接收方拿到的权限有时效。把分享做成稳定能力，需要理解 FileProvider 的授权模型、ClipData 的传播方式，以及 chooser 的排序不由应用决定。任何一环处理不当，用户看到的就是分享失败、空白预览或找不到应用。分享还分为文本分享与二进制分享两条路径：文本走 EXTRA_TEXT，几乎无权限成本；二进制走 URI 与授权，失败面大得多。产品设计时应优先考虑文本加链接，减少文件传输带来的权限与兼容问题。把分享入口放在内容本身的上下文里，比放在设置页更容易被使用。文本分享不需要 URI 授权，能覆盖更多应用，产品上应优先考虑链接加文案。分享入口的文案要说明会分享什么内容。",
      },
      {
        type: "h",
        text: "发送：从文件到 URI",
      },
      {
        type: "p",
        text: "Android 7.0 起禁止把 file:// URI 暴露给其它应用，否则抛 FileUriExposedException。正确方式是 FileProvider：在 manifest 声明 provider 与 paths 配置，用 getUriForFile 生成 content:// URI，再通过 Intent 发送。FileProvider 的 paths 要尽量窄，只暴露需要分享的子目录，避免把整个 filesDir 或外部存储开放出去。URI 的读权限通过 FLAG_GRANT_READ_URI_PERMISSION 授予，Android 4.1 起还要把 URI 放进 ClipData，否则部分接收方拿不到授权。多个文件用 ACTION_SEND_MULTIPLE 与 URI 列表，并确认接收方支持该 MIME 类型，否则 chooser 里可能一个应用都没有。发送前用 PackageManager 查询候选，可以在没有接收方时给出明确提示。FileProvider 的 authority 建议用 applicationId 加后缀，避免与其它应用冲突；paths 里的 external-path 要谨慎，因为它可能覆盖整个外部存储。Android 10 之后分区存储生效，分享外部文件应通过 MediaStore 或 SAF 获取 URI，而不是拼路径。授权是临时的，接收方如果在后台延迟处理，可能在读取前就失去权限，因此大文件要尽快复制。FileProvider 的 grantUriPermissions 必须为 true，否则授权标志不会生效。paths 配置要覆盖 cache 与 files 两类目录。",
      },
      {
        type: "code",
        title: "用 FileProvider 生成可授权的 content URI",
        language: "kotlin",
        code: "fun shareImage(context: Context, file: File) {\n    val uri = FileProvider.getUriForFile(\n        context,\n        context.packageName + \".fileprovider\",\n        file,\n    )\n    val intent = Intent(Intent.ACTION_SEND).apply {\n        type = \"image/jpeg\"\n        putExtra(Intent.EXTRA_STREAM, uri)\n        // ClipData 让授权随 Intent 一起传递，兼容更多接收方\n        clipData = ClipData.newRawUri(\"image\", uri)\n        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)\n    }\n    context.startActivity(Intent.createChooser(intent, \"分享图片\"))\n}",
      },
      {
        type: "p",
        text: "MIME 类型决定候选应用，也决定分享体验。发送图片用 image/jpeg 或 image/*，发送纯文本用 text/plain，发送任意文件用 application/octet-stream 或通配类型；后者会列出大量应用，用户需要自己筛选，但能覆盖未知类型。Intent.EXTRA_TEXT 与 EXTRA_STREAM 可以同时存在，接收方按自己的需要读取。createChooser 会记录用户上次选择并优先展示，应用无法指定排序；如果需要直达某个应用，应该用显式 Intent，但那会绕过用户的分享习惯，通常不推荐。分享面板的标题与预览图也会影响点击率，应该提供有意义的 subject。如果同时分享图片与文字，某些接收方只读取其中一个 extra，导致内容缺失；这种情况下应拆成两条分享或使用专门的富内容协议。分享前还要确认文件确实存在且可读，临时文件被清理会让接收方看到损坏的内容。chooser 的标题不要写分享到，系统已经表达了这层含义，写内容主题更有信息量。分享多个文件时，接收方可能只处理第一个，UI 要提示用户结果不确定。",
      },
      {
        type: "h",
        text: "接收：权限与校验",
      },
      {
        type: "table",
        headers: ["内容类型", "推荐 MIME", "授权方式"],
        rows: [
          ["纯文本", "text/plain", "EXTRA_TEXT，无需 URI 授权"],
          ["单张图片", "image/jpeg", "content URI 加读权限"],
          ["多张图片", "image/*", "SEND_MULTIPLE 加 URI 列表"],
          ["任意文件", "application/octet-stream", "content URI 加 ClipData"],
          ["网页链接", "text/plain", "EXTRA_TEXT 带 URL"],
        ],
      },
      {
        type: "p",
        text: "接收分享同样要谨慎。onCreate 或 onNewIntent 里拿到的 Intent 可能来自任意应用，EXTRA_STREAM 的 URI 不一定可读，读取前要捕获 SecurityException。拿到 URI 后应立即用 ContentResolver 打开输入流并复制到私有目录，不要长期持有临时授权；需要持久访问时用 takePersistableUriPermission，但只对 OPEN_DOCUMENT 返回的 URI 有效。还要校验 MIME 与文件大小，避免解压炸弹或超大文件耗尽内存。分享进来的文本可能包含恶意链接，展示前要做协议白名单，不要直接 WebView 加载。接收方还要避免把 URI 直接传给第三方 SDK，SDK 可能没有权限读取；应先复制到自己的缓存再传递。多文件分享时要逐个校验，不能只检查第一个。对图片还要做方向校正与尺寸限制，避免接收方显示旋转或内存溢出。接收方处理大文件要在后台线程，主线程复制会触发 ANR。对压缩包要限制解压后大小，防止 zip bomb。",
      },
      {
        type: "h",
        text: "直享、排序与失败模式",
      },
      {
        type: "callout",
        tone: "warn",
        title: "file:// 在 Android 7 以上必然失败",
        text: "FileUriExposedException 不是偶现问题，而是 StrictMode 的确定性拦截。所有对外分享的文件都必须经过 FileProvider 或 MediaStore，且 path 配置只开放必要目录。",
      },
      {
        type: "p",
        text: "直享目标由系统根据用户最近分享记录推荐，应用可以通过 Sharing Shortcuts 提供候选，但最终排序仍由系统决定。Android 10 起 Sharing Shortcuts 取代了旧的直享 API，需要在 shortcuts.xml 里声明 share-target。失败模式集中在权限与类型：忘记加 FLAG_GRANT_READ_URI_PERMISSION 会让接收方打不开文件；MIME 写成具体类型但文件实际不符，会让接收方解析失败；把 file:// 传出去在 Android 7 以上直接崩溃。测试时要真的用微信、邮件、相册等外部应用接收，而不是只验证 chooser 能弹出来。分享失败时不要静默，应该提示用户没有可用应用或文件无法读取；可以用 PackageManager 的 queryIntentActivities 预先判断候选数量。对海外设备还要考虑没有微信、邮件客户端未配置等差异。直享候选需要用户实际使用过才会出现，测试机上通常看不到，不要以此判断功能失效。分享链路还要覆盖无网络场景，云端文件可能下载失败。分享的目标应用列表会随安装与默认设置变化，线上问题要结合设备与应用版本复现，不能只看模拟器。分享成功后不要立即删除临时文件，接收方可能还在异步读取。直享目标需要用户真实使用过，冷启动设备看不到。",
      },
      {
        type: "list",
        items: [
          "接收方打不开文件：检查 FLAG_GRANT_READ_URI_PERMISSION 与 ClipData",
          "chooser 里没有目标应用：确认 MIME 类型与实际内容一致",
          "分享大图崩溃：先压缩或落盘，避免 Binder 传输超限",
          "接收方读取失败：复制到私有目录，不依赖临时授权",
          "直享候选不出现：检查 Sharing Shortcuts 声明与用户使用频率",
        ],
      },
    ],
    interview: [
      {
        q: "为什么 Android 7 之后不能直接分享 file:// URI？",
        a: "file:// URI 会让接收方以文件路径直接访问发送方的私有目录，绕过沙箱与权限模型，也可能泄露路径信息。Android 7 起 StrictMode 会拦截这种暴露并抛 FileUriExposedException。正确方式是 FileProvider 生成 content:// URI，由 ContentProvider 按授权返回文件描述符。这样接收方只能读取被明确授权的文件，发送方也能随时撤销。",
        level: "高频",
      },
      {
        q: "FLAG_GRANT_READ_URI_PERMISSION 与 ClipData 是什么关系？",
        a: "flag 表示这次 Intent 要临时授予 URI 的读权限，ClipData 则把 URI 放进 Intent 的官方位置，让系统在传递时识别并应用授权。部分接收方只读 ClipData，不读 EXTRA_STREAM，因此只加 flag 不放 ClipData 会导致授权不生效。多个 URI 时 ClipData 要包含全部条目。授权随接收方的任务生命周期存在，任务结束后失效，长期使用要复制文件或申请持久授权。",
        level: "高频",
      },
      {
        q: "发送图片时 MIME 用 image/* 还是 image/jpeg？",
        a: "具体类型更精确，能过滤掉不支持该格式的应用，也能让接收方正确解码；通配类型会列出更多应用，但可能包含无法处理的目标。如果图片可能是 PNG 或 WebP，应该按实际类型设置，或用 image/* 并在接收端校验。MIME 与实际内容不一致会让接收方解析失败，甚至被安全策略拒绝。分享面板的候选数量与质量需要按真实设备验证。",
        level: "进阶",
      },
      {
        q: "接收分享时如何安全地读取 URI？",
        a: "先检查 Intent 的 action 与 MIME，再用 ContentResolver 打开输入流并捕获 SecurityException 与 FileNotFoundException。读取时限制大小与类型，边读边写到自己私有目录，避免把不可信内容直接加载进内存。不要长期持有临时授权，需要持久访问时用 takePersistableUriPermission。对外部文本做链接协议白名单，防止钓鱼跳转。",
        level: "进阶",
      },
      {
        q: "系统如何为 ACTION_SEND 选择与排序目标？",
        a: "PackageManager 根据 action、MIME 与 category 解析出可处理的 Activity，再结合用户的默认选择、最近使用与直享记录排序。createChooser 会展示系统提供的选择器，应用不能指定顺序，只能通过 MIME 精确度与 Sharing Shortcuts 影响候选集。多个应用声明同一类型时，用户可设置默认值。系统还会对恶意或空壳应用做过滤，但应用侧仍要校验接收方返回的结果。",
        level: "系统",
      },
      {
        q: "Sharing Shortcuts 与普通分享目标有什么区别？",
        a: "普通目标是应用声明的 Activity，系统只能按 MIME 匹配；Sharing Shortcuts 让应用主动提供联系人或分类作为直享候选，系统根据使用频率排序并展示在 chooser 顶部。它需要 shortcuts.xml 声明 share-target 与对应的 Activity 映射。没有直享记录时不会展示，因此新用户看到的仍是普通列表。实现时要保证 shortcut 的 id 稳定，否则历史记录会失效。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "分享文件时使用 file:// URI，在 Android 7 以上会？",
        options: [
          "正常分享但速度较慢",
          "抛 FileUriExposedException",
          "自动转换为 content URI",
          "只在 debug 构建失败",
        ],
        answer: 1,
        explanation: "StrictMode 会拦截 file URI 暴露，必须使用 FileProvider 或 MediaStore。",
      },
      {
        q: "只加 FLAG_GRANT_READ_URI_PERMISSION 而不设置 ClipData，可能造成？",
        options: [
          "URI 被永久公开",
          "部分接收方拿不到授权",
          "文件被自动压缩",
          "MIME 类型失效",
        ],
        answer: 1,
        explanation: "部分接收方只读 ClipData，未放入的 URI 不会获得授权传递。",
      },
      {
        q: "接收分享的 URI 后，最稳妥的处理是？",
        options: [
          "直接在主线程读取原图",
          "复制到应用私有目录并校验大小与类型",
          "把 URI 存进数据库长期使用",
          "用 WebView 直接打开",
        ],
        answer: 1,
        explanation: "临时授权可能失效，复制到私有目录并校验内容才能安全长期使用。",
      },
    ],
  },
  {
    id: "android-startup-optimization",
    domainId: "android-app",
    module: "质量与体验",
    title: "冷启动拆解、ContentProvider 成本与首帧优化",
    subtitle: "启动优化的目标是让用户尽早可用，而不是让 onCreate 尽早结束。",
    minutes: 42,
    difficulty: 3,
    tags: ["冷启动", "App Startup", "Perfetto", "SplashScreen"],
    keyPoints: [
      "冷启动由进程创建、Application、Activity 创建与首帧绘制四段构成",
      "ContentProvider 在 Application.onCreate 之前初始化，是隐性的启动成本",
      "App Startup 把多个 Initializer 合并为一次 provider 调用并按依赖排序",
      "reportFullyDrawn 才是用户视角的可用时间，首帧不等于可用",
      "启动优化要用 Perfetto 与 Macrobenchmark 定位，不能靠观感猜测",
    ],
    sections: [
      {
        type: "p",
        text: "冷启动是用户第一次见到应用的过程，也是唯一无法用缓存掩盖的性能路径。它由四段构成：进程创建（fork、类加载、Application 初始化）、Activity 创建（主题、布局解析）、首帧绘制（measure、layout、draw 与渲染线程）、以及首帧之后的数据填充。每一段的成本来源不同，优化手段也不同；把所有初始化都塞进 Application.onCreate，或者把所有延迟都归因于布局，都是常见的误诊。启动优化的目标不是让 onCreate 更快，而是让用户尽早看到可交互的内容，因此要区分技术上的 onCreate 结束与体验上的 reportFullyDrawn。先测量再动手，是这条链路唯一可靠的顺序，否则很容易优化了不占大头的环节。还有一个常被忽略的指标是首次有意义使用时间：用户打开应用往往只为完成一件事，这件事何时可做，比整个首页何时画完更接近真实体验。每个版本保留启动基线，才能判断优化是否真的生效。基线指标要写进发布检查单。启动耗时要按设备档位分层看，低端机的长尾比平均值更能代表真实体验。优化前先确定基线，否则无法判断改动是否有效。",
      },
      {
        type: "h",
        text: "冷启动的四段成本",
      },
      {
        type: "p",
        text: "进程创建阶段的开销常被低估。Application 的 attachBaseContext、ContentProvider 初始化、MultiDex、Hilt 组件构建都在这里发生；ContentProvider 尤其隐蔽，它会在 Application.onCreate 之前被系统实例化，第三方 SDK 常借它自动初始化。每多一个 provider，就多一次跨进程调用与类加载。App Startup 把多个 Initializer 合并到一次 provider 调用，并按依赖顺序执行，能减少重复的 provider 开销；但它不负责异步，Initializer 里做网络或磁盘仍然会阻塞。正确做法是只保留真正必须在启动期完成的初始化，其余延后到首次使用或 IdleHandler。判断一个初始化是否必须前置，可以问：没有它，首帧会不会画错。把初始化打上 trace 标签，按耗时排序，通常会发现真正的大头只有两三个，其余都是被顺手加进来的。provider 的 authority 要唯一，冲突会导致安装失败或初始化不执行。App Startup 的依赖顺序要显式声明，不能靠注册顺序。",
      },
      {
        type: "code",
        title: "用 Initializer 合并启动任务，只做轻量注册",
        language: "kotlin",
        code: "class AnalyticsInitializer : Initializer<Analytics> {\n    override fun create(context: Context): Analytics {\n        val analytics = Analytics.create(context)\n        // 只做轻量注册，网络与磁盘放到首次使用时\n        return analytics\n    }\n\n    override fun dependencies(): List<Class<out Initializer<*>>> =\n        emptyList()\n}\n\n// AndroidManifest 中只保留一个 provider\n// androidx.startup.InitializationProvider 由 App Startup 自动合并\n// 需要显式初始化时调用 AppInitializer.getInstance(context).initializeComponent()",
      },
      {
        type: "p",
        text: "Activity 创建与首帧的成本主要来自布局与资源。深层嵌套的 View 层级会让 measure 与 layout 反复遍历，主题切换、动态换肤与启动图叠加会触发额外重绘。SplashScreen API 让系统在进程启动期间展示图标与背景，避免白屏，但不要把启动页当成遮罩，把慢初始化藏在后面，用户感知到的总时长并没有减少。首帧之后的数据填充属于内容可用时间，应该用骨架屏与异步加载处理，而不是让用户盯着空白等网络。衡量启动要同时看冷启动、温启动与热启动，热启动的优化空间通常来自页面复用而非进程初始化。启动图与首帧的视觉衔接也要设计，否则会出现闪一下再跳变的割裂感。布局优化优先减少层级与过度绘制，ConstraintLayout 能扁平化，但不要为了扁平而牺牲可读性；启动阶段的图片解码要按目标尺寸采样，避免在主线程解大图。布局层级每少一层，measure 与 layout 的遍历成本都会下降，启动阶段尤其明显。启动图与首帧的背景色要一致，避免闪白。",
      },
      {
        type: "h",
        text: "测量：从进程到首帧",
      },
      {
        type: "table",
        headers: ["指标", "含义", "采集方式"],
        rows: [
          ["Process start", "进程 fork 到 Application 创建", "Perfetto 与 atrace"],
          ["Displayed", "首帧上屏时间", "logcat 与系统日志"],
          ["Fully drawn", "内容可用时间", "reportFullyDrawn"],
          ["Startup P90", "真实用户启动分位", "Macrobenchmark 与线上埋点"],
          ["Jank frames", "启动期间掉帧", "FrameMetrics 与 JankStats"],
        ],
      },
      {
        type: "p",
        text: "reportFullyDrawn 是用户视角的里程碑，表示内容已经可用，而不只是窗口画出来了。系统日志里的 Displayed 时间只覆盖到首帧，很多应用在首帧之后还要等接口返回，实际可用时间要晚得多。Perfetto 能把启动拆成 bindApplication、activityStart、Choreographer 帧与主线程 slice，配合 atrace 的自定义 tag 可以定位到具体方法。Macrobenchmark 则提供可重复的端到端测量，适合做版本间对比。不要用一次手动点击的观感代替数据，设备温度、后台负载与编译状态都会让结果漂移。线上采样要覆盖低端机与冷启动，平均值会掩盖长尾。线上埋点要区分首装、升级与二次启动，首装可能包含 dex 优化与资源解压，数据会明显偏高。线上埋点要区分冷启动与温启动，混在一起会让优化效果无法判断。",
      },
      {
        type: "h",
        text: "治理顺序与常见误区",
      },
      {
        type: "callout",
        tone: "warn",
        title: "把初始化挪到后台不等于优化",
        text: "后台线程与主线程争抢 CPU 会让首帧更慢，异步初始化还会制造依赖竞态：UI 已渲染，依赖尚未就绪。应先把任务分类为必须前置、可延迟、可删除，再考虑并行；并行只用于互不依赖且不抢主线程的任务。",
      },
      {
        type: "p",
        text: "治理顺序应该是先删、再延迟、最后并行。能删掉的初始化直接删，例如重复的 SDK、无用的埋点；不能删的延迟到首次使用，用 Provider 或 Lazy 包起来；确实必须并行的才放到后台线程，并处理好失败与依赖。异步初始化最大的风险是竞态：UI 已经渲染，依赖还没准备好，于是出现空指针或降级逻辑；解决方式是把依赖声明成显式的状态，而不是在后台线程里偷偷赋值。StrictMode 能帮助发现主线程磁盘与网络，但它不是性能分析器，只能作为辅助。最后用 baseline profile 改善解释执行，把启动阶段的热点方法提前编译，减少首次运行的解释成本。治理后要回归功能，尤其是那些被延迟到首次使用的初始化，可能在低端机上触发可见的等待；把延迟任务放到后台并配合 loading 状态，比静默卡顿更可控。延迟初始化要配套超时与降级，否则首次使用时用户会感知到一次额外等待。把延迟任务放进队列并限制并发，避免同时抢占 CPU。队列要有优先级，首屏相关任务先执行，分析类任务最后执行。",
      },
      {
        type: "list",
        items: [
          "启动白屏：检查主题与 SplashScreen 配置，避免首帧前无背景",
          "首帧慢：用 Perfetto 看主线程 slice，区分 IO、锁与布局",
          "后台初始化抢占 CPU：延后到 IdleHandler 或首次使用",
          "启动埋点偏高：确认统计的是 Displayed 还是 Fully drawn",
          "版本间波动大：用 Macrobenchmark 固定设备与编译模式复测",
        ],
      },
    ],
    interview: [
      {
        q: "冷启动的四个阶段分别是什么？",
        a: "进程创建阶段包括 fork、类加载与 Application 初始化；Activity 创建阶段包括主题解析、布局加载与 View 构建；首帧阶段包括 measure、layout、draw 与 RenderThread 提交；首帧之后是数据填充与内容可用。每段的瓶颈不同，进程段看 ContentProvider 与 SDK，Activity 段看布局层级与资源，首帧看主线程与渲染线程，内容段看网络与数据库。定位时要先确定时间花在哪一段，再选择手段。",
        level: "高频",
      },
      {
        q: "为什么 ContentProvider 会成为启动性能问题？",
        a: "ContentProvider 由系统在 Application.onCreate 之前实例化，应用进程启动时 AMS 会安装所有 provider，每个 provider 的 onCreate 都在主线程执行。第三方 SDK 常借 provider 自动初始化，导致应用还没进入自己的代码就背上了额外开销。多个 provider 还会带来多次类加载与跨进程调用。App Startup 用一个 provider 合并多个 Initializer，正是为了减少这部分成本。",
        level: "高频",
      },
      {
        q: "reportFullyDrawn 与 Displayed 有什么区别？",
        a: "Displayed 表示首帧已经绘制到屏幕，用户看到了界面框架；reportFullyDrawn 由应用主动调用，表示内容已经可用，例如列表已经填充。很多应用首帧很快但内容加载慢，Displayed 好看而用户仍觉得慢。启动指标应该以 Fully drawn 为主，Displayed 作为辅助。调用时机要选在真正可交互之后，过早调用会自欺欺人，过晚则无法反映真实体验。",
        level: "进阶",
      },
      {
        q: "异步初始化有哪些风险？如何避免？",
        a: "异步初始化会与首帧争抢 CPU，也可能让 UI 在依赖未就绪时先渲染，造成空指针、默认值错误或功能降级。避免方式是把依赖状态显式化，UI 根据状态展示加载或骨架，而不是假设依赖已存在；对必须完成的依赖用 CountDownLatch 或协程 join 等待，但要注意不要阻塞主线程。还要处理失败与重试，后台任务失败时不能让应用永久停在半初始化状态。",
        level: "进阶",
      },
      {
        q: "从系统侧看，应用冷启动经历了哪些关键步骤？",
        a: "Launcher 通过 Binder 调用 AMS 启动 Activity，AMS 检查进程是否存在，不存在则通过 Zygote fork 新进程。新进程启动后绑定 Application，执行 attachBaseContext 与 onCreate，然后 AMS 调度 Activity 的创建与 resume。应用侧完成测量、布局与绘制后，通过 SurfaceFlinger 合成上屏。每个环节都有超时与调度策略，系统在 CPU 繁忙时会调整进程优先级。理解这条链路有助于区分应用代码慢与系统调度慢。",
        level: "系统",
      },
      {
        q: "启动期间的掉帧如何量化？",
        a: "用 FrameMetrics 或 JankStats 采集每帧的输入、动画、布局、绘制与合成耗时，判断是主线程超时还是渲染线程超时。JankStats 还能关联当前页面状态，帮助定位是哪个界面在掉帧。Perfetto 的帧时间线可以看到 Choreographer 与 SurfaceFlinger 的配合。启动阶段还要区分首帧前的掉帧与首帧后的掉帧，前者影响可见时间，后者影响交互流畅度。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "ContentProvider 的 onCreate 相对于 Application.onCreate 的时机是？",
        options: [
          "之后",
          "之前",
          "同时",
          "只在首次访问时",
        ],
        answer: 1,
        explanation: "provider 在 Application.onCreate 之前安装并初始化，是常见的隐性启动成本。",
      },
      {
        q: "衡量用户真正可以使用的启动时间，应优先看？",
        options: [
          "Displayed",
          "reportFullyDrawn",
          "onCreate 耗时",
          "APK 大小",
        ],
        answer: 1,
        explanation: "Fully drawn 表示内容可用，比首帧更接近用户感知。",
      },
      {
        q: "把耗时初始化直接丢到后台线程，最可能引入？",
        options: [
          "启动一定变快",
          "依赖竞态与首帧 CPU 争抢",
          "内存一定下降",
          "系统自动合并任务",
        ],
        answer: 1,
        explanation: "异步不解决依赖顺序，还会与主线程抢 CPU；应先分类再决定延迟或并行。",
      },
    ],
  },
  {
    id: "android-memory-leaks",
    domainId: "android-app",
    module: "质量与体验",
    title: "内存泄漏、GC Root 与堆外内存治理",
    subtitle: "泄漏不是内存变多，而是该断的引用链没有断。",
    minutes: 40,
    difficulty: 3,
    tags: ["LeakCanary", "GC Root", "Bitmap", "onTrimMemory"],
    keyPoints: [
      "泄漏的本质是 GC Root 到对象的强引用链在生命周期结束后仍未断开",
      "静态引用、未注销监听器与长生命周期线程是最常见的三类来源",
      "LeakCanary 的 retained 对象与引用链比堆大小更有诊断价值",
      "onTrimMemory 是降级信号，不能用来修复泄漏",
      "Bitmap 与 native 内存不在 Java 堆，OOM 可能来自堆外",
    ],
    sections: [
      {
        type: "p",
        text: "内存泄漏的定义不是内存占用高，而是对象已经不再需要，却仍然被 GC Root 通过强引用链可达。Android 的 GC 会回收不可达对象，但不会回收仍被静态字段、线程、系统服务或 JNI 全局引用持有的对象。一个 Activity 泄漏时，它引用的整棵 View 树、Bitmap、Context 与监听器都跟着留下，几次旋转就能积累出可见的内存增长。判断是否泄漏要看对象在生命周期结束后是否仍被持有，而不是看 Java 堆曲线；曲线上升可能只是缓存，曲线不降才是信号。理解可达性分析，比记住一堆泄漏模式更有用，因为新模式总能绕开模式清单。另一个常见误解是把内存占用等同于泄漏：缓存、图片池与预加载都会让占用上升，但只要能在压力下释放，就不是泄漏。监控应该同时看 retained 对象数、GC 频率与低内存回调，而不是只盯一个数字。把泄漏当成生命周期问题而不是内存问题，修复方向会更清晰。内存监控要区分 Java 堆、native 堆与图形内存，单一指标无法解释 OOM。线上崩溃上报可以带内存快照的摘要，帮助区分泄漏与瞬时峰值。",
      },
      {
        type: "h",
        text: "GC Root 与引用链",
      },
      {
        type: "p",
        text: "GC Root 包括静态字段、活动线程栈、JNI 全局引用、系统类加载器与正在使用的 synchronized 对象。泄漏就是这些根到目标对象之间有一条不该存在的路径。最常见的路径是静态单例持有 Activity、非静态内部类持有外部类、Handler 的 Message 持有 Handler 再持有 Activity、未注销的广播与传感器监听器、长时间运行的线程持有 Context。WebView 是特例，它持有 native 层引用，即使 Java 对象被回收，native 内存也可能延迟释放。分析时要看引用链的每一跳，而不是只看谁持有谁；很多问题出在中间的集合或回调包装上。分析引用链时要注意软引用与弱引用：它们不会阻止回收，但如果被强引用间接持有，仍然算泄漏。LeakCanary 的最短路径会跳过弱引用，读的时候要确认路径类型。引用链上的中间对象往往比目标本身更值得修，因为它可能被多处复用。",
      },
      {
        type: "code",
        title: "让监听器跟随生命周期注销",
        language: "kotlin",
        code: "class LocationBinder(\n    private val lifecycle: Lifecycle,\n    private val client: FusedLocationProviderClient,\n) : DefaultLifecycleObserver {\n    override fun onStart(owner: LifecycleOwner) {\n        client.requestLocationUpdates(request, callback, Looper.getMainLooper())\n    }\n\n    override fun onStop(owner: LifecycleOwner) {\n        // 与 onStart 成对，避免页面销毁后回调仍持有 Activity\n        client.removeLocationUpdates(callback)\n    }\n}\n\n// 在 Fragment 中：\n// lifecycle.addObserver(LocationBinder(viewLifecycleOwner.lifecycle, client))",
      },
      {
        type: "p",
        text: "定位泄漏不要靠猜。LeakCanary 会在 Activity 销毁后触发 GC 并检查弱引用，发现 retained 对象时抓取 heap dump，计算最短强引用路径，直接给出泄漏链。它比手动 MAT 快得多，但也会带来性能开销，通常只在 debug 构建启用。线上可以用 Debug.dumpHprofData 或 profiler 抓取，再用 MAT 的 dominator tree 找占用最大的对象，按 path to GC roots 排除弱引用与软引用。注意 heap dump 会暂停进程，抓取前要评估卡顿与隐私风险，抓取后要脱敏再上传。heap dump 文件通常几十到几百 MB，包含大量业务数据，上传前必须过滤；线上抓取要限频，避免用户设备卡顿与流量消耗。工具给的是线索，最终判断仍要回到代码的持有关系。heap dump 分析要先看 dominator tree，再看引用链，避免被大量小对象干扰。对比两次 dump 的 retained 对象差异，比单次分析更容易找到新增泄漏。",
      },
      {
        type: "h",
        text: "定位：从工具到判断",
      },
      {
        type: "table",
        headers: ["现象", "可能原因", "验证方式"],
        rows: [
          ["旋转几次内存上涨", "Activity 被静态引用", "LeakCanary 看引用链"],
          ["退出页面后不释放", "监听器或线程未注销", "heap dump 查 GC Root"],
          ["图片页 OOM", "Bitmap 未复用或过大", "Memory Profiler 看 native"],
          ["频繁 GC 卡顿", "短生命周期对象过多", "Allocation Tracker"],
          ["文件句柄耗尽", "Cursor 或流未关闭", "StrictMode 与 lsof"],
        ],
      },
      {
        type: "p",
        text: "常见模式可以按持有者分类。静态集合与单例最危险，因为它们活到进程结束；Handler 与 Timer 持有 Activity，任务未取消就会留下；线程与协程没有跟随生命周期取消，会持有捕获的变量；匿名内部类与 lambda 捕获外部引用，在回调未注销时变成泄漏；Fragment 的 binding 未置空会持有 View；ViewModel 持有 View 或 Activity 会跨配置变更泄漏。修复方式不是到处置空，而是让持有者的生命周期不长于被持有者，或者用弱引用与生命周期感知组件。置空只是补救，结构正确才是根治。单例持有 Context 时优先用 applicationContext；确实需要 Activity 的场景应该通过回调或弱引用，并在生命周期结束时清理。集合类缓存要设置上限与淘汰策略，不能无限增长。每次修复后补一个回归用例，能防止同类问题再次出现。缓存要设置上限与过期策略，否则它会在低内存设备上变成泄漏。",
      },
      {
        type: "h",
        text: "堆外内存与降级",
      },
      {
        type: "callout",
        tone: "warn",
        title: "largeHeap 不是解决方案",
        text: "largeHeap 只是向系统申请更大的 Java 堆上限，对 native 内存无效，还会让 GC 更慢、被杀风险更高。它适合确实需要大内存的图片或文档应用，不能用来掩盖泄漏。申请前先确认问题在 Java 堆还是堆外。",
      },
      {
        type: "p",
        text: "Java 堆之外的泄漏同样会导致 OOM。Bitmap 在 Android 8 之后分配在 native 堆，但 Java 对象仍持有引用；大量图片未复用或未压缩会让 native 内存飙升。DirectByteBuffer、Cursor、文件描述符与 JNI 全局引用也属于堆外资源，泄漏表现是 OOM 或 Too many open files，而 Java 堆看起来正常。onTrimMemory 是系统给你的降级信号，收到 TRIM_MEMORY_RUNNING_LOW 时应释放缓存与图片，收到 TRIM_MEMORY_UI_HIDDEN 时可以清空 UI 相关缓存。它不能修复泄漏，但能降低被杀概率，给用户更平滑的返回体验。监控 native 内存可以用 Debug.getNativeHeapAllocatedSize 或 meminfo，但更可靠的是按页面与操作做分配追踪。图片库的缓存策略要与 onTrimMemory 联动，而不是只依赖 LRU 的默认值。对图片类应用，缓存上限应该按可用内存的百分比设置，而不是固定 MB。每次大版本前跑一次长时间 monkey，观察内存曲线是否持续上行。把 retained 对象数纳入灰度指标，能在用户投诉前发现回归。修复泄漏后对比修复前后的 heap dump，确认引用链真的消失。内存治理是长期工作，不能靠一次大扫除。图片解码要用 inSampleSize 与硬件位图，减少 native 分配与拷贝。onTrimMemory 的回调要在应用级统一分发，避免各页面各自实现。分发时按优先级清理，先放弃可重建的缓存，再处理正在展示的内容。不要一律清空，否则会闪白，影响体验，需要权衡。目标是让用户无感。",
      },
      {
        type: "list",
        items: [
          "旋转后内存持续上涨：用 LeakCanary 确认 Activity 是否 retained",
          "退出页面后回调仍在跑：检查监听器与协程是否跟随生命周期",
          "Handler 延迟任务泄漏：在 onDestroy 中 removeCallbacksAndMessages",
          "图片页 OOM 但 Java 堆正常：检查 native 分配与图片尺寸",
          "频繁 GC 导致卡顿：减少临时对象与字符串拼接",
        ],
      },
    ],
    interview: [
      {
        q: "内存泄漏与内存占用高有什么区别？",
        a: "内存占用高可能来自缓存、图片或合理的预分配，只要对象仍在使用就不算泄漏。泄漏是对象已经不再需要，却因为强引用链仍可达而无法回收，表现为生命周期结束后内存不下降。判断要看对象是否被 retained，而不是看绝对值。缓存可以通过淘汰策略控制，泄漏只能通过断开引用链解决。两者在监控上要分开处理，否则会误杀缓存或放过泄漏。",
        level: "高频",
      },
      {
        q: "Handler 为什么会造成 Activity 泄漏？如何修复？",
        a: "非静态 Handler 持有外部 Activity 的隐式引用，延迟 Message 在队列中排队时，MessageQueue 持有 Message，Message 持有 Handler，Handler 又持有 Activity，整条链让 Activity 无法回收。修复方式是用静态 Handler 加弱引用，或在 onDestroy 中 removeCallbacksAndMessages(null)，或改用 lifecycleScope 与 repeatOnLifecycle。最根本的是不要让长生命周期对象持有短生命周期对象。",
        level: "高频",
      },
      {
        q: "Fragment 中 binding 忘记置空会怎样？",
        a: "Fragment 实例可能比 View 活得久，binding 持有 root View，root View 持有 Activity 的 Window 与 DecorView，导致已销毁的界面无法回收。LeakCanary 会标记 Fragment 的 mView 或 binding 字段。修复是在 onDestroyView 中把 _binding 置空，并用 viewLifecycleOwner 承载收集。仅置空还不够，如果协程仍在运行并捕获 binding，同样会泄漏，因此要同时取消收集。",
        level: "进阶",
      },
      {
        q: "LeakCanary 的原理是什么？线上能用吗？",
        a: "LeakCanary 用 ActivityLifecycleCallbacks 监听销毁，把 Activity 放进弱引用，触发 GC 后检查是否被回收；未回收则抓取 heap dump，用 HAHA 库计算到 GC Root 的最短强引用路径。它需要额外内存与 CPU，通常只在 debug 使用。线上可以采集 retained 对象计数与自定义生命周期埋点，但不建议常驻 heap dump。真要抓取时用 Debug.dumpHprofData 并做脱敏。",
        level: "进阶",
      },
      {
        q: "Bitmap 在 Android 8 之后的内存分配有什么变化？",
        a: "Android 8 起 Bitmap 的像素数据分配在 native 堆，Java 堆只保留对象头与引用，因此 Java 堆曲线可能看不到真实占用。OOM 仍可能发生，因为进程总内存受限。监控要用 Memory Profiler 的 native 部分或 dumpsys meminfo。图片要按目标尺寸采样与复用，避免 decode 全尺寸后再缩放。回收时及时置空引用，让 native 内存尽快释放。",
        level: "系统",
      },
      {
        q: "onTrimMemory 的回调级别分别代表什么？",
        a: "TRIM_MEMORY_RUNNING_LOW 表示进程在前台但内存紧张，应释放非必要缓存；RUNNING_CRITICAL 表示更严重，可能需要释放更多资源；UI_HIDDEN 表示界面不可见，可以清空 UI 缓存；BACKGROUND 表示进程进入后台，应释放大部分内存；MODERATE 与 COMPLETE 用于更极端的系统压力。应用应分级响应，而不是一律清空。它只是建议，不保证被调用，也不能替代泄漏修复。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "判断一个 Activity 是否泄漏，最直接的依据是？",
        options: [
          "Java 堆占用超过阈值",
          "销毁后仍被 GC Root 强引用可达",
          "onDestroy 没有被调用",
          "页面数量超过十个",
        ],
        answer: 1,
        explanation: "泄漏的本质是生命周期结束后仍可达，堆大小只是间接信号。",
      },
      {
        q: "非静态 Handler 持有 Activity 导致泄漏，根本原因是？",
        options: [
          "Handler 线程优先级太高",
          "MessageQueue 持有 Message，Message 持有 Handler，Handler 持有 Activity",
          "Handler 没有调用 post",
          "Activity 没有设置 launchMode",
        ],
        answer: 1,
        explanation: "延迟消息把整条引用链挂在消息队列上，消息未处理前 Activity 无法回收。",
      },
      {
        q: "关于 largeHeap，正确的说法是？",
        options: [
          "能解决所有 OOM",
          "只提高 Java 堆上限，对 native 内存无效",
          "会自动压缩图片",
          "只在 Android 8 以下有效",
        ],
        answer: 1,
        explanation: "largeHeap 不改变 native 分配，也不能修复泄漏，只是更大的上限与更长的 GC。",
      },
    ],
  },
  {
    id: "android-baseline-profiles",
    domainId: "android-app",
    module: "质量与体验",
    title: "Baseline Profile、ART 编译与启动收益",
    subtitle: "Profile 不改变代码复杂度，只改变代码被编译的时机与方式。",
    minutes: 38,
    difficulty: 3,
    tags: ["Baseline Profile", "ART", "Macrobenchmark", "R8"],
    keyPoints: [
      "Baseline Profile 让热点方法在安装后走 AOT，减少解释执行与 JIT 开销",
      "生成依赖 Macrobenchmark 的真实路径，而不是单元测试覆盖",
      "Profile 规则按类名与方法签名匹配，混淆后必须确认仍然有效",
      "ProfileInstaller 在后台安装，首次启动通常享受不到收益",
      "Startup Profile 只覆盖启动，Baseline 覆盖更广但体积更大",
    ],
    sections: [
      {
        type: "p",
        text: "Baseline Profile 是一组写给 ART 的预热规则，告诉它在应用安装后把哪些方法提前编译成机器码。没有 profile 时，应用首次运行主要靠解释器与 JIT，热点方法要执行很多次才会被编译；有了 profile，ART 可以在安装或后台空闲时做 AOT，减少启动与首屏阶段的解释开销。它不会让代码变快，只是让代码更早以更优的方式运行。理解 ART 的编译层级，才能判断一个启动优化应该靠 profile、靠减少初始化，还是靠减少布局层级。Profile 也有体积与匹配成本，不是越多越好，规则质量比数量重要。它也不是启动优化的第一步：如果应用在 Application 里做了大量 IO，profile 只能让这些代码跑得更快，不能让它消失。先减少工作，再优化执行方式，顺序不能反。把 profile 当成发布配置的一部分，而不是一次性的实验。profile 优化的前提是代码路径稳定，频繁改动的模块生成规则很快会过期。规则文件要随版本更新，否则新代码路径不会被覆盖。",
      },
      {
        type: "h",
        text: "ART 的编译层级与 profile",
      },
      {
        type: "p",
        text: "ART 的方法执行有解释器、JIT 与 AOT 三条路径。安装时 dex2oat 可能只做快速验证，首次运行时方法由解释器执行，热点方法被 JIT 编译并记录在 profile 文件中，设备空闲且充电时再按 profile 做 speed-profile AOT。Baseline Profile 就是把这个 profile 随应用一起分发，让新安装的设备不用等待 JIT 就能获得较好的编译结果。Cloud Profile 则由 Google Play 根据真实用户聚合生成，覆盖更广但不可控。Startup Profile 是它的子集，只覆盖启动阶段，体积更小，适合对包大小敏感的应用。两者可以同时存在，系统会合并。解释器与 JIT 的切换有阈值，方法第一次执行与第 N 次执行的成本差异很大；profile 的价值在于跳过这段预热，而不是让所有方法都变成 AOT。理解这一点就不会试图用 profile 覆盖全部代码。设备厂商的 dex2oat 参数也会影响最终效果，跨机型对比要谨慎。speed-profile 只编译热点，冷门方法仍走解释器，这是体积与性能的折中。",
      },
      {
        type: "code",
        title: "用 Macrobenchmark 生成启动 profile",
        language: "kotlin",
        code: "@ExperimentalBaselineProfilesApi\nclass StartupBenchmark {\n    @get:Rule\n    val benchmarkRule = MacrobenchmarkRule()\n\n    @Test\n    fun startupProfile() = benchmarkRule.measureRepeated(\n        packageName = \"com.example.app\",\n        metrics = listOf(StartupTimingMetric()),\n        compilationMode = CompilationMode.Partial(\n            baselineProfileMode = BaselineProfileMode.Disable,\n        ),\n        iterations = 10,\n    ) {\n        startActivityAndWait()\n    }\n}",
      },
      {
        type: "p",
        text: "生成流程依赖 Macrobenchmark。用 CompilationMode 的不同设置跑真实启动与滚动路径，采集方法调用，再用 BaselineProfileRule 输出 baseline-prof.txt。这个文件是一组 human-readable 规则，形如类名加方法签名，支持通配符；打包时放在 src/main/baseline-prof.txt 或通过 baseline profile Gradle 插件合并。规则要覆盖真实用户路径，而不是单元测试覆盖的代码；如果只跑启动，滚动与交互的热点方法不会被包含。生成后要在 release 构建验证，因为 debug 构建的类名、内联与混淆状态完全不同。生成规则时要控制迭代次数与设备状态，避免把测试机的后台负载带进 profile；规则里的通配符要谨慎，过宽会引入无关方法，增加编译时间与体积。规则文件应该进版本控制，随代码一起评审。生成规则时要关闭调试与日志，避免把测试代码的热点带进 profile。宏基准的迭代次数要足够，单次结果波动很大。",
      },
      {
        type: "h",
        text: "安装、验证与收益",
      },
      {
        type: "table",
        headers: ["类型", "覆盖范围", "生成方式"],
        rows: [
          ["Startup Profile", "启动路径", "启动基准测试加规则过滤"],
          ["Baseline Profile", "关键用户路径", "Macrobenchmark 生成"],
          ["Cloud Profile", "真实用户聚合", "Play 后台下发"],
          ["Legacy profile", "旧版兼容", "profileinstaller 广播"],
          ["JIT profile", "运行时热点", "设备本地生成"],
        ],
      },
      {
        type: "p",
        text: "Profile 不是立即生效的。ProfileInstaller 在应用启动后把 profile 写入系统，ART 在后台编译，首次启动通常享受不到收益，第二次之后才明显。部分系统版本允许在写入后请求系统编译，但仍受电量与空闲限制。验证时用 adb shell cmd package compile -m speed-profile -f 包名 手动编译，再对比启动时间；也可以看 logcat 中的 ProfileInstaller 日志与 dumpsys package 的编译状态。收益因应用而异，启动占比高的应用通常能看到百分之十到三十的改善，但不要把它当成解决所有卡顿的银弹。线上收益要用同一批设备、同一编译模式对比，不能拿旧版本的温启动对比新版本的冷启动。Profile 对首装用户帮助最大，对已经使用很久的设备可能没有明显变化。没有度量就没有优化，先建立基线再谈收益。验证收益要用同一台设备与同一编译状态，跨设备对比没有意义。线上灰度可以对比首装用户的启动分位。",
      },
      {
        type: "h",
        text: "常见误区",
      },
      {
        type: "callout",
        tone: "warn",
        title: "混淆后规则可能全部失配",
        text: "Profile 规则使用类名与方法签名，R8 重命名后如果不更新规则，ART 找不到任何方法，收益静默归零。生成 profile 时应使用 release 变体或保持 mapping 一致，并在构建后检查 profile 是否被打进 APK。",
      },
      {
        type: "p",
        text: "最大的误区是把 profile 当成与混淆无关的配置。规则里的类名与方法签名必须与最终 dex 一致，R8 重命名后如果规则没有跟着更新，profile 会匹配不到任何方法，收益归零。第二个误区是只生成不验证，profile 文件没被打进 APK、被重复规则覆盖、或设备不支持，都会静默失效。第三个误区是忽略体积，规则过多会增大 profile 文件与安装时间，收益递减。最后，profile 只优化代码执行，不减少初始化与 IO；启动慢的主因如果是 ContentProvider 或磁盘读取，应该先治理这些。最后要区分 profile 与 R8 的职责：R8 负责裁剪与混淆，profile 负责编译策略，两者都依赖正确的 keep 规则；keep 过多会让 profile 覆盖到不会被执行的代码，收益被稀释。生成 profile 的测试设备应覆盖低端机与高端机，规则取并集；profile 里不要包含测试专用类，它们不会在线上执行。对多模块工程，profile 合并后要检查重复规则与冲突，规则数量与启动收益并非线性关系。把 profile 收益写进性能周报，避免优化被后续需求抵消。profile 的价值要用数据说话，没有收益就回滚规则。profile 与启动优化要分开评估，前者改善执行速度，后者减少工作量。如果启动瓶颈在 IO，profile 的收益会非常有限。先用 trace 确认瓶颈类型，再决定是否投入 profile 的维护成本。",
      },
      {
        type: "list",
        items: [
          "启动没有改善：确认 profile 已打包且设备完成编译",
          "只有首次启动慢：属于正常现象，等待后台 AOT 完成",
          "包体积增加明显：精简规则，只保留关键路径",
          "混淆后收益消失：用 release 变体重新生成并校验",
          "滚动仍然卡顿：profile 需覆盖滚动路径，不只是启动",
        ],
      },
    ],
    interview: [
      {
        q: "Baseline Profile 解决了什么问题？",
        a: "它把热点方法的编译结果提前到安装或空闲阶段，减少首次运行时的解释执行与 JIT 开销，从而改善启动与首屏流畅度。它不改变算法复杂度，也不减少初始化，只是让代码更早以机器码运行。对启动占比高的应用收益明显，对已经预热过的进程影响较小。它需要真实路径生成规则，并与混淆配置保持一致。",
        level: "高频",
      },
      {
        q: "为什么生成 profile 要用 release 变体？",
        a: "Profile 规则按最终的类名与方法签名匹配，debug 变体通常不混淆、开启调试、内联策略也不同，生成的规则在 release 包里可能完全失效。用 release 或与 release 相同的混淆配置生成，才能保证规则与线上 dex 一致。生成后还要检查 profile 是否被打进 APK，以及 R8 是否保留了被规则引用的方法。",
        level: "高频",
      },
      {
        q: "ProfileInstaller 的安装流程是怎样的？",
        a: "应用启动时 ProfileInstaller 检查本地 profile 与已安装版本，如果不同则通过系统接口写入，随后 ART 在后台编译。首次启动通常来不及完成，第二次之后才享受收益。Android 12 起可以请求强制编译，但受电量与空闲限制。验证时可以用 cmd package compile 手动触发，再对比启动数据。静默失败是常见问题，需要看 logcat 与编译状态确认。",
        level: "进阶",
      },
      {
        q: "Startup Profile 与 Baseline Profile 如何取舍？",
        a: "Startup Profile 只覆盖启动路径，体积小、生成快，适合对包大小敏感或启动是主要瓶颈的应用；Baseline Profile 覆盖启动、滚动与交互，收益更全面，但规则更多、生成成本更高。两者可以同时使用，系统会合并。取舍时先看瓶颈：如果只有启动慢，先用 Startup；如果滚动也卡，扩展成 Baseline。无论哪种，都要在 release 构建验证。",
        level: "进阶",
      },
      {
        q: "ART 的 speed-profile 编译模式做了什么？",
        a: "speed-profile 只对 profile 中出现的热点方法做 AOT，其余方法保留解释执行与 JIT，兼顾启动时间、包体积与运行性能。相比 speed 模式全量编译，它安装更快、占用更小；相比 interpret-only，它让热点路径更早获得机器码。Baseline Profile 正是为 speed-profile 提供输入。编译通常在设备空闲充电时进行，避免影响前台体验。",
        level: "系统",
      },
      {
        q: "Cloud Profile 与本地 profile 的关系是什么？",
        a: "Cloud Profile 由 Play 根据大量真实用户的运行时 profile 聚合生成，通过 Play 服务下发，覆盖的路径通常比应用自己测的更广。本地 Baseline Profile 随 APK 分发，首装即可用。两者会被系统合并，Cloud 不能替代本地，因为新安装或未连接 Play 的设备拿不到。Cloud Profile 也有隐私与聚合门槛，样本不足时不会生成。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Baseline Profile 的核心作用是？",
        options: [
          "减少 APK 体积",
          "让热点方法更早以 AOT 机器码运行",
          "自动修复内存泄漏",
          "替代 R8 混淆",
        ],
        answer: 1,
        explanation: "profile 为 ART 提供热点方法列表，安装或空闲时提前编译，减少解释与 JIT 开销。",
      },
      {
        q: "profile 文件中的规则主要依据什么匹配方法？",
        options: [
          "行号",
          "类名与方法签名",
          "资源 id",
          "线程名",
        ],
        answer: 1,
        explanation: "规则是 human-readable 的类与方法描述，混淆后类名变化会导致失配。",
      },
      {
        q: "首次安装后立刻测试启动，通常看不到 profile 收益，原因是？",
        options: [
          "profile 只在开发设备生效",
          "ProfileInstaller 尚未完成安装与后台编译",
          "首次启动会禁用 AOT",
          "profile 只对滚动生效",
        ],
        answer: 1,
        explanation: "profile 写入与编译发生在后台，首次启动往往来不及完成，后续启动才明显。",
      },
    ],
  },
  {
    id: "android-observability",
    domainId: "android-app",
    module: "质量与体验",
    title: "线上可观测性：指标、日志、追踪与崩溃归因",
    subtitle: "可观测性不是加日志，而是让没复现的问题也能被解释。",
    minutes: 40,
    difficulty: 3,
    tags: ["可观测性", "ANR", "JankStats", "隐私合规"],
    keyPoints: [
      "可观测性由指标、日志与追踪三类信号组成，需要统一关联",
      "ANR 归因要看主线程状态与 traces，不能只看堆栈顶部",
      "卡顿要用 FrameMetrics 或 JankStats 量化，不能依赖用户描述",
      "采样与脱敏必须在上线前确定，日志不能携带个人信息",
      "崩溃聚合要按版本、机型与页面切片，才能发现回归",
    ],
    sections: [
      {
        type: "p",
        text: "可观测性不是加日志，而是让线上问题在不复现的情况下也能被解释。它由三类信号组成：指标回答有多少、多频繁，日志回答具体发生了什么，追踪回答时间花在哪里。移动端还有两类特殊信号：崩溃与 ANR，它们不是普通日志，而是需要符号化与聚合的独立管线。一个健康的可观测体系应该能在用户投诉之前发现异常，在投诉之后定位到版本、机型、页面与代码路径。采集本身有成本与隐私风险，因此采样、脱敏与保留策略要和功能一起设计，而不是上线后补。没有关联 id 的三类信号，只是三堆互相对不上的数据。另一个判断标准是能否回答为什么：指标告诉你哪里变差，追踪告诉你慢在哪个环节，日志告诉你当时发生了什么；缺一层，排查就会退化成猜测。可观测性建设要从问题出发，先列出需要回答的问题，再决定采集什么。没有关联 id 的数据，排查时只能靠时间猜测。",
      },
      {
        type: "h",
        text: "三类信号与采集边界",
      },
      {
        type: "p",
        text: "指标适合做聚合与告警，例如启动耗时 P90、页面卡顿率、崩溃率、接口成功率。日志适合记录离散事件与上下文，但必须结构化，否则无法聚合；移动端日志要控制体积，避免在主线程做字符串拼接与 IO。追踪适合定位长耗时链路，Android 上用 Perfetto 的 slice 或 OpenTelemetry 的 span，把启动、网络、数据库与渲染串起来。三类信号要用同一个 trace id 或 session id 关联，否则排查时只能靠时间戳猜。采样要分层：崩溃全量、ANR 全量、普通日志按比例，关键路径可以临时提高采样率。采集边界要写进文档，避免每个团队各自加一套。结构化日志要定义字段与级别，避免把整段 JSON 塞进 message；追踪要控制 span 数量，过多会拖慢采集与上传。移动端网络不稳定，上报要批量、重试与本地缓存，不能阻塞主线程。日志字段要稳定，频繁改名会让历史数据无法聚合。采样率变化要在报表里标注，否则趋势会被误读。",
      },
      {
        type: "code",
        title: "用 JankStats 量化掉帧并关联页面状态",
        language: "kotlin",
        code: "val jankStats = JankStats.createAndTrack(window) { frameData ->\n    if (frameData.isJank) {\n        analytics.track(\n            \"frame_jank\",\n            mapOf(\n                \"duration_ms\" to frameData.frameDurationUiNanos / 1_000_000,\n                \"state\" to frameData.states.firstOrNull().orEmpty(),\n            ),\n        )\n    }\n}\n\n// 页面切换时更新状态，便于把掉帧归因到具体界面\njankStats.setState(PageState.LIST_SCROLL.name)",
      },
      {
        type: "p",
        text: "崩溃与 ANR 是移动端最重要的两类信号。崩溃要收集堆栈、版本、机型、系统版本、前台页面与最近操作，native 崩溃还需要 tombstone 与符号表；ANR 要拿到 traces 文件，看主线程在等锁、IO 还是 Binder，不能只看堆栈顶部。Android 11 起可以用 ApplicationExitInfo 读取 ANR 归因，但系统 traces 仍是主要证据。聚合要按版本与机型切片，否则一个厂商特有的问题会被平均掉。发布后观察崩溃率的变化，比单条崩溃的堆栈更能说明回归。对无法复现的问题，用户操作路径与设备状态往往比堆栈更有价值。崩溃聚合还要看首次出现时间与影响用户数，单条堆栈的重复次数会被同一用户刷高。ANR 的 traces 可能被系统截断，必要时在应用内主动采集主线程堆栈作为补充。崩溃堆栈要符号化到行号，否则只能看到混淆后的类名。ANR 与崩溃要分开统计，混在一起会掩盖主线程问题。",
      },
      {
        type: "h",
        text: "从信号到行动",
      },
      {
        type: "table",
        headers: ["信号", "常用工具", "主要用途"],
        rows: [
          ["启动耗时", "Macrobenchmark 与埋点", "版本对比与长尾分析"],
          ["掉帧", "JankStats 与 FrameMetrics", "定位卡顿页面与帧"],
          ["崩溃", "Crashlytics 与 tombstone", "聚合、符号化与回归"],
          ["ANR", "traces 与 Perfetto", "主线程阻塞归因"],
          ["网络", "OkHttp 事件与抓包", "成功率与慢请求"],
        ],
      },
      {
        type: "p",
        text: "数据只有进入决策才有价值。看板要围绕用户路径组织，而不是堆砌指标；告警要设置阈值与抑制规则，避免同一根因触发几十条通知。发布门禁可以用崩溃率、ANR 率与启动 P90 作为卡点，灰度阶段按版本对比。定位回归时先看时间相关性，再看版本差异，最后看代码变更；没有数据时不要用感觉变慢了推动重构。对低频但致命的问题，可以增加定向埋点与用户反馈入口，弥补采样盲区。每次线上问题结束后补一条可观测性缺口，比写复盘文档更能防止复发。告警要有人负责，否则只是噪音；每个告警应该对应一个可执行的排查入口，例如看板、trace 查询或日志检索。定期清理失效指标，避免看板越来越臃肿。告警阈值要随版本与机型调整，固定阈值会制造大量误报。发布门禁要包含性能与稳定性两类指标。",
      },
      {
        type: "h",
        text: "隐私、成本与合规",
      },
      {
        type: "callout",
        tone: "warn",
        title: "日志不是数据库",
        text: "把用户 id、手机号、位置、剪贴板与页面文本写进日志，会在崩溃上报、第三方 SDK 与本地缓存中扩散。采集前先定义字段白名单，敏感值哈希或截断，并设置保留期限与删除通道。",
      },
      {
        type: "p",
        text: "日志与埋点最容易越界。用户标识、手机号、位置、剪贴板内容与页面文本都属于敏感信息，不能原样上报；需要哈希、截断或聚合。欧盟 GDPR 与国内个人信息保护法都要求最小必要与可删除，采集前要有明确目的与保留期限。成本方面，高频日志会放大存储与网络费用，采样与本地聚合能显著降低量级。第三方 SDK 的采集范围要审计，很多隐私问题来自依赖而不是自己的代码。上线前做一次日志内容扫描，比事后删除便宜得多。日志分级也很重要：debug 日志在 release 关闭，info 只保留关键事件，warn 与 error 才进入长期存储。对第三方 SDK 要做网络抓包审计，确认没有额外上报。看板要定期回看，没人看的指标应该删除；trace 采样率要与流量成本一起评估，避免为了排查少数问题拖慢所有用户。隐私合规不是一次性工作，新增埋点时要重新走一遍字段评审。第三方 SDK 的日志要通过代理层统一过滤。代理层还能统一做采样与失败重试，避免每个 SDK 各写一套。",
      },
      {
        type: "list",
        items: [
          "崩溃率突增：先按版本与机型切片，再对比灰度批次",
          "ANR 无法复现：拿 traces 看主线程状态与锁等待",
          "卡顿反馈多但指标正常：补充 JankStats 与页面状态埋点",
          "日志量过大：分层采样，关键路径单独提高比例",
          "隐私扫描告警：建立字段白名单并移除第三方越权采集",
        ],
      },
    ],
    interview: [
      {
        q: "移动端可观测性的三类信号分别解决什么问题？",
        a: "指标用于聚合与告警，回答问题的规模与趋势；日志用于记录离散事件与上下文，回答具体发生了什么；追踪用于还原时间线，回答耗时花在哪个环节。三者需要用 session id 或 trace id 关联，否则只能各自看图。崩溃与 ANR 是特殊信号，需要独立的采集与符号化管线。设计时先确定要回答的问题，再决定采什么，避免盲目堆埋点。",
        level: "高频",
      },
      {
        q: "拿到一份 ANR traces，你会怎么看？",
        a: "先看主线程的堆栈与状态，判断是在等锁、做 IO、Binder 调用还是消息队列堆积；再看 CPU 使用与其它线程是否持有锁。堆栈顶部不一定是最慢的地方，可能是等待点。结合 logcat 的 ANR reason 与最近的输入事件，判断是点击无响应还是广播超时。最后对照代码版本与设备信息，确认是否与厂商调度或系统版本相关。",
        level: "高频",
      },
      {
        q: "如何量化卡顿，而不是依赖用户反馈？",
        a: "用 FrameMetrics 采集每帧各阶段耗时，或用 JankStats 直接得到 jank 帧与持续时间，并关联页面状态。指标要看 P90 与 P99，不只看平均帧率；平均 60 帧但每秒掉一帧，用户仍会觉得卡。结合 Perfetto 看主线程与 RenderThread 的阻塞点。线上按页面与机型切片，才能发现特定场景的回归。",
        level: "进阶",
      },
      {
        q: "采样与脱敏应该如何设计？",
        a: "先按信号分级：崩溃与 ANR 全量，普通日志与性能指标按比例采样，关键路径可以动态提高采样率。脱敏要在采集端完成，而不是上传后处理；敏感字段用白名单控制，必要时哈希或截断。保留期限与删除通道要写进隐私政策，并支持用户撤回。第三方 SDK 的采集范围要单独审计，避免依赖引入越权字段。",
        level: "进阶",
      },
      {
        q: "Native 崩溃的归因与 Java 崩溃有什么不同？",
        a: "Native 崩溃产生 tombstone 与 signal 信息，需要符号表把地址映射回函数与行号；不同 ABI 与系统版本的工具链会影响解析。Java 崩溃有堆栈与异常类型，符号化相对简单。Native 崩溃还要关注内存越界、JNI 引用与第三方 so 的版本。聚合时要按 so 版本与设备 ABI 切片，否则同一地址在不同版本含义不同。",
        level: "系统",
      },
      {
        q: "如何判断一次发布是否引入了性能回归？",
        a: "在灰度阶段对比新旧版本的启动 P90、掉帧率、ANR 率与崩溃率，按机型与页面切片，确认差异是否显著。用同一设备与编译模式跑 Macrobenchmark，排除环境波动。结合代码变更与 trace 差异定位具体环节。设置发布门禁与自动回滚阈值，避免回归扩大。单看平均值容易漏掉低端机或特定页面的退化。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "分析 ANR 时最应该优先查看？",
        options: [
          "崩溃堆栈的异常类型",
          "主线程状态与 traces 中的锁等待",
          "APK 的签名信息",
          "用户的应用使用时长",
        ],
        answer: 1,
        explanation: "ANR 是主线程长时间无响应，traces 能显示阻塞点与锁持有者。",
      },
      {
        q: "关于日志脱敏，正确的做法是？",
        options: [
          "先上传原始日志，后台再删除",
          "采集端按白名单过滤并哈希敏感字段",
          "只在上报失败时脱敏",
          "把用户 id 放在日志标题里方便检索",
        ],
        answer: 1,
        explanation: "敏感信息一旦离开设备就会扩散，必须在采集端完成脱敏。",
      },
      {
        q: "JankStats 相比只看平均帧率的优势是？",
        options: [
          "能提高帧率",
          "能识别具体掉帧与关联页面状态",
          "能替代崩溃采集",
          "只在 debug 构建有效",
        ],
        answer: 1,
        explanation: "平均帧率会掩盖瞬时卡顿，JankStats 提供逐帧 jank 与状态关联。",
      },
    ],
  },
];

export const ANDROID_APP_PLUS_CHECKS = {
  "fragment-lifecycle": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Fragment 从 CREATED 推进到 RESUMED，直接的驱动者是？",
      options: [
        "Fragment 自身按顺序调用生命周期回调",
        "FragmentManager 执行包含该 Fragment 的事务",
        "Activity 的 onResume 回调",
        "View 树的 attach 事件",
      ],
      answer: 1,
      explanation:
        "状态迁移由 FragmentStateManager 在事务执行时完成，回调是迁移的结果而不是原因；手动调用回调不会改变状态机。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Fragment 进入 back stack 后，下列描述正确的是？",
      options: [
        "View 保持附着，只是实例被冻结",
        "实例与 View 都被销毁",
        "View 被销毁，实例保留在 FragmentStore 中",
        "ViewModel 随 View 一起被清除",
      ],
      answer: 2,
      explanation:
        "返回栈条目只推进到 CREATED，视图被销毁而实例与 ViewModel 保留，pop 回来时重建视图。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "下面这个 Fragment 在进程恢复时最可能发生什么？",
      code: "class DetailFragment(private val id: String) :\n    Fragment(R.layout.fragment_detail)",
      options: [
        "系统自动把 id 注入构造函数",
        "抛 InstantiationException",
        "id 被自动序列化进 arguments",
        "Fragment 被静默跳过，页面空白",
      ],
      answer: 1,
      explanation:
        "默认 FragmentFactory 需要公开无参构造，构造参数不会进入 FragmentState；参数必须放进 arguments。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "childFragmentManager 与父管理器的关系，正确的是？",
      options: [
        "共享返回栈，子事务自动进入 Activity 栈",
        "共享同一个 ViewModelStore",
        "拥有独立返回栈与独立 ViewModelStore",
        "子 Fragment 销毁会清空父 Store",
      ],
      answer: 2,
      explanation:
        "子管理器是独立事务域，返回栈与 Store 都不共享；DialogFragment 必须挂在子管理器上避免重复恢复。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Fragment Result API 在什么时机把结果交付给接收方？",
      options: [
        "发送方调用 setFragmentResult 的同一帧",
        "接收方注册监听后立即交付",
        "双方都进入 STARTED 之后",
        "接收方 onDestroyView 之前",
      ],
      answer: 2,
      explanation:
        "FragmentManager 暂存结果，等双方进入 STARTED 再交付，因此旋转与重建不会丢结果；跨管理器则无效。",
    },
  ],
  "activity-state-restore": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "从 Android P 开始，onSaveInstanceState 的调用位置是？",
      options: [
        "onPause 之前",
        "onStop 之后",
        "onDestroy 之后",
        "与 onCreate 同时",
      ],
      answer: 1,
      explanation:
        "P 起保存移到 onStop 之后；它只适用于可能重建的场景，用户主动返回时不会调用。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "RecyclerView 的滚动位置能在旋转后恢复，关键条件是？",
      options: [
        "系统会保存所有 View 的状态",
        "View 有稳定 id 且 LayoutManager 实现了状态保存",
        "列表数据放在 ViewModel 中",
        "把 saveEnabled 设为 false",
      ],
      answer: 1,
      explanation:
        "系统按 id 遍历保存 View 状态，滚动位置由 LayoutManager 的 onSaveInstanceState 提供，两者缺一不可。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "SavedStateRegistry 的 consumeRestoredState 有什么特点？",
      options: [
        "可以重复读取多次",
        "只允许消费一次",
        "每次 onResume 都会重置",
        "只能由 ViewModel 调用",
      ],
      answer: 1,
      explanation:
        "恢复数据只允许消费一次，之后注册的 provider 参与下一轮保存；重复消费会导致状态被清空或读取不到。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "把长列表序列化后直接放进 Bundle，最可能抛出？",
      options: [
        "OutOfMemoryError",
        "TransactionTooLargeException",
        "IllegalStateException",
        "ClassCastException",
      ],
      answer: 1,
      explanation:
        "Bundle 走 Binder，事务缓冲区约 1MB 且进程内共享，大对象会导致事务失败；应只存 id 或路径。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "onRestoreInstanceState 的调用时机是？",
      options: [
        "onCreate 之前",
        "onStart 之后、onResume 之前",
        "onResume 之后",
        "onStop 时",
      ],
      answer: 1,
      explanation:
        "恢复在 onStart 之后、onResume 之前，此时 View 树已重建；只有存在保存状态时才会调用。",
    },
  ],
  "view-touch-dispatch": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "ViewGroup 的 dispatchTouchEvent 返回 false 表示？",
      options: [
        "事件已被当前 View 消费",
        "当前层未处理，父容器仍有机会处理",
        "事件被系统取消",
        "系统会重新做命中测试",
      ],
      answer: 1,
      explanation:
        "返回 false 表示未消费，责任链向上回退；返回 true 才会终止上传并建立后续事件归属。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "onInterceptTouchEvent 返回 true 之后，正在接收事件的子 View 会？",
      options: [
        "继续收到完整手势",
        "收到 ACTION_CANCEL，后续事件归父容器",
        "立即从视图树 detach",
        "收到一个新的 ACTION_DOWN",
      ],
      answer: 1,
      explanation:
        "拦截只对后续事件生效，系统补发 CANCEL 通知子 View 复位，不能撤回已下发的事件。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "ACTION_DOWN 没有任何 View 消费时，系统会？",
      options: [
        "继续下发后续 MOVE",
        "不再下发该手势的后续事件",
        "自动重发 DOWN",
        "转交给兄弟 View 重试",
      ],
      answer: 1,
      explanation:
        "DOWN 建立手势归属，无人消费则整条手势被放弃，这是点击失效与滑动冲突的常见根因。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "子 View 调用 requestDisallowInterceptTouchEvent(true) 的效果是？",
      options: [
        "阻止父容器 dispatchTouchEvent",
        "只让父容器跳过 onInterceptTouchEvent",
        "撤销已经发生的拦截",
        "阻止兄弟 View 接收事件",
      ],
      answer: 1,
      explanation:
        "它只影响拦截回调，不阻止父容器自己处理，也不能撤销已经发出的 CANCEL；需要成对释放。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "父容器中途夺走手势时，子 View 收到的通知是？",
      options: [
        "ACTION_UP",
        "ACTION_CANCEL",
        "ACTION_DOWN",
        "ACTION_OUTSIDE",
      ],
      answer: 1,
      explanation:
        "CANCEL 告知子 View 手势已不属于它，必须停止动画、清除按压态并释放速度追踪器。",
    },
  ],
  "window-insets-edge-to-edge": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "targetSdk 35 的应用，系统默认的窗口行为是？",
      options: [
        "系统自动留出状态栏与导航栏空间",
        "强制 edge-to-edge，内容绘制到系统栏下方",
        "只在手势导航下强制 edge-to-edge",
        "禁止内容绘制到导航栏区域",
      ],
      answer: 1,
      explanation:
        "Android 15 对 targetSdk 35 强制 edge-to-edge，应用必须自己读取并应用 insets。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "描述输入法占用区域的 inset 类型是？",
      options: [
        "systemBars",
        "ime",
        "displayCutout",
        "systemGestures",
      ],
      answer: 1,
      explanation:
        "ime 描述输入法高度与可见性，与 systemBars 不同；处理键盘不能只加系统栏 padding。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "上层 View 返回消费后的 insets，对子 View 的影响是？",
      options: [
        "子 View 收到更大的 insets",
        "子 View 收不到被消费类型的原始值",
        "系统会自动补发一次",
        "只影响绘制，不影响布局",
      ],
      answer: 1,
      explanation:
        "消费会截断该类型 insets 的向下传递，子 View 只能看到剩余部分，容易造成缺失或双倍留白。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "让内容跟随输入法平滑位移，正确做法是？",
      options: [
        "只监听 ime insets 的最终值",
        "用 WindowInsetsAnimationCompat 按进度插值",
        "开启 adjustResize 即可",
        "固定增加 300dp 底部 padding",
      ],
      answer: 1,
      explanation:
        "最终值在动画结束后才稳定，按进度更新才能同步；同时开启 adjustResize 会造成双倍位移。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "横屏刘海设备的安全区应该？",
      options: [
        "只看 top",
        "只看 left",
        "取 displayCutout 四边的最大值",
        "完全忽略 cutout",
      ],
      answer: 2,
      explanation:
        "横屏时刘海可能切到侧边，安全区要按当前方向取四边最大值，不能缓存竖屏数值。",
    },
  ],
  "viewmodel-savedstate": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "同一个 owner 下两次获取同类型 ViewModel，默认 key 相同时会？",
      options: [
        "创建两个独立实例",
        "复用 Store 中的同一个实例",
        "抛 IllegalArgumentException",
        "每次重建实例但共享状态",
      ],
      answer: 1,
      explanation:
        "默认 key 是类的 canonicalName，ViewModelStore 以 key 索引，因此同类型只会有一个实例。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "SavedStateHandle 的构造依赖来自哪里？",
      options: [
        "反射读取 Activity 的字段",
        "CreationExtras 中的 registry owner 与 defaultArgs",
        "Application 级静态单例",
        "Intent 直接作为构造函数参数",
      ],
      answer: 1,
      explanation:
        "SavedStateViewModelFactory 从 CreationExtras 取 SAVED_STATE_REGISTRY_OWNER_KEY 与 DEFAULT_ARGS_KEY，无需反射持有 Activity。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "SavedStateHandle 中设置的默认值，什么时候会生效？",
      options: [
        "每次创建 ViewModel 时",
        "没有恢复数据时",
        "每次进程死亡后",
        "永远不会生效",
      ],
      answer: 1,
      explanation:
        "有恢复数据时以恢复值为准，默认值只是缺失兜底；因此不能用默认值判断是否首次创建。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "onCleared 之后继续对 ViewModel 调用 launch，典型表现是？",
      options: [
        "协程正常启动",
        "状态继续更新",
        "协程不会执行，状态不更新",
        "ViewModel 自动重新创建",
      ],
      answer: 2,
      explanation:
        "onCleared 时 viewModelScope 已取消，后续 launch 不会运行；缓存 ViewModel 引用会造成点击无效。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "navGraphViewModels 的 owner 是？",
      options: [
        "Activity",
        "Fragment",
        "NavBackStackEntry",
        "Application",
      ],
      answer: 2,
      explanation:
        "导航作用域的 owner 是返回栈条目，条目弹出时触发清理，适合页面内多个 Fragment 共享。",
    },
  ],
  "hilt-di": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Hilt 在运行时如何提供依赖？",
      options: [
        "反射扫描所有注解",
        "调用编译期生成的组件与工厂",
        "通过 ServiceLoader 动态发现",
        "使用动态代理拦截构造",
      ],
      answer: 1,
      explanation:
        "依赖图在编译期生成，运行时只做查找与赋值，没有反射扫描，因此启动开销可预测。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于 Hilt 组件层级，正确的说法是？",
      options: [
        "父组件可以访问子组件绑定",
        "子组件可以访问父组件绑定",
        "父子组件互相可见",
        "组件之间完全隔离",
      ],
      answer: 1,
      explanation:
        "依赖方向只能由子向父，父组件不能依赖子组件；作用域不匹配会在编译期报错。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把 Activity 作用域的对象注入 SingletonComponent，Hilt 会？",
      options: [
        "编译期报作用域不匹配",
        "自动提升为单例",
        "运行时抛空指针",
        "静默创建新实例",
      ],
      answer: 0,
      explanation:
        "父组件不能依赖子组件绑定，作用域方向错误会被编译器拒绝；间接持有 ActivityContext 则不会被发现。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "同一类型需要两个不同配置的 OkHttpClient，最合适的做法是？",
      options: [
        "定义两个不同的类名",
        "用 Qualifier 区分绑定",
        "运行时用反射替换",
        "合并成一个客户端",
      ],
      answer: 1,
      explanation:
        "Qualifier 为同类型绑定提供身份，注入点按注解选择，比改类名或反射更清晰、可测试。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "测试中替换 Hilt 生产模块的常用方式是？",
      options: [
        "@TestInstallIn 替换模块",
        "只加 @HiltAndroidTest",
        "在构造函数里 new 假对象",
        "删除 @Inject 注解",
      ],
      answer: 0,
      explanation:
        "@TestInstallIn 以模块为粒度替换绑定，配合 HiltTestApplication 使用；替换范围由模块划分决定。",
    },
  ],
  "navigation-deeplink": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "NavDeepLink 匹配 URI 成功后，对参数做了什么？",
      options: [
        "保留原始字符串",
        "按目标声明的 NavType 转换",
        "全部忽略",
        "发送到服务端解析",
      ],
      answer: 1,
      explanation:
        "匹配后按参数类型转换，Int、枚举与自定义 NavType 都支持；转换失败会抛异常，外部输入要校验。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "隐式 deep link 没有合成返回栈，用户按返回键会？",
      options: [
        "回到应用首页",
        "直接退出应用",
        "重复打开当前页",
        "停留在空白页",
      ],
      answer: 1,
      explanation:
        "返回栈里只有目标页面，按返回自然退出；合成父页面后才有符合直觉的返回路径。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "目标页面位于另一个 Activity 时，构造返回栈应优先用？",
      options: [
        "NavDeepLinkBuilder",
        "TaskStackBuilder",
        "FragmentManager",
        "WorkManager",
      ],
      answer: 1,
      explanation:
        "TaskStackBuilder 按 parentActivity 链构造任务栈，适合跨 Activity 的入口；NavDeepLinkBuilder 面向导航图。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "deep link 参数用于页面跳转前，正确的处理是？",
      options: [
        "直接拼接到目标路径",
        "格式白名单与业务权限校验",
        "只校验 scheme 即可",
        "信任 host 所以无需校验",
      ],
      answer: 1,
      explanation:
        "外部 URI 可被任意构造，参数可能越界或指向他人资源；先校验格式与范围，再判断访问权限。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "类型安全路由能否替代 deep link 的参数校验？",
      options: [
        "能，编译期已经保证",
        "不能，外部入口仍是字符串 URI",
        "只在 debug 构建不能",
        "只对 Compose 不能",
      ],
      answer: 1,
      explanation:
        "类型安全只覆盖应用内调用，外部 URI 仍在运行时解析，业务范围与权限必须在解析后校验。",
    },
  ],
  "modularization-build": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "模块化最核心的收益是？",
      options: [
        "目录结构更整齐",
        "依赖方向约束与并行编译",
        "代码行数减少",
        "自动生成架构文档",
      ],
      answer: 1,
      explanation:
        "模块边界把可见性变成编译期约束，同时让互不依赖的模块并行构建；目录只是表象。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把 OkHttp 声明为 api 依赖，最直接的后果是？",
      options: [
        "编译速度变快",
        "依赖泄漏给消费者并破坏增量编译",
        "R8 自动移除它",
        "消费者完全不受影响",
      ],
      answer: 1,
      explanation:
        "api 会把依赖放进消费者的编译类路径，实现细节扩散，升级牵连面大，也削弱编译避免。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "convention plugin 的主要作用是？",
      options: [
        "运行时注入依赖",
        "集中管理构建配置",
        "替代 R8 混淆",
        "生成业务代码",
      ],
      answer: 1,
      explanation:
        "它把 compileSdk、插件与编译选项收敛到 build-logic，模块只声明差异，避免复制漂移。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "动态特性模块依赖 base 的 implementation 依赖，会？",
      options: [
        "正常编译与运行",
        "编译失败或运行时找不到类",
        "自动提升为 api",
        "只增加包体积",
      ],
      answer: 1,
      explanation:
        "implementation 不暴露给消费者，特性模块无法编译或运行；应通过 core 或 api 暴露接口。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "configuration cache 主要优化哪个阶段？",
      options: [
        "DEX 编译",
        "Gradle 配置阶段",
        "资源压缩",
        "应用运行时",
      ],
      answer: 1,
      explanation:
        "它复用配置阶段的结果，避免每次构建重新解析项目模型；执行阶段则依赖 build cache。",
    },
  ],
  "android-notifications": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "通知渠道已经创建后，应用再次用更高 importance 调用 createNotificationChannel，结果是？",
      options: [
        "重要性被提升",
        "重要性保持不变，最多更新名称与描述",
        "渠道被删除后重建",
        "抛出 SecurityException",
      ],
      answer: 1,
      explanation:
        "渠道行为由用户掌控，应用不能在创建后调高重要性；需要新行为只能新建渠道 id，但会增加设置页噪音。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "POST_NOTIFICATIONS 被拒绝后调用 notify，表现是？",
      options: [
        "抛出 SecurityException",
        "通知正常展示但没有声音",
        "不展示且通常不报错",
        "系统自动弹出权限申请",
      ],
      answer: 2,
      explanation:
        "系统静默丢弃，应用必须主动检查权限并降级，不能把调用成功当作已送达。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "Android 12 起创建 PendingIntent 时未声明可变性，会？",
      options: [
        "默认 immutable",
        "默认 mutable",
        "直接抛异常",
        "只打印警告",
      ],
      answer: 2,
      explanation:
        "必须显式指定 FLAG_IMMUTABLE 或 FLAG_MUTABLE，否则创建失败；默认应优先 immutable。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "前台服务启动后迟迟不调用 startForeground，系统会？",
      options: [
        "只延迟通知展示",
        "触发 ANR 或直接杀进程",
        "自动降级为普通服务",
        "仅在低内存时处理",
      ],
      answer: 1,
      explanation:
        "系统给前台化留的窗口很短，超时会视为滥用后台；应在服务启动早期完成 startForeground。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要让多条通知折叠成一组，summary 通知必须设置？",
      options: [
        "setGroupSummary 与相同 group key",
        "只设置 setGroup",
        "只设置 setSmallIcon",
        "只设置 setAutoCancel",
      ],
      answer: 0,
      explanation:
        "summary 需要 setGroupSummary 标记并与其子通知共享 group key，否则不会形成可折叠的分组。",
    },
  ],
  "android-location-sensors": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "只授予 ACCESS_COARSE_LOCATION 时请求高精度定位，结果是？",
      options: [
        "自动升级为精确位置",
        "仍只返回模糊位置",
        "抛出 SecurityException",
        "返回上一次的精确位置",
      ],
      answer: 1,
      explanation:
        "权限级别是上限，请求参数不能突破授权；结果会被模糊化，accuracy 半径明显偏大。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "申请后台定位权限的特点是？",
      options: [
        "可以与前台权限一起批量弹窗",
        "需要单独申请并说明用途",
        "安装时自动授予",
        "只需在 manifest 声明",
      ],
      answer: 1,
      explanation:
        "Android 10 起后台定位是独立权限，必须单独申请，商店还要求用途说明；批量申请会被拒绝。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "LocationRequest 的 setMinUpdateDistanceMeters 作用是？",
      options: [
        "限制两次回调之间的最小位移",
        "设置定位超时时间",
        "提高 GPS 精度",
        "限制地理围栏数量",
      ],
      answer: 0,
      explanation:
        "位移小于阈值时不回调，用于过滤静止抖动、降低功耗；它与最小间隔同时生效，取更严格者。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "SensorManager 的 samplingPeriodUs 参数含义是？",
      options: [
        "精确的采样频率",
        "请求上限，系统可能降频",
        "最低采样频率",
        "仅调试构建有效",
      ],
      answer: 1,
      explanation:
        "它只是请求值，系统会按功耗、其它应用与 Doze 调整；需要高采样时可用批处理减少唤醒。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "屏幕旋转后，加速度计的读数坐标系会？",
      options: [
        "随屏幕一起旋转",
        "保持设备坐标不变",
        "自动转换为世界坐标",
        "重置为原点",
      ],
      answer: 1,
      explanation:
        "传感器坐标跟随设备物理方向，与屏幕方向无关；计算屏幕方向要按 display rotation 做 remap。",
    },
  ],
  "android-audio-focus": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "收到 AUDIOFOCUS_LOSS 时，正确的处理是？",
      options: [
        "继续播放，忽略回调",
        "暂停并释放播放器",
        "只把音量降到一半",
        "切换到扬声器",
      ],
      answer: 1,
      explanation:
        "长期丢失意味着不应继续占用音频，应暂停并释放播放器，等用户重新操作再请求焦点。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "AudioAttributes 的 usage 主要影响什么？",
      options: [
        "文件编码格式",
        "路由、音量曲线与混音策略",
        "解码速度",
        "电池消耗",
      ],
      answer: 1,
      explanation:
        "usage 表达内容意图，系统据此决定路由与混音；用错会导致音量键控制错对象或通话被当媒体。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "收到 AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK 时，合适的反应是？",
      options: [
        "立即暂停并释放播放器",
        "降低音量继续播放，GAIN 时恢复",
        "完全忽略，保持原音量",
        "切换到外放",
      ],
      answer: 1,
      explanation:
        "CAN_DUCK 表示对方允许小声共存，降低音量是协议期望；当作 LOSS 会让音乐被短暂提示音完全打断。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "耳机拔出时，应用通常通过什么信号暂停播放？",
      options: [
        "AUDIOFOCUS_LOSS",
        "ACTION_AUDIO_BECOMING_NOISY 广播",
        "onPause 回调",
        "MediaSession 的 onStop",
      ],
      answer: 1,
      explanation:
        "耳机拔出改变路由而非焦点，系统用 becoming noisy 广播提示；该广播需动态注册并跟随生命周期。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "后台长时间播放音乐，最关键的配置是？",
      options: [
        "把音量调到最大",
        "使用 mediaPlayback 类型的前台服务",
        "关闭音频焦点请求",
        "只使用 MediaPlayer",
      ],
      answer: 1,
      explanation:
        "前台服务让进程保持活跃并展示播放通知，否则后台播放会被冻结或杀死；还需 MediaSession 支持系统控制。",
    },
  ],
  "android-sharing-intents": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "分享文件时使用 file:// URI，在 Android 7 以上会？",
      options: [
        "正常分享但速度较慢",
        "抛 FileUriExposedException",
        "自动转换为 content URI",
        "只在 debug 构建失败",
      ],
      answer: 1,
      explanation:
        "StrictMode 会拦截 file URI 暴露，必须使用 FileProvider 或 MediaStore 生成 content URI。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "只加 FLAG_GRANT_READ_URI_PERMISSION 而不设置 ClipData，可能造成？",
      options: [
        "URI 被永久公开",
        "部分接收方拿不到授权",
        "文件被自动压缩",
        "MIME 类型失效",
      ],
      answer: 1,
      explanation:
        "部分接收方只读 ClipData，未放入的 URI 不会获得授权传递；多文件时 ClipData 要包含全部条目。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "分享 Intent 的 MIME 类型主要决定？",
      options: [
        "文件大小上限",
        "候选应用与接收方解析方式",
        "URI 授权时长",
        "文件存储路径",
      ],
      answer: 1,
      explanation:
        "系统按 MIME 匹配可处理的 Activity，接收方也据此解码；类型与实际内容不符会导致解析失败。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "接收分享的 URI 后，最稳妥的处理是？",
      options: [
        "在主线程直接读取原图",
        "复制到应用私有目录并校验大小与类型",
        "把 URI 存进数据库长期使用",
        "用 WebView 直接打开",
      ],
      answer: 1,
      explanation:
        "临时授权可能失效，复制到私有目录并校验内容才能安全长期使用；读取时要捕获 SecurityException。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "分享面板中直享目标的排序最终由谁决定？",
      options: [
        "应用硬编码",
        "系统根据使用习惯与直享记录",
        "用户手动排序文件",
        "服务端接口返回",
      ],
      answer: 1,
      explanation:
        "应用只能通过 Sharing Shortcuts 提供候选，排序由系统结合使用频率决定，不能硬编码。",
    },
  ],
  "android-startup-optimization": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "冷启动过程中，ContentProvider 的初始化发生在什么位置？",
      options: [
        "Application.onCreate 之后",
        "Application.onCreate 之前",
        "首帧绘制之后",
        "Activity 的 onResume 时",
      ],
      answer: 1,
      explanation:
        "系统在 Application.onCreate 之前安装并初始化 provider，第三方 SDK 常借它自动初始化，形成隐性启动成本。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "App Startup 的主要作用是？",
      options: [
        "把初始化自动放到后台线程",
        "合并多个 Initializer 为一次 provider 调用",
        "替代 Application 类",
        "生成启动 DEX",
      ],
      answer: 1,
      explanation:
        "它用一个 provider 按依赖顺序执行多个 Initializer，减少重复的 provider 与类加载开销，但不负责异步。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "判断一个初始化是否必须放在启动期，合理的标准是？",
      options: [
        "代码越复杂越应前置",
        "没有它首帧会不会画错或不可用",
        "只要是第三方 SDK 就必须前置",
        "耗时越短越应前置",
      ],
      answer: 1,
      explanation:
        "启动期只保留首帧正确性所必需的初始化，其余延后到首次使用或空闲阶段，避免为无关功能付出成本。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "reportFullyDrawn 表示的里程碑是？",
      options: [
        "首帧已经上屏",
        "内容已经可用",
        "进程创建完成",
        "ANR 统计结束",
      ],
      answer: 1,
      explanation:
        "它由应用在内容真正可用时主动调用，比 Displayed 更接近用户感知；调用过早会自欺欺人。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "把耗时初始化直接丢到后台线程，主要风险是？",
      options: [
        "启动一定变快",
        "依赖竞态与首帧 CPU 争抢",
        "内存一定下降",
        "系统会自动合并任务",
      ],
      answer: 1,
      explanation:
        "异步不解决依赖顺序，还会与主线程抢 CPU；应先分类为删除、延迟、并行，再处理状态。",
    },
  ],
  "android-memory-leaks": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "内存泄漏的本质是？",
      options: [
        "Java 堆占用超过阈值",
        "对象生命周期结束后仍被 GC Root 强引用可达",
        "GC 频率过低",
        "应用申请的堆上限太小",
      ],
      answer: 1,
      explanation:
        "泄漏是可达性问题，不是绝对值问题；缓存与预加载会抬高占用，但能在压力下释放就不算泄漏。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "非静态 Handler 造成 Activity 泄漏的引用链是？",
      options: [
        "Handler 到 Looper 到 Thread",
        "MessageQueue 到 Message 到 Handler 到 Activity",
        "Activity 到 Handler 到 View",
        "Thread 到 Handler 到 Context",
      ],
      answer: 1,
      explanation:
        "延迟消息留在队列中，队列持有 Message，Message 持有 Handler，Handler 隐式持有外部 Activity。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "LeakCanary 最有诊断价值的输出是？",
      options: [
        "当前堆占用大小",
        "retained 对象与最短强引用链",
        "CPU 使用率",
        "页面帧率",
      ],
      answer: 1,
      explanation:
        "它指出哪个对象在销毁后仍可达，以及从 GC Root 到它的最短路径，比堆大小更能定位根因。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "onTrimMemory 的正确用途是？",
      options: [
        "修复已经发生的泄漏",
        "提示应用按内存压力释放缓存",
        "提高 Java 堆上限",
        "强制触发一次 GC",
      ],
      answer: 1,
      explanation:
        "它是降级信号，按级别释放图片与缓存能降低被杀概率，但不能修复引用链问题。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Android 8 之后，Bitmap 的像素数据主要分配在？",
      options: [
        "Java 堆",
        "native 堆",
        "磁盘缓存",
        "共享内存",
      ],
      answer: 1,
      explanation:
        "像素数据在 native 堆，Java 堆只保留对象与引用；因此 OOM 可能在 Java 堆看起来正常时发生。",
    },
  ],
  "android-baseline-profiles": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Baseline Profile 的核心作用是？",
      options: [
        "减小 APK 体积",
        "让热点方法更早以 AOT 机器码运行",
        "修复内存泄漏",
        "替代 R8 的混淆",
      ],
      answer: 1,
      explanation:
        "profile 为 ART 提供热点方法列表，安装或空闲时提前编译，减少首次运行的解释与 JIT 开销。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "生成 Baseline Profile 应基于什么路径？",
      options: [
        "单元测试覆盖的代码",
        "真实启动与交互路径",
        "静态分析的调用图",
        "代码行数最多的类",
      ],
      answer: 1,
      explanation:
        "Macrobenchmark 跑真实用户路径采集热点，单元测试覆盖的代码未必在线上执行，规则会失焦。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "R8 混淆后 profile 可能完全失效，原因是？",
      options: [
        "规则按类名与方法签名匹配",
        "profile 文件被压缩",
        "ART 不读取 release 包",
        "设备不支持 profile",
      ],
      answer: 0,
      explanation:
        "重命名后规则匹配不到方法，收益静默归零；应使用 release 变体或与 mapping 一致的配置生成。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "ProfileInstaller 安装 profile 后，首次启动通常？",
      options: [
        "立即获得完整收益",
        "尚未完成编译，收益不明显",
        "必然崩溃",
        "禁用 JIT 导致更慢",
      ],
      answer: 1,
      explanation:
        "写入与 AOT 在后台进行，首次启动往往来不及完成，第二次之后才明显；可用 cmd package compile 验证。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Startup Profile 与 Baseline Profile 的区别是？",
      options: [
        "两者完全相同",
        "Startup 只覆盖启动，Baseline 覆盖更广",
        "Startup 体积更大",
        "Baseline 不需要基准测试",
      ],
      answer: 1,
      explanation:
        "Startup Profile 是启动路径的子集，体积更小；Baseline 覆盖启动、滚动与交互，生成成本更高。",
    },
  ],
  "android-observability": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "移动端可观测性的三类核心信号是？",
      options: [
        "指标、日志、追踪",
        "崩溃、ANR、启动",
        "CPU、内存、网络",
        "埋点、报表、告警",
      ],
      answer: 0,
      explanation:
        "指标看规模与趋势，日志看具体事件，追踪看时间花在哪；崩溃与 ANR 是独立的特殊管线。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "分析一份 ANR traces 时，应优先查看？",
      options: [
        "崩溃异常的堆栈顶部",
        "主线程状态与锁等待",
        "APK 的签名信息",
        "用户的评分记录",
      ],
      answer: 1,
      explanation:
        "ANR 是主线程长时间无响应，traces 能显示阻塞点、锁持有者与 Binder 等待，顶部不一定是根因。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "量化卡顿应优先使用？",
      options: [
        "平均帧率一个指标",
        "JankStats 或 FrameMetrics 的逐帧数据",
        "应用启动耗时",
        "Java 堆占用",
      ],
      answer: 1,
      explanation:
        "平均值会掩盖瞬时卡顿，逐帧数据能给出 jank 帧、持续时间与关联页面状态。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "日志脱敏应该在哪个环节完成？",
      options: [
        "采集端写入前",
        "上传到服务端之后",
        "生成报表时",
        "用户投诉之后",
      ],
      answer: 0,
      explanation:
        "敏感信息一旦离开设备就会在缓存、第三方 SDK 与上报链路扩散，必须在采集端按白名单过滤。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "崩溃聚合最有价值的切片维度是？",
      options: [
        "只看总崩溃率",
        "版本、机型与页面",
        "只看堆栈首行",
        "只看发生时间",
      ],
      answer: 1,
      explanation:
        "按版本与机型切片能发现灰度回归与厂商特有问题，只看总量会被平均掉。",
    },
  ],
};
