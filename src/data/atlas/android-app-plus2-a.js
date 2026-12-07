// Native Atlas · Android 客户端工程（domainId: android-app）· 组件与状态进阶专题 A
// 六个专题：Fragment 返回栈、结果通信、转场动画、SavedStateRegistry、SavedStateHandle、自定义 View。
// 写法与 android-app.js、android-app-plus.js 一致：先讲机制与状态机，再讲取舍与失败模式，最后给可观测性与面试追问。
// 代码片段为示意，省略 import 与部分样板代码；全部使用普通字符串书写，避免模板字面量。

export const ANDROID_APP_PLUS2_A_TOPICS = [
  {
    id: "fragment-backstack",
    domainId: "android-app",
    module: "组件与状态",
    title: "Fragment 返回栈：事务、状态保存与重复入栈",
    subtitle: "返回栈不是浏览历史，而是一组可逆事务的状态账本。",
    minutes: 42,
    difficulty: 3,
    tags: ["FragmentManager", "返回栈", "事务", "状态保存", "重复入栈"],
    keyPoints: [
      "返回栈保存的是已执行事务的逆操作，pop 时反向执行而不是重建历史",
      "addToBackStack 只把事务登记为可逆，replace 仍被拆成 remove 与 add 执行",
      "入栈的 Fragment 实例存活但 View 被销毁，返回时重建 View 而 ViewModel 保留",
      "状态保存只覆盖已经执行的事务，在 onSaveInstanceState 之后提交会丢失或抛异常",
      "重复入栈多源于无幂等的导航入口与每次创建都提交事务，需要 tag 与栈深度治理",
    ],
    sections: [
      {
        type: "p",
        text: "许多团队把 Fragment 返回栈当成浏览历史：入栈压一层，返回弹一层。它实际保存的是一组事务的逆操作：add 的逆是 remove，replace 的逆是移除新内容并恢复旧内容，hide 的逆是 show。popBackStack 执行的是这些逆操作，而不是重新创建页面。理解这一点，才能解释为什么返回后 Fragment 还是同一个实例、为什么被 replace 的旧页面会重新走 onCreateView、为什么 hide 的页面返回时没有重新请求数据。返回栈是状态迁移的账本，不是页面实例的列表，把两者分开看，返回后数据丢失、页面重复入栈这些问题就有了统一解释。返回栈的深度也不等于用户看到的页面数，一个页面可能压入多个事务，一个事务也可能同时操作多个 Fragment，因此排查问题时应该打印事务名与栈深度，而不是只数页面个数。线上定位时把事务名、栈深度与当前 Fragment 的 tag 一起输出，比在回调里撒日志更快锁定是哪一次提交把栈推深了。",
      },
      {
        type: "h",
        text: "返回栈记录的是逆操作",
      },
      {
        type: "p",
        text: "一次提交在 FragmentManager 内部是一条 BackStackRecord，里面按顺序保存若干 Op。commit 只负责把它放进待执行队列，真正的执行发生在主线程的下一次调度；executePendingTransactions 会强制同步执行，便于测试与立刻读取状态。addToBackStack 给这条记录分配一个可空的名字并标记为可逆，随后返回键触发 popBackStack 时，管理器从栈顶找到最近的可逆记录，逐条执行预先算好的逆操作。因此 replace 并不是一个原子语义，它在执行时被拆成 remove 与 add，旧 Fragment 若没有再被引用就会销毁；而 detach 保留实例、销毁 View，attach 时只重建视图。把事务当成可逆的操作序列，而不是页面跳转的语法糖，才能预测返回时到底发生了什么。返回栈里记录的是操作，不是页面，因此同一个页面被压入两次就会产生两条记录，界面看起来一样，栈却已经深了一层。同一个事务里连续操作同一个 Fragment 时，中间的 Op 会被合并，只有最终状态触发回调，因此不能靠回调次数推断 Op 的数量。",
      },
      {
        type: "code",
        title: "提交可逆事务，并在需要时同步执行",
        language: "kotlin",
        code: "parentFragmentManager.commit {\n    replace(R.id.container, DetailFragment(), TAG_DETAIL)\n    addToBackStack(TAG_DETAIL)\n}\n\n// 需要立刻读取状态时，先把待执行事务跑完\nparentFragmentManager.executePendingTransactions()\nval current = parentFragmentManager.findFragmentByTag(TAG_DETAIL)",
      },
      {
        type: "h",
        text: "pop 回来时实例与视图谁还活着",
      },
      {
        type: "p",
        text: "入栈的 Fragment 会被推进到 CREATED：实例留在 FragmentStore 中，View 被销毁，binding 必须置空。返回时 FragmentStateManager 重新创建 View，依次走 onCreateView、onViewCreated、onStart、onResume，而 onCreate 与 ViewModel 不会重来。这个次数差异解释了两类现象：依赖 View 的初始化可以执行多次，依赖 ViewModel 的加载只执行一次。popBackStack 是异步的，popBackStackImmediate 同步执行并立即回调 OnBackStackChangedListener；在监听器里再次提交事务容易造成递归。动画播放期间事务并未结束，Fragment 可能停在中间状态，此时读取 isVisible 并不可靠。正确做法是把 View 相关的注册与反注册成对放在 onViewCreated 与 onDestroyView，把数据加载放在 ViewModel 的 init 或可重复调用的刷新入口，让返回路径与首次进入路径共用同一套状态来源，而不是依赖某个只执行一次的回调。如果 View 的创建依赖网络数据，返回时不要重新发起请求，而应让 ViewModel 暴露可重放的 UI 状态；如果返回后必须刷新，把刷新动作明确放在 onResume 并做去重，避免每次返回都重复请求。区分重建视图与重新加载数据，是返回路径稳定的前提。",
      },
      {
        type: "table",
        headers: ["事务操作", "逆操作", "返回后的表现"],
        rows: [
          ["add", "remove", "新页面移除，旧页面回到前台"],
          ["replace", "移除新内容并恢复旧内容", "旧页面重建 View，实例可能已销毁"],
          ["hide", "show", "页面重新可见，View 未重建"],
          ["detach", "attach", "实例保留，View 重新创建"],
          ["addToBackStack(name)", "popBackStack(name)", "按名字回退到该事务之前"],
        ],
      },
      {
        type: "h",
        text: "状态保存只覆盖已经执行的事务",
      },
      {
        type: "p",
        text: "返回栈的状态会随 Activity 的 saved state 一起写入 Bundle，进程重建后由 FragmentManager 还原事务顺序。但保存只覆盖已经执行的记录：在 onSaveInstanceState 之后 commit 会抛 IllegalStateException，因为新事务无法进入已经序列化的 Bundle，恢复后界面与状态会不一致。commitAllowingStateLoss 只是跳过检查，代价是这次导航可能在重建后消失，因此它只适合可丢弃的界面变化，不能当作消除崩溃的开关。commitNow 同步执行且不允许加入返回栈，适合需要立刻读取 Fragment 的场景。真正要修的是调用时机：把导航收敛到 STARTED 之后，或在入口处检查 isStateSaved，而不是在异步回调里赌系统还没保存。另一个常被忽略的点是保存的粒度：只有入栈的事务才会被记录，临时的 hide 与 show 若没有入栈，恢复后不会自动还原，界面会回到事务执行前的状态。保存的 Bundle 也有大小上限，返回栈里每个 Fragment 的 saved state 都会累加，长列表与图片路径不应当塞进 Fragment 的 onSaveInstanceState，否则旋转时可能直接抛 TransactionTooLargeException。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "commit 只是入队，不是执行",
        text: "commit 之后立刻 findFragmentByTag 可能拿到 null，需要 executePendingTransactions 或改用 commitNow；在状态已保存后提交会抛异常，这是保护而不是障碍。",
      },
      {
        type: "h",
        text: "重复入栈与返回栈治理",
      },
      {
        type: "p",
        text: "重复入栈通常来自三个地方：每次 onViewCreated 都提交一次事务、点击没有防抖导致连续提交、Navigation 与手动 FragmentTransaction 混用。前两者可以用 tag 查找配合 isAdded 判断，或者把导航收敛到单一入口；混用则要明确谁是返回栈的拥有者，NavController 管理的 destination 不应再被手动事务修改。治理返回栈还要给它设上限：用 popUpTo 清理中间页，用 launchSingleTop 避免重复目的地，用断言测试检查栈深度。返回栈不是越深越好，它应该复述用户的任务路径，而不是记录每一次点击。线上可以埋点采集栈深度与事务名，当某个入口的深度持续增长时，多半是幂等判断缺失，而不是用户操作过于频繁。一个可操作的验收方式是：从冷启动开始连续点击同一入口十次，观察栈深度是否稳定在一层；再做一次旋转与一次后台回收，确认返回路径仍然只回退一层。把返回栈当作需要监控的资源，而不是自然增长的副作用，栈深度稳定，返回行为才可预测。",
      },
    ],
    interview: [
      {
        q: "为什么 replace 之后返回，旧 Fragment 会重新走 onCreateView？",
        a: "replace 在入栈时把旧 Fragment 的 View 销毁，实例只被推进到 CREATED 并留在 FragmentStore 中。pop 时执行逆操作，FragmentStateManager 为它重新创建 View，因此 onCreateView 与 onViewCreated 会再次执行，而 onCreate 与 ViewModel 不会。这要求所有 View 引用在 onDestroyView 中断开，数据加载放在可重复执行的位置。",
        level: "高频",
      },
      {
        q: "addToBackStack 到底保存了什么？",
        a: "它把当前事务登记为可逆记录，并分配一个可空的名字；记录里保存的是 Op 列表及其逆操作，不是页面实例或 View 快照。返回时管理器执行逆操作，实例与 View 是否存活取决于具体操作：hide 保留 View，detach 销毁 View，replace 可能销毁实例。因此返回栈的深度是事务数，不是页面数。",
        level: "高频",
      },
      {
        q: "返回栈中的 Fragment 为什么还能保留 ViewModel？",
        a: "ViewModel 存在 Fragment 的 ViewModelStore 里，作用域跟随 Fragment 实例而不是 View。入栈只销毁 View，实例仍在 FragmentStore 中，ViewModelStore 也随之保留；只有实例真正销毁时才会 onCleared。这也意味着不能在 ViewModel 里持有 View 或 binding，否则返回栈里的实例会一直拖住已销毁的视图树。",
        level: "进阶",
      },
      {
        q: "commit、commitNow 与 commitAllowingStateLoss 的差别是什么？",
        a: "commit 异步入队，可加入返回栈；commitNow 同步执行，不能加入返回栈；commitAllowingStateLoss 跳过状态已保存的检查，事务可能在重建后消失。选择标准是调用方是否需要在当前调用栈立刻看到结果，以及这次界面变化是否可以丢弃。把 commitAllowingStateLoss 当常规手段，会把状态丢失变成静默行为。",
        level: "进阶",
      },
      {
        q: "进程重建时 FragmentManager 如何还原返回栈？",
        a: "Activity 的 saved state 里保存了 FragmentManagerState，包含活动 Fragment 的 FragmentState、返回栈中的 BackStackRecordState 以及各 Fragment 自己的 saved state。重建时先恢复 FragmentStore，再按记录顺序重建实例与事务，最后回投 View 状态与 SavedStateHandle。未被管理器接管的 Fragment、普通字段与 View 引用都不在恢复范围内。",
        level: "系统",
      },
      {
        q: "如何诊断返回栈重复入栈？",
        a: "先打印 FragmentManager 的栈深度与每条事务的名字，确认重复的是事务还是页面实例；再检查导航入口是否在 onViewCreated、点击回调或结果回调里重复提交；最后核对 Navigation 与手动事务是否混用。修复通常是给入口加幂等判断、用 tag 查找已有实例、用 launchSingleTop 与 popUpTo 收敛路径，并补一条重建后栈深度的断言测试。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "popBackStack 真正执行的是什么？",
        options: [
          "重新创建返回栈中所有页面",
          "按栈顶顺序执行事务预先记录的逆操作",
          "把 Activity 的 saved state 重新应用一遍",
          "销毁当前页面并恢复到应用启动页",
        ],
        answer: 1,
        explanation: "返回栈保存的是事务及其逆操作，pop 时反向执行这些操作，实例与 View 是否重建取决于操作类型。",
      },
      {
        q: "一个 Fragment 被 replace 且加入返回栈后，它的状态通常停在？",
        options: [
          "RESUMED，实例与 View 都保留",
          "CREATED，实例保留而 View 已销毁",
          "DESTROYED，实例与 View 都被回收",
          "INITIALIZING，等待重新 attach",
        ],
        answer: 1,
        explanation: "入栈条目只推进到 CREATED，View 被销毁，实例留在 FragmentStore 中以便返回时复用。",
      },
      {
        q: "commit 之后立刻调用 findFragmentByTag 返回 null，最可能的原因是？",
        options: [
          "tag 只能在 add 时使用",
          "commit 只是入队，事务尚未执行",
          "Fragment 还没有 attach 到 Activity",
          "findFragmentByTag 只能查找已入栈的 Fragment",
        ],
        answer: 1,
        explanation: "commit 把事务排到主线程下一次调度，需要 executePendingTransactions 或 commitNow 才能立刻读到执行结果。",
      },
    ],
  },
  {
    id: "fragment-result",
    domainId: "android-app",
    module: "组件与状态",
    title: "Fragment 结果通信：Result API、Activity Result 与一次性事件",
    subtitle: "结果不是回调，而是一条有地址、有交付时机的消息。",
    minutes: 38,
    difficulty: 2,
    tags: ["Fragment Result", "Activity Result", "一次性事件", "导航回传"],
    keyPoints: [
      "setFragmentResult 按 requestKey 定向投递，双方进入 STARTED 后才交付",
      "结果的作用域是 FragmentManager，父管理器与 childFragmentManager 互不相通",
      "接收方必须先注册，否则结果暂存到注册并到达 STARTED 的那一刻",
      "结果是一次性事件，重建后未消费的结果会再次交付，需要去重或转成带 id 的事件",
      "跨 Activity 必须用 Activity Result API，且注册要发生在 STARTED 之前",
    ],
    sections: [
      {
        type: "p",
        text: "Fragment 之间的结果回传长期靠接口回调：发送方持有接收方引用，重建后引用可能指向旧实例，回调时机也无从保证。Fragment Result API 把这件事变成一条带地址的消息：发送方 setFragmentResult(requestKey, bundle)，接收方用同一个 key 注册监听，FragmentManager 负责暂存与交付。它解决的不是怎么传数据，而是传给谁、什么时候交、重建后还算不算数。与之并列的是 Activity Result API，负责跨 Activity 的请求与返回。两者都要求调用方想清楚结果的生命周期：结果是一次性事件，不是可观察状态；结果可能因为进程死亡而消失，真正需要持久化的内容仍要落库。把结果通道与状态容器混为一谈，是重复导航与状态回退的常见起点。结果通道只承诺一次交付，不承诺历史与顺序：同一个 key 发送两次只会留下最后一次，接收方也无法区分是哪一次写入。需要顺序与历史时，应该用状态流或数据库，而不是给 Result API 加队列。",
      },
      {
        type: "h",
        text: "Result API 的投递模型",
      },
      {
        type: "p",
        text: "FragmentManager 为每个返回栈条目维护结果暂存区。发送时若接收方已经注册且双方都进入 STARTED，结果立即交付；否则先按 key 存起来，等接收方注册并到达 STARTED 再交付。key 是唯一地址，同一个 key 的后一次写入会覆盖前一次，因此不要把多个不同语义的结果塞进同一个 key。作用域是 FragmentManager：父管理器与 childFragmentManager 各有一套暂存区，子 Fragment 发给父 Fragment 的结果必须走父管理器，反之亦然。跨 Activity 或跨任务没有共享的管理器，Result API 直接失效。理解暂存区的位置，就能判断结果为什么会丢：不是系统没送到，而是发送与接收根本不在同一个域里。结果也不会跨进程存活，进程被回收后暂存区随之消失，恢复时不能指望它还在。嵌套 Fragment 时尤其容易绕错：子 Fragment 用 parentFragmentManager 发送，父 Fragment 也必须用同一个管理器注册；若父 Fragment 用 childFragmentManager 注册，结果会留在另一个暂存区里，表现为完全没有回调。",
      },
      {
        type: "code",
        title: "发送方写 key，接收方绑定 viewLifecycleOwner",
        language: "kotlin",
        code: "// 子 Fragment：发送结果\nbinding.confirm.setOnClickListener {\n    setFragmentResult(KEY_FILTER, bundleOf(EXTRA_CITY to selectedCity))\n    parentFragmentManager.popBackStack()\n}\n\n// 父 Fragment：在 onViewCreated 注册，随 View 生命周期解除\nsetFragmentResultListener(KEY_FILTER, viewLifecycleOwner) { _, bundle ->\n    viewModel.applyFilter(bundle.getString(EXTRA_CITY))\n}",
      },
      {
        type: "h",
        text: "生命周期与一次性语义",
      },
      {
        type: "p",
        text: "结果交付依赖双方状态，因此接收方必须尽早注册。常见错误是在点击打开下一页时才注册，此时发送方可能已经 set 完并 pop 回来，结果留在暂存区，直到下一次注册才被消费，表现为第二次才生效。注册应放在 onViewCreated 并绑定 viewLifecycleOwner，View 销毁时自动解除，避免重复注册导致同一结果触发多次。结果是一次性事件：旋转后 Fragment 重建并重新注册，暂存区里未消费的结果会再次交付，如果接收方直接执行导航，就会出现重复跳转。正确做法是消费后立刻清理语义，或在 ViewModel 中把结果转成带 id 的事件，由接收方去重。把结果当状态观察，会得到相反的行为：状态需要重放，事件不应该重放。判断一个回传实现是否可靠，可以看它在旋转与进程重建后是否只生效一次。监听器在 View 销毁后仍被管理器持有，是另一个隐蔽的泄漏点；绑定 viewLifecycleOwner 能解决大部分场景，自定义 View 或第三方组件则需要显式移除监听。",
      },
      {
        type: "table",
        headers: ["方式", "作用域", "交付时机", "主要风险"],
        rows: [
          ["Fragment Result", "同一 FragmentManager", "双方 STARTED 后", "key 冲突、重复消费"],
          ["共享 ViewModel", "ViewModelStore 作用域", "订阅即得当前值", "作用域过大导致串页"],
          ["Activity Result", "Activity 或 Fragment 注册点", "返回时回调", "注册晚于 STARTED 抛异常"],
          ["接口回调", "调用方持有引用", "调用即执行", "重建后指向旧实例"],
          ["导航 SavedStateHandle", "NavBackStackEntry", "恢复时回投", "只适合小数据"],
        ],
      },
      {
        type: "h",
        text: "跨 Activity 与跨导航图",
      },
      {
        type: "p",
        text: "跨 Activity 必须用 Activity Result API。registerForActivityResult 要在 STARTED 之前完成，通常写成字段初始化或 onCreate 中注册；在点击回调里注册会抛 IllegalStateException，因为注册表已经冻结。launch 之后结果通过 callback 回到注册点，配置变更时注册关系由系统恢复。跨导航图回传则有两种做法：共享父 entry 的 ViewModel，或用 NavController 的 previousBackStackEntry.savedStateHandle 写值。后者的作用域是目标 entry，出栈即失效。若结果是持久业务数据，例如订单创建成功，应该写数据库并由列表页观察，而不是依赖一次性的界面回传。选型的分界线是：结果只影响当前界面，用 Result API；影响多个页面或需要跨进程恢复，用数据层。判断标准不是 API 新旧，而是数据需要活多久。Activity Result 的 contract 要选对：启动 Activity 与申请权限的回调类型不同，用错会在运行时报类型转换异常；跨进程返回的 Intent 也要控制大小，避免在 Binder 事务里塞大图。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "结果不是状态",
        text: "Result API 不保证结果在进程死亡后仍然存在，也不会为新的观察者重放历史。需要恢复的内容写入 SavedStateHandle 或数据库，结果通道只负责通知。",
      },
      {
        type: "h",
        text: "选型与失败模式",
      },
      {
        type: "p",
        text: "选型可以按三个问题走：消费者是否与生产者共享 FragmentManager，结果是否只消费一次，失败后能否重算。三者都偏向界面内短程通信时，Result API 最轻；需要跨页面共享时用 ViewModel；需要跨进程或跨版本时落库。失败模式集中在 key 与时机：key 用魔法字符串容易在重构后静默失配，应集中定义常量；接收方注册晚于发送会延迟交付；在 onDestroyView 之后仍持有监听会泄漏；同一个 key 注册两次会让一次发送触发两次回调。测试时用 FragmentScenario 驱动重建，断言结果只被消费一次，比人工点按更可靠。把结果通道当成消息总线是另一种过度设计，它没有跨进程能力，也没有持久化保证，只适合同一管理器内的短程通知。线上可以用结果交付次数与导航次数做对比，两者长期不等就说明存在重复消费或延迟消费；把 key 与调用点写进日志，定位会比只看到页面重复打开快得多。",
      },
    ],
    interview: [
      {
        q: "setFragmentResult 之后，结果在什么条件下才会交付？",
        a: "结果按 requestKey 写入当前 FragmentManager 的暂存区。接收方已注册且双方都进入 STARTED 时立即交付；否则暂存到接收方注册并到达 STARTED。交付不是广播，key 决定唯一的接收方，同一 key 的后写入覆盖前一次。因此发送前不必知道接收方是否已经存在，但必须保证双方在同一个管理器域内。",
        level: "高频",
      },
      {
        q: "为什么接收方应该在 onViewCreated 就注册监听？",
        a: "注册得越晚，结果在暂存区停留越久，容易出现第一次不回传、第二次才生效的错觉。onViewCreated 早于用户交互，且可以绑定 viewLifecycleOwner，View 销毁时自动解除注册，既不会漏掉结果，也不会在后台持有回调。若在点击打开下一页时才注册，发送方可能已经写完结果并返回。",
        level: "高频",
      },
      {
        q: "旋转后结果回调再次触发导航，如何治理？",
        a: "未消费的结果会随 FragmentManager 状态恢复并重新交付，而回调里直接 navigate 就会重复执行。治理方式有两种：消费后立刻用同一 key 写入空结果或标记已处理；或把结果转成带自增 id 的事件，在 ViewModel 中记录已消费 id，重复交付直接丢弃。核心是把结果当事件而不是状态，事件必须有去重手段。",
        level: "进阶",
      },
      {
        q: "Fragment Result 与共享 ViewModel 该如何选择？",
        a: "Result 适合一次性的短程通知，比如选择地址后回传 id，生产者不需要知道消费者是谁；共享 ViewModel 适合多个页面持续观察同一份状态，作用域由 ViewModelStore 决定。Result 不持久、不重放、不跨 Activity；共享 ViewModel 能重放但容易把作用域放大。选择时先问这份数据需要活多久、被几个页面观察，再决定用消息还是状态。",
        level: "进阶",
      },
      {
        q: "FragmentManager 的结果暂存区在重建时如何处理？",
        a: "暂存区属于 FragmentManager 的状态，会随 Activity 的 saved state 一起保存与恢复，因此未消费的结果能在旋转后继续交付。但进程死亡后只有 saved state 中的部分能恢复，且结果本身必须在 Bundle 可承载范围内；跨进程或跨版本不保证。也正因为会恢复，消费方必须做去重，否则同一个结果会在每次重建后重新触发。",
        level: "系统",
      },
      {
        q: "跨 Activity 回传为什么不能用 Fragment Result，正确做法是什么？",
        a: "Fragment Result 的暂存区挂在某个 FragmentManager 上，两个 Activity 各自拥有独立的管理器，没有共享的投递通道，因此结果无法跨过去。正确做法是 Activity Result API：在 STARTED 之前 registerForActivityResult，launch 后由系统在返回时回调，配置变更时注册关系自动恢复。跨进程或跨任务的数据应落到持久层，再由目标页面读取。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "发送方 setFragmentResult 时接收方尚未注册，结果会怎样？",
        options: [
          "立即丢弃，发送方会收到异常",
          "暂存在 FragmentManager，等接收方注册并 STARTED 后交付",
          "写入 SharedPreferences，下次启动再读取",
          "广播给当前所有 Fragment，谁先注册谁消费",
        ],
        answer: 1,
        explanation: "结果按 key 暂存，注册与状态满足后交付；它不是广播，也不会自动持久化。",
      },
      {
        q: "旋转后确认页被重复打开，最可能的原因是？",
        options: [
          "FragmentManager 在旋转时复制了返回栈",
          "未消费的结果随重建再次交付，而回调直接执行了导航",
          "Activity Result 的注册表在旋转时被清空",
          "ViewModel 在旋转时被销毁并重新创建",
        ],
        answer: 1,
        explanation: "结果会随管理器状态恢复并重新交付，导航回调缺少去重就会重复执行。",
      },
      {
        q: "关于 Activity Result API 的注册时机，正确的是？",
        options: [
          "必须在点击事件里注册，才能拿到最新结果",
          "必须在 STARTED 之前注册，之后注册会抛异常",
          "可以在任意时刻注册，系统会自动补发结果",
          "只能在 Application 中注册一次",
        ],
        answer: 1,
        explanation: "注册表在 STARTED 之后冻结，晚注册会抛 IllegalStateException；应在字段初始化或 onCreate 中完成。",
      },
    ],
  },
  {
    id: "fragment-animation",
    domainId: "android-app",
    module: "组件与状态",
    title: "Fragment 转场动画：事务动画、共享元素与预测性返回",
    subtitle: "动画属于事务，不属于 Fragment；先保证状态正确，再谈时长曲线。",
    minutes: 40,
    difficulty: 3,
    tags: ["事务动画", "共享元素", "Transition", "预测性返回"],
    keyPoints: [
      "setCustomAnimations 的四个资源绑定在事务上，pop 使用返回时的进入与退出",
      "动画载体是 View，事务在动画结束前不会完成，中途提交新事务会打乱顺序",
      "共享元素要求 transitionName 稳定且双方已布局，延迟转场用于等待数据",
      "预测性返回要求动画可中断、可回滚，旧 onBackPressed 拿不到手势进度",
      "转场卡顿主要来自首帧布局与图片解码，而不是插值器本身",
    ],
    sections: [
      {
        type: "p",
        text: "Fragment 转场动画容易被当成装饰：给事务加上 setCustomAnimations，页面就能滑入滑出。真正决定体验的是动画与事务状态机的配合。动画作用在 Fragment 的 View 上，事务在动画结束前不会真正完成，Fragment 可能停在中间状态；共享元素要求两个页面都已完成布局，否则系统找不到目标 View；预测性返回把手势进度映射成动画进度，要求动画可中断、可回滚。把这些放在一起看，动画不是独立的图层，而是事务生命周期的一部分。先保证状态与返回栈正确，再调时长和曲线，顺序反了就会得到好看但会错乱的页面。动画的输入是事务，输出是用户对空间关系的理解，两者必须一致。需要区分窗口转场与 Fragment 事务动画：前者由系统在 Activity 或 Dialog 之间绘制，后者只作用于容器内的 View，两者叠加会让动画时长翻倍。把转场当成一次可测试的状态迁移，而不是一段不可观测的视觉效果，才能定位卡顿与错位。",
      },
      {
        type: "h",
        text: "事务动画的执行栈",
      },
      {
        type: "p",
        text: "setCustomAnimations 接收四个资源：进入、退出、返回时进入、返回时退出。它们绑定在这条事务上，随事务一起入栈，pop 时使用后两个。若只传两个，返回动画会复用进入与退出，方向常常是反的。动画的载体是 View，不是 Fragment，所以 View 被销毁后动画也会终止；在动画进行中提交新事务，前一个事务的动画可能被跳过，页面直接跳到终态。setTransitions 使用 Transition 框架，适合共享元素与更复杂的属性动画，但要求双方 View 在同一个 ViewGroup 层级中。多个事务连续提交时，系统会合并执行，动画只对最终可见的 View 生效。理解执行栈的顺序，才能解释为什么快速连点后动画会丢一段。动画资源本身也会影响返回体验，退出动画与进入动画时长不一致时，页面会明显顿一下。setTransition 与 setCustomAnimations 不要同时使用，两套机制会各自驱动一次属性变化，表现为动画重影；需要监听结束时，用 Transition 的 listener 或 FragmentLifecycleCallbacks，而不要在动画资源里写业务逻辑。",
      },
      {
        type: "code",
        title: "四个方向资源成对提供，事务与动画一起入栈",
        language: "kotlin",
        code: "parentFragmentManager.commit {\n    setCustomAnimations(\n        R.anim.slide_in_right,\n        R.anim.fade_out,\n        R.anim.fade_in,\n        R.anim.slide_out_right,\n    )\n    replace(R.id.container, DetailFragment())\n    addToBackStack(TAG_DETAIL)\n}",
      },
      {
        type: "h",
        text: "共享元素与延迟转场",
      },
      {
        type: "p",
        text: "共享元素依赖 transitionName 把两个页面里的 View 配对。名称必须在重建后保持稳定，用列表项 id 拼出来比用位置可靠；双方都要在事务提交前完成布局，列表页还要等图片加载，否则共享元素动画会退化成淡入。延迟转场解决的就是这个等待：在 onCreateView 中 postponeEnterTransition，数据与布局就绪后调用 startPostponedEnterTransition，系统才真正开始动画。代价是超时与异常路径必须兜底，忘记调用会让页面一直停在透明状态。RecyclerView 中的共享元素还要处理复用：滚动后 View 被复用给别的条目，transitionName 必须跟着数据更新，否则动画会飞向错误的卡片。共享元素的数量也要克制，同时飞入多个视图会让用户失去视觉焦点。返回时的共享元素还需要设置 sharedElementReturnTransition，否则回退会退化成普通淡出；如果目标页面在返回前已经销毁，过渡会直接取消，用户看到的是瞬间切换。通常只保留一张主图与标题，其余内容用淡入配合。",
      },
      {
        type: "table",
        headers: ["场景", "推荐方式", "关键约束"],
        rows: [
          ["页面整体左右滑入", "setCustomAnimations", "四个方向资源成对提供"],
          ["卡片放大到详情", "共享元素 Transition", "transitionName 稳定且已布局"],
          ["等待网络图片", "postponeEnterTransition", "就绪或超时后必须启动"],
          ["手势预测性返回", "OnBackInvokedDispatcher", "动画进度可中断回滚"],
          ["列表内局部变化", "ItemAnimator", "不要与事务动画混用"],
        ],
      },
      {
        type: "h",
        text: "预测性返回与手势",
      },
      {
        type: "p",
        text: "Android 13 起，系统返回手势支持预测性返回：用户在滑动过程中就能看到上一个页面的预览，松手才真正返回。应用要接入 OnBackInvokedDispatcher，或在 Compose 中用 PredictiveBackHandler，把进度回调映射到自定义动画。这要求动画可以随时中断并回滚：手指滑到一半又收回，页面必须回到原状，不能留下半透明或错位的 View。旧的 onBackPressed 重写无法提供进度，只能拿到最终的返回事件。迁移时先确认 manifest 开启相应开关，再逐页替换；对无法预测的页面保留默认行为，比强行做一半动画更安全。返回手势与页面内滑动冲突时，要让内层控件先声明消费方向，避免外层提前接管。接入后要分别测试完成、取消与跨页面连续返回三种手势结束方式；取消路径最容易漏测，因为它不会触发 onBackPressed，只回调进度归零。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "动画期间不要提交新事务",
        text: "事务未完成时 Fragment 处于中间状态，再入队会改变执行顺序，轻则动画跳帧，重则返回栈与界面不一致。把新导航排到动画结束回调之后。",
      },
      {
        type: "h",
        text: "性能与可访问性",
      },
      {
        type: "p",
        text: "转场卡顿大多不是插值器的问题，而是首帧成本：新页面在动画开始前要完成布局与图片解码，主线程被占满，动画自然掉帧。优化方向是减少首帧工作量，把非关键视图延迟到动画结束后再绑定，避免在 onCreateView 里做 IO。动画时长控制在两百到三百毫秒，超过会让用户觉得慢；系统开启移除动画时，应尊重设置直接切换。可访问性方面，动画不能是唯一的信息载体，页面标题与焦点顺序要在转场后正确更新。测试要覆盖快速连点、旋转中断、返回手势取消三种路径，它们比正常播放更容易暴露状态问题。动画结束回调里再提交后续事务，是避免竞态的基本纪律。如果页面本身有长列表，转场期间不要触发数据刷新，否则列表会在动画中重新布局，产生跳动。把首帧渲染压到一帧预算内，比调整动画曲线更能提升主观流畅度。",
      },
    ],
    interview: [
      {
        q: "setCustomAnimations 的四个参数分别在什么时候使用？",
        a: "四个参数依次是进入动画、退出动画、返回时被恢复页面的进入动画、返回时被移除页面的退出动画。前两个在前进入栈时使用，后两个在 pop 时使用。只传两个会让返回复用前两个，方向常常相反。把它们与事务绑定，而不是与 Fragment 绑定，是因为同一个 Fragment 可能被不同事务以不同方向打开。",
        level: "高频",
      },
      {
        q: "共享元素动画不生效，通常要排查什么？",
        a: "先确认双方 View 的 transitionName 完全一致且在重建后不漂移；再确认目标 View 在动画开始时已经完成布局，列表项可能需要延迟转场；最后确认两个页面在同一个窗口层级中，Dialog 与独立 Window 无法直接共享。RecyclerView 中还要检查 item 复用后名称是否更新，否则动画会飞向被复用的其他条目。",
        level: "高频",
      },
      {
        q: "postponeEnterTransition 的原理与风险是什么？",
        a: "它把转场的开始时机推迟到应用显式调用 startPostponedEnterTransition，用于等待图片解码或数据绑定，避免共享元素在目标 View 尚未布局时启动。风险是异常路径忘记启动，页面会保持透明；系统也有超时保护，但超时后动画效果会退化。正确做法是同时设置超时兜底，并在 onDestroyView 中清理未完成的等待。",
        level: "进阶",
      },
      {
        q: "预测性返回对页面动画提出了哪些额外要求？",
        a: "动画必须由手势进度驱动，能够随手指前进与后退，并在取消时完整回滚；页面不能依赖一次性执行的 onBackPressed，而要注册 OnBackInvokedCallback 或使用 PredictiveBackHandler。对于内部有横向滑动的页面，还要处理手势竞争，明确哪一层消费返回进度。无法做到可回滚的页面应保留系统默认动画。",
        level: "进阶",
      },
      {
        q: "事务动画与 Fragment 状态机如何相互影响？",
        a: "动画是事务执行的一部分，Fragment 在动画期间可能停在中间状态，isVisible、isResumed 等判断都不稳定；新事务入队会改变执行顺序，甚至让前一个动画被跳过。系统通过 postponement 与 transition 协调 View 的可见性，但不会替应用处理竞态。因此导航应串行化，动画结束回调里再提交下一步操作。",
        level: "系统",
      },
      {
        q: "转场掉帧应该怎么定位？",
        a: "先用性能面板区分是主线程超时还是渲染线程超时：主线程多半是布局、图片解码或 IO，渲染线程则看过度绘制与离屏渲染。再检查新页面首帧创建了多少 View、是否在 onCreateView 里同步读图，以及是否使用了会触发离屏层的裁剪。最后用宏基准测试覆盖冷启动与快速连点，确认优化没有把成本转移到返回路径。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "使用四个参数的 setCustomAnimations 后，pop 时使用哪两个？",
        options: [
          "进入与退出",
          "返回时进入与返回时退出",
          "随机复用前两个",
          "只有退出动画生效",
        ],
        answer: 1,
        explanation: "第三、四个参数专门用于 pop：被恢复页面的进入动画与被移除页面的退出动画。",
      },
      {
        q: "共享元素动画退化成淡入，最可能的原因是？",
        options: [
          "事务没有 addToBackStack",
          "transitionName 不一致或目标 View 尚未完成布局",
          "动画时长超过三百毫秒",
          "宿主 Activity 使用了 singleTask",
        ],
        answer: 1,
        explanation: "共享元素依赖名称配对与布局完成，任一条件不满足都会退化为普通转场。",
      },
      {
        q: "预测性返回与旧返回 API 的关键差别是？",
        options: [
          "旧 API 不支持 Fragment",
          "预测性返回能提供手势进度并允许中断回滚",
          "预测性返回只能在 Compose 中使用",
          "旧 API 无法处理物理返回键",
        ],
        answer: 1,
        explanation: "预测性返回把进度暴露给应用，要求动画随进度变化并可取消；旧 API 只提供最终事件。",
      },
    ],
  },
  {
    id: "state-registry",
    domainId: "android-app",
    module: "组件与状态",
    title: "SavedStateRegistry：把状态保存拆成可组合的片段",
    subtitle: "谁生产状态，谁负责恢复；注册表只是把契约串起来。",
    minutes: 41,
    difficulty: 3,
    tags: ["SavedStateRegistry", "SavedStateProvider", "Bundle", "状态恢复"],
    keyPoints: [
      "SavedStateRegistry 由 owner 持有，恢复发生在 onCreate 之前，保存发生在 onSaveInstanceState",
      "provider 按 key 注册，保存时各自的 Bundle 合并，key 冲突会静默覆盖",
      "注册必须早于恢复，consumeRestoredStateForKey 只能消费一次",
      "状态最终走 Binder，整个 Bundle 约 1MB，只适合放小数据与索引",
      "ViewModel 通过 SavedStateHandle 接入同一套注册表机制",
    ],
    sections: [
      {
        type: "p",
        text: "页面状态越来越多以后，onSaveInstanceState 会变成一个巨大的方法：输入框、滚动位置、筛选条件、播放进度全塞进同一个 Bundle。SavedStateRegistry 把这些职责拆开：每个组件注册自己的 provider，保存时各写各的 Bundle，恢复时各取各的 key。Activity 与 Fragment 通过 SavedStateRegistryOwner 暴露注册表，ViewModel 通过 SavedStateHandle 接入同一套机制。它的价值不是多了一个 API，而是把谁生产状态、谁负责恢复变成显式契约，让第三方组件也能参与保存，而不必让宿主知道内部细节。契约清晰之后，状态丢失的排查也有了固定入口：先看 provider 有没有注册，再看 key 有没有被消费。在没有注册表之前，第三方控件只能要求宿主在 onSaveInstanceState 里手动调用它的保存方法，漏掉一次就丢状态。注册表把这种口头约定变成接口，组件自己声明 key 与序列化方式，宿主只负责在正确时机转发。它也解释了为什么同一个页面里不同模块的恢复顺序可能不同：合并后的 Bundle 按 key 读取，谁先 consume 谁先恢复。",
      },
      {
        type: "h",
        text: "注册表的生命周期",
      },
      {
        type: "p",
        text: "SavedStateRegistry 由 owner 持有，伴随 owner 的创建与销毁。恢复发生在 onCreate 之前：performRestore 把 saved state 中的 registry Bundle 解出来，供各 provider 读取；保存发生在 onSaveInstanceState，performSave 遍历所有已注册的 provider，把各自的 Bundle 合并成一个整体。注册表与 Lifecycle 绑定，owner 进入 DESTROYED 后不再接受注册。这个时序决定了两条规则：provider 必须在恢复之前注册，否则拿不到本次状态；在保存之后再注册的 provider 不会出现在本次 Bundle 中。Activity 的 super.onCreate 内部完成了恢复，因此子类在 onCreate 里读 savedInstanceState 时，registry 已经可用。把注册放在构造函数或 onCreate 的最前面，是最稳妥的做法。performRestore 只负责把 Bundle 交给注册表，真正的恢复动作仍由各组件自己执行，因此注册表不会替你做类型校验。owner 销毁时，registry 会调用清理逻辑并拒绝新注册；如果组件在 onDestroy 之后仍持有引用，注册会静默失败。把注册与注销成对放在生命周期回调里，可以避免状态在页面退出后仍被写入。恢复顺序还会影响依赖关系：如果 A 模块依赖 B 模块恢复后的值，就应该在 consume 之后自行编排，而不是假设 Bundle 的遍历顺序。",
      },
      {
        type: "code",
        title: "自定义 provider：注册、消费与恢复",
        language: "kotlin",
        code: "class DraftStateProvider(\n    private val readDraft: () -> String,\n) : SavedStateRegistry.SavedStateProvider {\n    override fun saveState(): Bundle = bundleOf(KEY_DRAFT to readDraft())\n}\n\noverride fun onCreate(savedInstanceState: Bundle?) {\n    super.onCreate(savedInstanceState)\n    savedStateRegistry.registerSavedStateProvider(KEY_PROVIDER, provider)\n    val restored = savedStateRegistry.consumeRestoredStateForKey(KEY_PROVIDER)\n    restored?.getString(KEY_DRAFT)?.let(::restoreDraft)\n}",
      },
      {
        type: "h",
        text: "provider 的注册与合并",
      },
      {
        type: "p",
        text: "每个 provider 用一个字符串 key 注册，保存时它的 Bundle 被放进外层 Bundle 的同名位置。key 冲突时后注册的会覆盖先注册的，而且不会有任何警告，因此 key 要带组件前缀。恢复时用 consumeRestoredStateForKey 取出并消费，重复消费返回 null，这个设计是为了避免两个组件读到同一份状态后各自恢复。provider 的 saveState 在主线程执行，不能做 IO，也不能抛异常，否则整个保存流程失败。注销用 unregisterSavedStateProvider，通常在 owner 销毁时自动完成。合并后的 Bundle 会随 ActivityRecord 走 Binder，因此每个 provider 都应该只写必要字段。注册表本身不关心业务语义，它只保证在正确的时间调用正确的生产者。key 的命名建议采用模块名加字段名的形式，例如 player_position，而不是 position，这样两个模块都保存位置时也不会互相覆盖。provider 的 saveState 应保持纯函数式，只读当前快照，不修改业务状态；在保存过程中触发状态变更，会让写入的 Bundle 与界面不一致。provider 抛异常会中断整个 performSave，系统不会回滚已经写入的部分，因此每个 provider 都应该自己兜住异常。",
      },
      {
        type: "table",
        headers: ["组件", "状态入口", "恢复时机", "容量约束"],
        rows: [
          ["View", "onSaveInstanceState", "View 树恢复时", "按 id 保存，小数据"],
          ["Activity", "onSaveInstanceState", "onStart 之后", "整个 Bundle 约 1MB"],
          ["Fragment", "onSaveInstanceState", "onCreate 之后", "随 FragmentState"],
          ["ViewModel", "SavedStateHandle", "ViewModel 创建时", "Bundle 可承载类型"],
          ["第三方组件", "SavedStateProvider", "registry 恢复时", "需自行控制大小"],
        ],
      },
      {
        type: "h",
        text: "与 ViewModel、Navigation 的协作",
      },
      {
        type: "p",
        text: "SavedStateHandle 不是独立存在的，它由 SavedStateViewModelFactory 在创建 ViewModel 时从 registry 取出 Bundle 并包装。因此 ViewModel 能拿到恢复状态的前提是：它通过 by viewModels() 或 hiltViewModel() 正常创建，且 owner 的 registry 已经完成恢复。Navigation 的每个 NavBackStackEntry 都实现了 SavedStateRegistryOwner，作用域是 destination：A 页面的 Handle 不会自动出现在 B 页面，pop 之后 entry 销毁，状态也随之消失。这也是为什么导航参数会预置进目标页面的 Handle，而返回结果需要显式写回 previousBackStackEntry。把作用域想清楚，就不会出现在 B 页面读不到 A 草稿这类问题。Navigation 的 entry 在返回栈中存活时，它的 registry 也一直存在，因此被压入栈的页面仍能保存状态；pop 之后 entry 销毁，registry 与 Handle 一起失效。不要在全局单例里缓存某个 entry 的 Handle，否则页面退出后仍会写入一个已经没人读取的 Bundle。需要跨页面共享的状态应该提升到 Activity 的 ViewModel 或数据层。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "注册晚于恢复",
        text: "在 onCreate 之后才注册 provider，本次恢复已经结束，consume 只会返回 null。需要恢复的组件应在初始化阶段完成注册，或由 owner 在构造时统一注册。",
      },
      {
        type: "h",
        text: "容量、兼容与失败模式",
      },
      {
        type: "p",
        text: "保存的 Bundle 最终要跨进程传输，整个事务缓冲区约 1MB，超出会抛 TransactionTooLargeException，表现为返回桌面或旋转时崩溃。控制大小的办法是只存 id 与轻量字段，列表、图片、长文本一律落盘。自定义 Parcelable 要注意版本兼容：新版本增加字段后，旧版本恢复可能得到默认值，删除字段则可能反序列化失败，因此类名与字段语义要稳定，必要时用版本号分支。测试时开启不保留活动，覆盖首次创建、恢复、二次保存三条路径，并断言 provider 的 key 没有冲突。状态保存是契约，不是尽力而为的缓存，契约破坏得越晚，线上表现越随机。另一个常见失败是把 Parcelable 的类移动到不同包，反序列化时找不到类会直接崩溃；重命名或拆分字段前要先做兼容层。保存的数据越少，升级时需要维护的兼容分支就越少，这也是只存 id 的另一个好处。如果状态确实需要更大的容量，就应该换用文件或数据库，而不是拆分 key 绕过限制。",
      },
    ],
    interview: [
      {
        q: "SavedStateRegistry 的恢复与保存分别发生在什么时机？",
        a: "恢复发生在 onCreate 之前，performRestore 从 saved state 中解出 registry Bundle，供 provider 读取；保存发生在 onSaveInstanceState，performSave 遍历 provider 并合并结果。Activity 的 super.onCreate 内部完成恢复，因此子类在 onCreate 里可以读到。注册必须早于恢复，否则本次拿不到状态；保存之后注册的 provider 也不会进入本次 Bundle。",
        level: "高频",
      },
      {
        q: "provider 注册得太晚会发生什么？",
        a: "恢复阶段已经结束，consumeRestoredStateForKey 返回 null，页面看起来像首次启动，用户状态丢失。更隐蔽的是保存阶段：晚注册的 provider 仍可能参与下一次保存，导致第一次恢复失败、第二次却正常。修复方式是在 owner 初始化阶段统一注册，或把注册放进组件的构造过程，避免依赖用户操作触发。",
        level: "高频",
      },
      {
        q: "多个 provider 使用同一个 key 会怎样？",
        a: "保存时后注册的 provider 会覆盖先注册的同名 Bundle，恢复时两个组件都去 consume 同一个 key，先消费的拿到数据，后消费的得到 null。整个过程没有异常与日志，表现为某个模块的状态时好时坏。key 应带模块前缀并在常量中集中定义，测试时可以对保存后的 Bundle 做 key 唯一性断言。",
        level: "进阶",
      },
      {
        q: "SavedStateHandle 与 SavedStateRegistry 是什么关系？",
        a: "SavedStateHandle 是 registry 之上的 ViewModel 适配层。SavedStateViewModelFactory 在创建 ViewModel 时从 registry 取出属于该 owner 的 Bundle，按 key 切分并包装成 Handle；写入 Handle 的值在保存时回到 registry，恢复时再被回投。因此 Handle 的容量与序列化约束和 Bundle 完全一致，registry 的注册时机也决定了 Handle 能否拿到状态。",
        level: "进阶",
      },
      {
        q: "Activity 的 saved state 是如何走到 registry 的？",
        a: "系统在 onSaveInstanceState 调用 Activity 的 performSaveInstanceState，Activity 把 SavedStateRegistry 的 performSave 结果写入自己的 Bundle；进程重建时 performCreate 先取出该 Bundle，再调用 registry 的 performRestore。Fragment 与 NavBackStackEntry 各自实现 owner，走同一套协议。因此状态在进程间只以 Bundle 形式存在，任何无法序列化的对象都会在这一步失败。",
        level: "系统",
      },
      {
        q: "如何定位与治理 TransactionTooLargeException？",
        a: "先抓崩溃堆栈确认是哪个保存路径，再在保存前后统计 Bundle 的序列化大小，定位是哪个 provider 或 View 写入了大对象。治理原则是只存索引：列表存 id、图片存路径、长文本落库，恢复时异步读回。还要检查返回栈中多个 Fragment 的 saved state 累加，以及 Intent extras 是否重复携带大图。修复后开启不保留活动做回归。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "SavedStateRegistry 的恢复通常发生在？",
        options: [
          "onResume 之后",
          "onCreate 之前，由 super.onCreate 内部触发",
          "onSaveInstanceState 时",
          "只有进程死亡后才会恢复",
        ],
        answer: 1,
        explanation: "performRestore 在 onCreate 之前完成，子类在 onCreate 里即可读取恢复后的状态。",
      },
      {
        q: "对同一个 key 调用两次 consumeRestoredStateForKey，第二次返回？",
        options: [
          "同一份 Bundle",
          "空 Bundle 而不是 null",
          "null，因为状态已被消费",
          "抛 IllegalStateException",
        ],
        answer: 2,
        explanation: "consume 的语义是一次性读取，重复消费返回 null，避免两个组件各自恢复同一份状态。",
      },
      {
        q: "下列哪类数据最适合放进 SavedStateRegistry？",
        options: [
          "封面 Bitmap",
          "聊天记录全文",
          "当前筛选条件与列表锚点",
          "下载中的视频文件",
        ],
        answer: 2,
        explanation: "registry 最终写入 Bundle 并跨进程传输，只适合小体积的恢复索引，大对象应落盘。",
      },
    ],
  },
  {
    id: "savedstate-handle",
    domainId: "android-app",
    module: "组件与状态",
    title: "SavedStateHandle：ViewModel 的可恢复状态容器",
    subtitle: "Handle 不是数据库，它只负责让页面在进程重建后重新开口说话。",
    minutes: 37,
    difficulty: 2,
    tags: ["SavedStateHandle", "ViewModel", "进程死亡", "StateFlow"],
    keyPoints: [
      "SavedStateHandle 由 SavedStateViewModelFactory 从 owner 的 registry 取出 Bundle 后创建",
      "getStateFlow 提供可观察状态，写入相同值不重复发射，默认值只在 key 缺失时生效",
      "支持类型与 Bundle 一致，集合与自定义类型要转换后再存",
      "导航参数会被预置进目标 entry 的 Handle，作用域随 NavBackStackEntry 销毁",
      "一次性事件不要只放 Handle，恢复会重放最后一次值，需要事件 id 去重",
    ],
    sections: [
      {
        type: "p",
        text: "SavedStateHandle 是 ViewModel 的可恢复状态容器：它看起来像 Map，写入的值会在进程重建后回来，读取时可以暴露成 StateFlow 或 LiveData。它解决的是 ViewModel 与系统 saved state 之间的断层：普通字段能扛住配置变更，却扛不住进程死亡。但 Handle 不是数据库，也不是缓存，它最终仍被序列化进 Bundle，受 Binder 容量限制，只适合保存页面恢复所需的最小上下文，例如 id、步骤、筛选条件与草稿游标。把它用对的关键，是区分重建后必须立刻呈现的状态与可以重新请求的数据。用它存列表与图片，会把一次进程恢复变成一次昂贵的序列化。另一个常见误解是把它当成 ViewModel 的构造参数装饰：没有进程死亡时它在内存里就是一个普通 Map，配置变更时甚至不会被重新读取。只有真正走完保存与恢复，Handle 的价值才会体现，因此测试要覆盖进程被回收的路径，而不是只旋转屏幕。",
      },
      {
        type: "h",
        text: "Handle 的创建与绑定",
      },
      {
        type: "p",
        text: "SavedStateHandle 由 SavedStateViewModelFactory 创建。工厂从 owner 的 SavedStateRegistry 取出 Bundle，再按 key 前缀切出属于该 ViewModel 的部分，包装成 Handle 传给构造函数。使用 by viewModels() 时，默认工厂就是它；使用 Hilt 时，Hilt 会注入带 SavedStateHandle 的 ViewModel，底层仍是同一机制。因此构造函数注入 Handle 的 ViewModel 不能再用无参工厂手动 new，否则要么拿不到恢复数据，要么在运行时报缺少构造参数。Navigation 场景下，工厂还会把 destination 的 arguments 预置进 Handle，这也是 NavArgs 能与 ViewModel 协作的原因。理解创建链路，才能解释为什么我的 Handle 里没有值：多半是 owner 或工厂不对。创建链路里还有一个容易忽略的细节：同一个 owner 下的多个 ViewModel 共用一份 registry Bundle，但工厂会用各自的 key 切分，所以两个 ViewModel 都声明 city 也不会互相覆盖。若用自定义 Factory 手动构造 ViewModel，必须自己调用 createSavedStateHandle，否则注入的 Handle 是空的。工厂的 key 还决定了保存时写入的前缀，因此同一个 ViewModel 在不同 owner 下恢复出的 Handle 内容可能不同，调试时不要拿两个页面的 Handle 直接对比。",
      },
      {
        type: "code",
        title: "用 getStateFlow 暴露状态，写入即回投",
        language: "kotlin",
        code: "class FilterViewModel(\n    private val handle: SavedStateHandle,\n) : ViewModel() {\n    val city: StateFlow<String> = handle.getStateFlow(KEY_CITY, DEFAULT_CITY)\n\n    fun select(city: String) {\n        handle[KEY_CITY] = city\n    }\n\n    private companion object {\n        const val KEY_CITY = \"city\"\n        const val DEFAULT_CITY = \"all\"\n    }\n}",
      },
      {
        type: "h",
        text: "读写、观察与类型约束",
      },
      {
        type: "p",
        text: "Handle 提供 get、set、contains、remove，以及 getStateFlow、getLiveData 两种观察方式。getStateFlow 需要默认值，写入相同值时不会重复发射；getLiveData 适合传统 View 层。支持的类型与 Bundle 一致：基本类型、String、Parcelable、Serializable、Bundle 以及它们的数组，集合要转成 ArrayList 或数组再存。直接存自定义集合会在运行时报类型错误，而不是编译期报错，因此写完后要用进程死亡场景验证。Handle 的写入是同步的，但保存到 Bundle 发生在 onSaveInstanceState，因此频繁写入不会立刻产生 IO，却会增加最终序列化的大小。观察者应在 viewLifecycleOwner 的作用域内收集，避免 View 销毁后仍在更新界面。默认值只在 key 不存在时生效，空字符串与 null 是不同状态。对可空类型要特别小心：get 返回 null 既可能是没有 key，也可能是显式存了 null，两者在恢复后的行为不同。需要区分时用 contains 判断，或用一个不可能出现在业务里的哨兵值。观察者与写入者分离，也能减少恢复阶段的竞态。如果写入发生在保存之后，这部分状态不会被本次恢复带上，下一次重建才会见到；需要强一致的字段应在 onSaveInstanceState 之前落定。",
      },
      {
        type: "table",
        headers: ["数据", "适合放入 Handle", "替代方案"],
        rows: [
          ["页面 id、步骤、筛选条件", "适合", "无"],
          ["草稿正文、长文本", "不适合", "数据库或文件"],
          ["图片、Bitmap", "不适合", "磁盘缓存加路径"],
          ["一次性提示", "谨慎", "事件通道并去重"],
          ["跨页面共享数据", "不适合", "共享 ViewModel 或数据层"],
        ],
      },
      {
        type: "h",
        text: "导航参数与作用域",
      },
      {
        type: "p",
        text: "Navigation 会把目标 destination 的 arguments 放进目标 entry 的 Handle，因此在 ViewModel 里可以直接读到 navArgs，而不必在 Fragment 与 ViewModel 之间手工传参。作用域是 NavBackStackEntry：A 的 Handle 与 B 的 Handle 相互隔离，pop 之后 entry 被销毁，Handle 也随之失效。若要把结果回传给上一页，可以写 previousBackStackEntry.savedStateHandle，但更推荐由数据层统一持有状态，避免页面之间形成隐式依赖。同一个 destination 被压入两次时会有两个 entry、两个 Handle，这也是返回后筛选条件串了的常见原因。判断作用域是否用对，可以问：这个状态应该跟页面实例走，还是跟业务实体走。如果 ViewModel 同时被 Activity 与 Fragment 共享，Handle 的 owner 取决于创建时使用的 store：用 activityViewModels 就绑定 Activity 的 registry，用 fragment 的 store 就跟随 Fragment。共享范围越大，Bundle 中的状态越难被及时清理，因此共享 ViewModel 只应保存真正的页面级状态，而不是每个列表项的临时数据。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "Handle 不是缓存",
        text: "进程还活着时 Handle 只是一个内存 Map，进程死亡后只剩 Bundle 里的小数据。把网络结果整包塞进去，既浪费序列化时间，也可能触发 TransactionTooLargeException。",
      },
      {
        type: "h",
        text: "边界与测试",
      },
      {
        type: "p",
        text: "Handle 最大的边界是进程死亡与版本升级。测试时可以用 SavedStateHandle 直接构造 ViewModel 做单元测试，验证默认值、写入与恢复；再用 adb 触发不保留活动，验证真实链路。注意默认值只在 key 不存在时生效，空字符串与 null 是不同状态，UI 要能区分未选择与选择了空值。一次性事件不要只放 Handle，因为恢复会重放最后一次值，可能导致重复弹窗；应结合事件 id 去重。版本升级后字段语义变化时，保留旧 key 并做迁移，比直接改名安全。Handle 用得克制，页面恢复才会可预测。发布前可以用一个简单的矩阵验收：首次进入、旋转、后台回收、升级安装、深链直达五种路径，每种都检查默认值、恢复值与清空行为。Handle 用得好不好，最终体现在用户从最近任务回来时，页面是否还停在他离开的地方。单元测试可以断言保存后的 Bundle 大小，避免某次提交悄悄把列表塞回 Handle。",
      },
    ],
    interview: [
      {
        q: "SavedStateHandle 是谁创建的，数据从哪里来？",
        a: "由 SavedStateViewModelFactory 在创建 ViewModel 时创建。工厂从 owner 的 SavedStateRegistry 取出恢复后的 Bundle，按该 ViewModel 的 key 切出一部分，包装成 Handle 注入构造函数。因此 Handle 不是全局容器，它的内容与 owner 的一次具体恢复绑定。手动用无参工厂创建 ViewModel 会绕开这条链路，自然拿不到恢复数据。",
        level: "高频",
      },
      {
        q: "getStateFlow 与 getLiveData 有什么区别，默认值何时生效？",
        a: "getStateFlow 返回 StateFlow，需要显式默认值，相同值重复写入不会发射，适合与协程和 Compose 配合；getLiveData 返回 LiveData，适合传统 View 层。默认值只在 key 不存在时使用，恢复出来的 null 与空字符串不会触发默认值。因此 UI 要能区分未选择、选择了空值、以及没有恢复数据三种情况。",
        level: "高频",
      },
      {
        q: "为什么不能把集合或大对象直接放进 Handle？",
        a: "Handle 最终写入 Bundle，跨进程时受 Binder 事务缓冲区限制，大约 1MB；集合与自定义类型还需要满足 Bundle 支持的类型或实现 Parcelable，否则运行时报类型错误。大对象会拖慢保存与恢复，甚至抛 TransactionTooLargeException。正确做法是只存 id 与轻量字段，列表内容由仓库按 id 重新查询，图片存路径或缓存 key。",
        level: "进阶",
      },
      {
        q: "导航参数是如何进入目标页面 Handle 的？",
        a: "Navigation 在创建 NavBackStackEntry 时把 destination 的 arguments 放进它的 SavedStateHandle，SavedStateViewModelFactory 再从 entry 的 registry 中取出并注入 ViewModel。因此 ViewModel 能直接读到 navArgs。作用域是 entry：同 destination 的两次入栈会得到两个独立 Handle，pop 后随 entry 销毁，不能用来做跨页面共享。",
        level: "进阶",
      },
      {
        q: "进程死亡后 Handle 的恢复链路是怎样的？",
        a: "保存时 ViewModel 的 Handle 把值写回 registry 的 Bundle，随 Activity 的 saved state 交给 system_server；进程重建时 Activity 先恢复 registry，SavedStateViewModelFactory 再用恢复的 Bundle 创建 Handle 与 ViewModel。整个过程要求类型可序列化且 size 可控。配置变更不经过这条链路，ViewModel 实例被直接保留，因此两种场景要分别测试。",
        level: "系统",
      },
      {
        q: "如何测试 Handle 的恢复行为？",
        a: "单元测试里直接构造 SavedStateHandle 注入 ViewModel，覆盖默认值、写入、覆盖写与缺失 key；集成测试用 adb 或开发者选项开启不保留活动，走真实的保存与恢复。还要覆盖版本升级后的字段迁移与 null 语义。断言点包括恢复后的值、StateFlow 的发射次数、以及保存 Bundle 的大小是否在预算内。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "SavedStateHandle 中的数据最终被写到哪里？",
        options: [
          "Application 级单例",
          "owner 的 SavedStateRegistry 所管理的 Bundle",
          "独立的 SQLite 数据库",
          "SharedPreferences 文件",
        ],
        answer: 1,
        explanation: "Handle 是 registry 之上的一层封装，值最终进入 Bundle，因此受序列化与大小限制。",
      },
      {
        q: "向 getStateFlow 返回的流写入与当前相同的值，会发生什么？",
        options: [
          "流会重复发射一次",
          "不会重复发射，StateFlow 会去重",
          "抛出 IllegalArgumentException",
          "值被丢弃且不再接受新值",
        ],
        answer: 1,
        explanation: "StateFlow 对相同值做去重，只有值真正变化时才发射。",
      },
      {
        q: "下列哪项最适合放进 SavedStateHandle？",
        options: [
          "用户头像 Bitmap",
          "当前筛选条件与页码",
          "聊天记录全文",
          "下载中的安装包",
        ],
        answer: 1,
        explanation: "Handle 适合轻量恢复索引；大对象应落盘或由数据层重新获取。",
      },
    ],
  },
  {
    id: "custom-view",
    domainId: "android-app",
    module: "组件与状态",
    title: "自定义 View：测量、绘制、触摸与性能边界",
    subtitle: "难点不在画得出来，而在约束下画对、在复用中不抖。",
    minutes: 43,
    difficulty: 3,
    tags: ["自定义 View", "onMeasure", "onDraw", "事件分发", "性能"],
    keyPoints: [
      "onMeasure 必须处理 EXACTLY、AT_MOST、UNSPECIFIED 三种约束并调用 setMeasuredDimension",
      "onDraw 每帧执行，禁止分配对象，画笔与路径要提前复用",
      "DOWN 返回 false 会失去后续事件，被父容器拦截时必须处理 ACTION_CANCEL",
      "自定义属性用 TypedArray 读取并在 finally 中回收，构造重载要覆盖 XML 与代码创建",
      "上线前检查状态保存、无障碍、RTL 与绘制性能，而不只是视觉效果",
    ],
    sections: [
      {
        type: "p",
        text: "自定义 View 常被当成绘制练习：重写 onDraw，画几条线、几个圆，效果就出来了。真正难的是在父容器的约束下正确测量、在频繁重绘时不分配对象、在触摸竞争中明确事件归属。一个自定义 View 上线后的问题，很少是画得不对，更多是 wrap_content 时被压扁、滑动时按钮点不动、列表滚动掉帧。这些问题分别对应测量契约、事件分发与绘制性能三条主线。把这三条主线跑通，再谈自定义属性、状态保存与无障碍，才算具备可维护的实现。自定义 View 是一个长期被复用的组件，任何在 onDraw 里的临时分配都会被放大成线上卡顿。很多实现只在小数据量的演示里跑得通，一旦放进 RecyclerView 或嵌套滚动容器，测量次数、触摸竞争与重绘频率都会成倍增加，问题才集中暴露。写自定义 View 之前先明确它要被谁测量、被谁滚动、在哪些状态下重绘，比先写 onDraw 更重要。",
      },
      {
        type: "h",
        text: "测量与布局契约",
      },
      {
        type: "p",
        text: "onMeasure 收到的是父容器给出的约束，不是建议尺寸。EXACTLY 表示必须采用给定大小，AT_MOST 表示不能超过，UNSPECIFIED 表示没有限制。自定义 View 必须处理三种模式，并在最后调用 setMeasuredDimension；只处理 EXACTLY 会让 wrap_content 退化成占满父容器，完全不调用则会在布局阶段抛异常。内容尺寸要加上 padding，resolveSize 可以按约束裁剪期望值。onSizeChanged 适合做与尺寸相关的预计算，例如列数、路径、渐变；在 onMeasure 里做这些计算可能被多次调用浪费。requestLayout 会触发重新测量，invalidate 只触发重绘，两者不要混用。测量阶段不要读取网络或数据库，布局可能在一帧内被多次请求。测量缓存要谨慎：内容不变时可以复用上次结果，但字体缩放、语言切换与 padding 变化都会让缓存失效，因此缓存 key 要覆盖这些输入。wrap_content 的期望尺寸应由内容决定，而不是由当前父容器的宽度倒推，否则同一个 View 在不同容器里会得到不同大小。",
      },
      {
        type: "code",
        title: "按约束收敛期望尺寸，并保留 padding",
        language: "kotlin",
        code: "override fun onMeasure(widthSpec: Int, heightSpec: Int) {\n    val desiredW = paddingLeft + contentWidth() + paddingRight\n    val desiredH = paddingTop + contentHeight() + paddingBottom\n    setMeasuredDimension(\n        resolveSize(desiredW, widthSpec),\n        resolveSize(desiredH, heightSpec),\n    )\n}",
      },
      {
        type: "h",
        text: "绘制与对象分配",
      },
      {
        type: "p",
        text: "onDraw 每帧都可能执行，里面 new Paint、new Path、字符串拼接都会产生垃圾，最终表现为滚动掉帧。正确做法是把画笔、路径、矩形作为字段复用，在构造或 onSizeChanged 中初始化；文字测量结果缓存起来，避免在 onDraw 里反复 layout。invalidate 在主线程调用，postInvalidate 可从后台线程调用，二者都只是标记重绘，真正的绘制由渲染线程合成。硬件加速下，clipPath 与某些 Canvas 操作可能触发离屏渲染，能用 clipRect 就不要用复杂路径裁剪。过度绘制要靠减少背景层级解决，而不是把 alpha 调低。需要做动画的属性尽量走 RenderNode 或属性动画，不要在 onDraw 里手写逐帧计算。绘制优化还要关注脏区：invalidate 不带参数会重绘整个 View，带 Rect 可以只重绘变化区域，列表滚动时尤其明显。文字与图标尽量使用系统缓存或 drawable，避免在 onDraw 里解析资源；复杂图形可以预渲染到 Bitmap，但要权衡内存与缩放清晰度。",
      },
      {
        type: "table",
        headers: ["阶段", "职责", "禁止操作"],
        rows: [
          ["onMeasure", "计算尺寸并 setMeasuredDimension", "做 IO、创建大量对象"],
          ["onSizeChanged", "按尺寸预计算路径与列数", "再次 requestLayout"],
          ["onDraw", "只读取缓存并绘制", "new 对象、分配字符串"],
          ["onTouchEvent", "处理手势并更新状态", "执行耗时业务逻辑"],
          ["onSaveInstanceState", "保存轻量 UI 状态", "保存大对象"],
        ],
      },
      {
        type: "h",
        text: "触摸与事件归属",
      },
      {
        type: "p",
        text: "触摸事件的起点是 DOWN。onTouchEvent 在 DOWN 时返回 true 表示愿意接收后续事件，返回 false 则收不到 MOVE 与 UP，这是按钮点不动最常见的原因。父容器可以在 onInterceptTouchEvent 中拦截，一旦拦截，子 View 会收到 ACTION_CANCEL，自定义 View 必须在 CANCEL 时复位按压态，否则会留下一直高亮的按钮。需要临时禁止父容器拦截时，调用 requestDisallowInterceptTouchEvent，但要在手势结束后恢复。滑动与点击共存时，用 TouchSlop 判断是否超过阈值，并配合 VelocityTracker 计算速度。触摸区域小于 48dp 时，用 TouchDelegate 扩大热区，而不是把 View 画大。事件处理还要考虑多指与滑动嵌套：第二个手指按下时是否要切换跟踪的 pointerId，滑动超过阈值后是否要放弃点击，都需要明确状态机。不要在 onTouchEvent 里直接做网络请求或导航，把动作通过回调抛给上层，View 只负责识别手势与更新视觉状态。滑动阈值与点击延迟要跟随系统设置，不要写死像素值；在不同密度与字体缩放下用 dp 与 sp 换算。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要在 onDraw 里 new 对象",
        text: "onDraw 每帧执行，一次分配会被放大到每秒数十次，年轻代回收会造成可感知的卡顿。把画笔、路径与测量结果提前准备好。",
      },
      {
        type: "h",
        text: "属性、状态与上线检查",
      },
      {
        type: "p",
        text: "自定义属性通过 declare-styleable 声明，在构造函数里 obtainStyledAttributes 读取，务必在 finally 中 recycle，否则会泄漏 TypedArray 并拖慢后续 inflate。属性读取时要注意默认值与主题属性的优先级，避免在 XML 与代码两条路径上得到不同结果。构造函数的四个重载要同时支持 XML 与代码创建，否则预览与运行时表现不一致。需要跨重建保留的状态用 onSaveInstanceState 保存到 BaseSavedState，不要只放字段；状态只覆盖与 UI 直接相关的字段，例如选中项与展开状态，业务数据仍由 ViewModel 持有。上线前检查无障碍：为可交互 View 提供 contentDescription 与足够的触控面积，支持 RTL 与深色模式。最后用性能面板确认绘制没有掉帧，用布局检查器确认没有多余层级，并补一组截图测试与无障碍扫描，防止改样式时破坏对比度与触控面积。性能与可访问性不是上线前才补的检查项，它们应该和测量、绘制一样，在第一次实现时就进入设计。",
      },
    ],
    interview: [
      {
        q: "MeasureSpec 的三种模式分别如何处理？",
        a: "EXACTLY 要求采用给定尺寸，直接作为测量结果；AT_MOST 要求不超过上限，内容尺寸与上限取小；UNSPECIFIED 没有限制，按内容尺寸返回。自定义 View 要分别处理，并加上 padding，最后调用 setMeasuredDimension。只处理 EXACTLY 会让 wrap_content 变成占满父容器，完全不调用则会触发布局异常。resolveSize 可以简化裁剪逻辑。",
        level: "高频",
      },
      {
        q: "在 onDraw 里创建对象为什么会影响性能？",
        a: "onDraw 在每帧的绘制阶段执行，一次分配会随滚动或动画放大到每秒数十次，增加年轻代回收频率，造成掉帧。正确做法是把 Paint、Path、Rect 等作为字段复用，在构造或 onSizeChanged 中初始化，文字宽度等测量结果缓存起来。任何依赖数据的昂贵计算都应该提前完成，onDraw 只做读取与绘制。",
        level: "高频",
      },
      {
        q: "onTouchEvent 在 DOWN 时返回 false 会怎样？",
        a: "View 表示不消费这次手势，后续 MOVE 与 UP 不会再派发给它，点击与滑动逻辑都不会执行，表现为按钮点不动。返回 true 才能拿到完整的手势序列。若父容器中途拦截，子 View 会收到 ACTION_CANCEL，必须在此时复位按压态与滑动状态，否则会留下高亮或卡在半程的 UI。",
        level: "进阶",
      },
      {
        q: "requestLayout 与 invalidate 的区别是什么？",
        a: "requestLayout 向上标记需要重新测量与布局，会走 measure、layout 流程；invalidate 只标记需要重绘，会走 draw 流程。尺寸或内容结构变化用前者，颜色、进度、选中态变化用后者。在 onSizeChanged 里调用 requestLayout 容易造成循环，在 onDraw 里调用 requestLayout 则会直接破坏帧预算。",
        level: "进阶",
      },
      {
        q: "自定义 View 的绘制在渲染管线中处于什么位置？",
        a: "UI 线程完成 measure、layout、draw 的录制，绘制命令被写入 RenderNode；渲染线程与 GPU 负责合成与光栅化。硬件加速下，Canvas 操作大多映射为 RenderNode 的属性更新，clipPath、图层混合等可能触发离屏渲染。因此优化重点是减少重绘区域、降低层级与避免每帧重建 DisplayList，而不是单纯减少 draw 调用次数。",
        level: "系统",
      },
      {
        q: "如何系统定位自定义 View 的掉帧？",
        a: "先用性能面板区分主线程与渲染线程：主线程看测量、布局、图片解码，渲染线程看过度绘制与离屏层。再用布局检查器确认层级与重绘范围，用宏基准测试覆盖滚动与快速交互。典型修复包括缓存测量结果、把分配移出 onDraw、减少 clipPath、拆分过大的 onDraw。最后在低端机上回归，避免只在旗舰机验证。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "自定义 View 在 wrap_content 下占满父容器，最可能的原因是？",
        options: [
          "没有重写 onLayout",
          "onMeasure 只处理 EXACTLY，没有处理 AT_MOST",
          "没有调用 invalidate",
          "onTouchEvent 返回了 false",
        ],
        answer: 1,
        explanation: "AT_MOST 需要把内容尺寸与上限取小，忽略它会把 wrap_content 当成占满处理。",
      },
      {
        q: "在 onDraw 中频繁 new Paint 的主要后果是？",
        options: [
          "画笔颜色会丢失",
          "增加分配与回收压力，造成滚动掉帧",
          "Canvas 会拒绝绘制",
          "View 无法响应触摸",
        ],
        answer: 1,
        explanation: "onDraw 每帧执行，临时分配会放大成持续的 GC 压力，应复用画笔与路径。",
      },
      {
        q: "父容器在 onInterceptTouchEvent 中拦截后，子 View 会收到？",
        options: [
          "ACTION_DOWN",
          "ACTION_MOVE",
          "ACTION_CANCEL",
          "不会收到任何事件",
        ],
        answer: 2,
        explanation: "拦截发生后子 View 收到 CANCEL，必须在此复位按压与滑动状态。",
      },
    ],
  },
];

export const ANDROID_APP_PLUS2_A_CHECKS = {
  "fragment-backstack": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Fragment 返回栈在 pop 时真正执行的是什么？",
      options: [
        "重新创建返回栈中所有页面的实例",
        "事务在提交时预先记录的逆操作",
        "重新应用 Activity 的 saved state",
        "按页面数量逐层重建 View",
      ],
      answer: 1,
      explanation:
        "返回栈保存的是事务及其逆操作，pop 时反向执行这些操作；实例与 View 是否重建取决于具体操作类型。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于 replace 与 addToBackStack 的关系，描述正确的是？",
      options: [
        "replace 是原子操作，会完整快照旧 View",
        "addToBackStack 只登记事务，replace 执行时仍被拆成 remove 与 add",
        "addToBackStack 会阻止旧 Fragment 实例被销毁",
        "replace 后旧 Fragment 的 View 一定保留",
      ],
      answer: 1,
      explanation:
        "addToBackStack 只是把事务标记为可逆记录；replace 在执行时仍是移除与添加的组合，旧实例是否销毁取决于是否还有引用。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "列表页被 replace 且加入返回栈，从详情页返回后哪些会重新执行？",
      options: [
        "onCreate 与 ViewModel 的初始化",
        "onCreateView 与 onViewCreated，ViewModel 仍然保留",
        "只有 onResume 会执行",
        "整个进程会重新创建",
      ],
      answer: 1,
      explanation:
        "入栈只把实例推进到 CREATED，返回时重建 View 并重走视图回调，而 ViewModel 存在 ViewModelStore 中不受影响。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "在 onSaveInstanceState 之后调用 commit，系统通常会？",
      options: [
        "正常执行，只是不进入返回栈",
        "抛 IllegalStateException，因为状态已经保存",
        "自动降级为 commitAllowingStateLoss",
        "挂起到下一次 onCreate 再执行",
      ],
      answer: 1,
      explanation:
        "新事务无法写入已经序列化的 Bundle，系统用异常暴露状态丢失风险；commitAllowingStateLoss 只是跳过检查，代价是导航可能消失。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "连续点击同一入口导致同类页面叠了两层，最直接的治理手段是？",
      options: [
        "每次 onViewCreated 都重新 replace",
        "用 launchSingleTop 与当前 destination 判断让导航幂等",
        "去掉 addToBackStack",
        "增大返回栈容量",
      ],
      answer: 1,
      explanation:
        "重复入栈来自无幂等的提交；判断当前目的地并限制单实例，能从入口处阻止第二条记录。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "列表页每次 onViewCreated 都提交 replace，并用 commitAllowingStateLoss 规避崩溃。灰度出现返回两次才退出与筛选条件丢失。最合理的修复组合是？",
      options: [
        "保留重复提交，只把 commit 改成 commitNow",
        "导航入口幂等，状态写入 SavedStateHandle，并去掉 allowStateLoss",
        "清空返回栈并重建 Activity",
        "把 replace 改成 add 并保留所有实例",
      ],
      answer: 1,
      explanation:
        "幂等入口消除重复记录，可恢复状态不再依赖 Fragment 字段，allowStateLoss 掩盖的时机问题也必须一起修，三者缺一不可。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "进程被回收后恢复，返回栈回到详情页，但筛选条件丢失，列表滚动位置还在。根因最可能是？",
      options: [
        "筛选条件存在 Fragment 普通字段，未进入 arguments 或 SavedStateHandle，恢复只重建 View",
        "FragmentManager 不会恢复返回栈",
        "Bundle 容量不足会随机丢弃字段",
        "ViewModel 在进程死亡后仍然存活并覆盖状态",
      ],
      answer: 0,
      explanation:
        "普通字段不参与序列化，重建时直接回到初始值；滚动位置由 View 状态保存，所以还在，正好形成对照。",
    },
  ],
  "fragment-result": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "发送方 setFragmentResult 时接收方尚未注册，结果会怎样？",
      options: [
        "立即丢弃，发送方收到异常",
        "暂存在 FragmentManager，等接收方注册并进入 STARTED 后交付",
        "写入 SharedPreferences，下次启动再读",
        "广播给所有 Fragment，谁先注册谁消费",
      ],
      answer: 1,
      explanation:
        "结果按 key 暂存，注册与状态满足后交付；它不是广播，也不会自动持久化。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "子 Fragment 要通知父 Fragment，双方应使用哪个 FragmentManager？",
      options: [
        "各自使用自己的 childFragmentManager",
        "子用 parentFragmentManager 发送，父也在 parentFragmentManager 注册",
        "子用 childFragmentManager，父用 parentFragmentManager",
        "必须通过 Activity 的 supportFragmentManager 中转",
      ],
      answer: 1,
      explanation:
        "结果的作用域是某个具体的 FragmentManager；跨管理器发送会留在另一个暂存区，永远不会交付。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "结果回调在旋转后重复触发导航，根因是？",
      options: [
        "FragmentManager 在旋转时复制了返回栈",
        "未消费的结果随重建再次交付，而回调缺少去重",
        "Activity Result 的注册表被清空",
        "ViewModel 被销毁并重新创建",
      ],
      answer: 1,
      explanation:
        "结果会随管理器状态恢复并重新交付，把结果当事件消费并记录已处理 id，才能避免重复导航。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "跨 Activity 回传结果的正确做法是？",
      options: [
        "继续使用 Fragment Result API",
        "把结果写进静态变量",
        "使用 Activity Result API，并在 STARTED 之前注册",
        "发送全局广播 Intent",
      ],
      answer: 2,
      explanation:
        "两个 Activity 没有共享的 FragmentManager，必须用 Activity Result；注册表在 STARTED 后冻结，晚注册会抛异常。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "把 requestKey 从常量改成内联字面量后回传失效，应优先做什么？",
      options: [
        "提高日志级别观察回调",
        "集中定义 key 常量，并补跨模块的契约测试",
        "改用 SharedFlow 替代 Result API",
        "把接收方注册移到 onResume",
      ],
      answer: 1,
      explanation:
        "key 是唯一地址，字面量漂移会静默失配；集中常量与契约测试能在编译期或测试期暴露问题。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "地址选择页回传地址 id，列表页收到后自动进入确认页。灰度出现旋转后确认页重复打开、首次选择偶尔不生效。最合理的修复是？",
      options: [
        "在 onViewCreated 绑定 viewLifecycleOwner 注册，用事件 id 去重，并把 key 常量化",
        "把结果改存静态变量，从 onResume 读取",
        "每次返回都清空返回栈",
        "把导航移到 onResume 并去掉去重",
      ],
      answer: 0,
      explanation:
        "早注册解决首次不生效，去重解决旋转重复，常量解决 key 漂移；三者分别对应时机、消费语义与地址三个问题。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "接收方在点击打开选择页时才注册监听，为什么第一次选择常常不生效？",
      options: [
        "发送时尚未注册，结果暂存到返回后注册才交付，表现为延迟一次",
        "Fragment Result 不支持跨页面传递",
        "管理器在 onPause 后会清空暂存区",
        "requestKey 必须由系统生成",
      ],
      answer: 0,
      explanation:
        "暂存区保留了结果，但交付要等注册并进入 STARTED；把注册提前到 onViewCreated 即可消除延迟。",
    },
  ],
  "fragment-animation": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "使用四个参数的 setCustomAnimations 后，pop 时使用哪两个资源？",
      options: [
        "进入与退出",
        "返回时进入与返回时退出",
        "随机复用前两个",
        "只有退出动画生效",
      ],
      answer: 1,
      explanation:
        "第三、四个参数专用于 pop：被恢复页面的进入动画与被移除页面的退出动画，缺省时会复用前两个导致方向相反。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "动画进行中提交新事务，最可能发生什么？",
      options: [
        "新事务排队到动画结束后自动执行",
        "前一个动画可能被跳过，页面直接到终态",
        "系统抛 IllegalStateException",
        "两个动画并行且互不影响",
      ],
      answer: 1,
      explanation:
        "事务在动画结束前未完成，新事务会改变执行顺序并可能跳过前一个动画；导航应串行化到动画结束回调。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "共享元素动画退化成淡入，最可能的原因是？",
      options: [
        "transitionName 不一致或目标 View 尚未完成布局",
        "事务没有加入返回栈",
        "动画时长设置得太短",
        "宿主 Activity 使用了 singleTask",
      ],
      answer: 0,
      explanation:
        "共享元素依赖名称配对与双方布局完成；用位置生成名称或未等图片解码，都会让过渡退化为普通转场。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "预测性返回对页面动画提出的核心要求是？",
      options: [
        "动画时长固定为三百毫秒",
        "动画能随手势进度中断并完整回滚",
        "必须使用共享元素",
        "动画只能由系统绘制",
      ],
      answer: 1,
      explanation:
        "手势可能在任意进度取消，动画必须可逆；旧 onBackPressed 拿不到进度，也无法在取消时回滚。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "转场掉帧应优先排查什么？",
      options: [
        "插值器的类型",
        "首帧布局、图片解码与主线程耗时",
        "手机品牌与屏幕尺寸",
        "动画资源的文件名",
      ],
      answer: 1,
      explanation:
        "转场卡顿主要来自动画开始前的首帧成本；减少新页面首帧工作量比调整曲线更有效。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "冷启动时共享元素从屏幕左上角飞入，快速滑动后点击又飞向另一张卡片。根因组合是？",
      options: [
        "transitionName 用列表位置生成，且目标 View 未完成布局",
        "动画时长过短，且未开启硬件加速",
        "事务未入栈，且宿主启动模式是 singleTask",
        "没有调用 invalidate，且缺少 onLayout",
      ],
      answer: 0,
      explanation:
        "位置生成的名称在复用后会指向别的条目，未等布局则没有可配对的目标；两者叠加导致错位与退化。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "返回手势中途取消后，详情页停在半透明状态。根因最可能是？",
      options: [
        "动画按进度执行但取消时没有回滚，事务停在中间态",
        "onBackPressed 被重写了两次",
        "共享元素名称重复",
        "宿主 Activity 被系统销毁",
      ],
      answer: 0,
      explanation:
        "预测性返回要求动画可逆；只处理完成路径而不处理取消，会把页面留在中间透明度。",
    },
  ],
  "state-registry": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SavedStateRegistry 的 performRestore 通常发生在什么时候？",
      options: [
        "onCreate 之后、onStart 之前",
        "onCreate 之前，由 super.onCreate 内部触发",
        "onResume 之后",
        "只有进程死亡后才会发生",
      ],
      answer: 1,
      explanation:
        "恢复先于 onCreate，子类在 onCreate 里即可读取 registry 中的状态；保存则发生在 onSaveInstanceState。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "provider 在恢复完成之后才注册，本次 consume 会得到什么？",
      options: [
        "完整的状态 Bundle",
        "null，因为恢复阶段已经结束",
        "系统抛 IllegalStateException",
        "自动触发第二次恢复",
      ],
      answer: 1,
      explanation:
        "注册必须早于恢复；晚注册的 provider 不会参与本次恢复，consume 只能返回 null。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "两个 provider 使用同一个 key 保存状态，结果会怎样？",
      options: [
        "两个 Bundle 自动合并",
        "后注册的覆盖先注册的，且没有任何警告",
        "系统抛 DuplicateKeyException",
        "随机保留其中一个",
      ],
      answer: 1,
      explanation:
        "外层 Bundle 按 key 写入，同名会静默覆盖，恢复时先消费的拿到数据，后消费的得到 null。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "SavedStateHandle 中的初始数据来自哪里？",
      options: [
        "Application 的全局配置",
        "owner 的 registry 中按 ViewModel key 切出的 Bundle",
        "数据库查询结果",
        "SharedPreferences 文件",
      ],
      answer: 1,
      explanation:
        "SavedStateViewModelFactory 从 registry 取出恢复后的 Bundle，按 key 切分并包装成 Handle 注入构造函数。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "TransactionTooLargeException 的直接原因是？",
      options: [
        "单个 View 的层级过深",
        "保存的 Bundle 超过 Binder 事务缓冲区容量",
        "数据库事务过大",
        "动画资源数量过多",
      ],
      answer: 1,
      explanation:
        "状态最终通过 Binder 传输，整个事务缓冲区约 1MB；只存索引、把大对象落盘是根本解法。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "播放器、弹幕与字幕三个模块共用 key，字幕在 onResume 才注册并把全文写进 Bundle。灰度出现进度丢失与旋转崩溃。最合理的修复组合是？",
      options: [
        "统一 key、延迟注册、全文落库，只存进度与字幕 id",
        "把三个模块合并成一个 provider",
        "关闭 Activity 的状态保存",
        "改用静态变量保存播放进度",
      ],
      answer: 0,
      explanation:
        "前缀 key 解决覆盖，初始化阶段注册解决恢复遗漏，只存索引解决容量；三个问题分别对应三层契约。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "A 页面的草稿存在自己的 SavedStateHandle，B 页面读不到。根因是？",
      options: [
        "Handle 是进程级单例",
        "每个 NavBackStackEntry 作用域隔离，B 的 Handle 不包含 A 的状态",
        "SavedStateHandle 不支持 String",
        "B 页面没有调用 invalidate",
      ],
      answer: 1,
      explanation:
        "Handle 的作用域跟随 entry 的 registry；需要跨页面共享时，应提升到共享 ViewModel 或数据层。",
    },
  ],
  "savedstate-handle": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SavedStateHandle 由谁创建？",
      options: [
        "Activity 在 onCreate 中直接 new",
        "SavedStateViewModelFactory 从 owner 的 registry 取出 Bundle 后创建",
        "Application 启动时统一初始化",
        "Room 编译期生成",
      ],
      answer: 1,
      explanation:
        "Handle 是 registry 的 ViewModel 适配层，由工厂按 owner 与 key 创建；手动无参构造会绕开这条链路。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "用无参工厂手动创建带 SavedStateHandle 构造参数的 ViewModel，最可能？",
      options: [
        "正常注入一个空 Handle",
        "拿不到恢复数据，甚至因缺少构造参数而失败",
        "自动回退到默认工厂",
        "Handle 变成全局单例",
      ],
      answer: 1,
      explanation:
        "默认工厂无法提供 Handle 参数；应使用 by viewModels 或 Hilt 注入，让 SavedStateViewModelFactory 参与创建。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "向 getStateFlow 返回的流写入与当前相同的值，会怎样？",
      options: [
        "流会重复发射一次",
        "StateFlow 去重，不会重复发射",
        "抛出 IllegalArgumentException",
        "清空已有值",
      ],
      answer: 1,
      explanation:
        "StateFlow 对相同值去重，只有值真正变化时才发射；依赖重复发射做刷新的逻辑会失效。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "导航参数是如何进入目标页面 Handle 的？",
      options: [
        "开发者在 onViewCreated 手动 put",
        "Navigation 创建 entry 时把 destination arguments 预置进 Handle",
        "系统从 Intent extras 自动解析",
        "只能通过 Fragment Result 传入",
      ],
      answer: 1,
      explanation:
        "NavBackStackEntry 创建时预置 arguments，工厂再注入 ViewModel，因此可以直接读取 navArgs。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "把一次性事件只放进 Handle，主要风险是？",
      options: [
        "无法序列化",
        "恢复时重放最后一次值，导致重复弹窗或重复导航",
        "必然触发 ANR",
        "会被系统加密",
      ],
      answer: 1,
      explanation:
        "Handle 保存的是最后值，恢复会重放；一次性事件应带事件 id 或使用不重放的通道。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "笔记页进程回收后正文丢失、标题还在；版本升级后从最近任务恢复直接崩溃。最可能的组合原因是？",
      options: [
        "正文超出 Bundle 限制被截断或未写入，且旧 Parcelable 字段删除破坏反序列化",
        "Handle 不支持 String，且数据库损坏",
        "ViewModel 未初始化，且 Activity 被回收",
        "StateFlow 去重，且 Bundle 被压缩",
      ],
      answer: 0,
      explanation:
        "大文本不适合进 Bundle，字段删除又缺少兼容层；一个表现为丢数据，一个表现为恢复崩溃。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "切换深色模式后筛选条件被重置，但进程并未死亡。最可能的原因是？",
      options: [
        "Handle 在每次配置变更时都会重建并丢值",
        "筛选条件存在 Fragment 普通字段，配置变更重建 Fragment 后丢失",
        "getStateFlow 的默认值覆盖了已写入值",
        "Bundle 容量不足",
      ],
      answer: 1,
      explanation:
        "配置变更会保留 ViewModel 与 Handle；只有存在 Fragment 字段或未写入 Handle 的状态才会重置。",
    },
  ],
  "custom-view": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "MeasureSpec 为 AT_MOST 时，正确的测量方式是？",
      options: [
        "直接采用上限作为尺寸",
        "内容尺寸与上限取小，并加上 padding",
        "忽略上限，直接使用内容尺寸",
        "返回零，让父容器决定",
      ],
      answer: 1,
      explanation:
        "AT_MOST 表示不得超过上限；取小并计入 padding 才能让 wrap_content 表现正确。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "自定义 View 未重写 onMeasure 且未调用 setMeasuredDimension，会怎样？",
      options: [
        "自动按 wrap_content 处理",
        "布局阶段抛异常或得到零尺寸",
        "只影响绘制，不影响布局",
        "自动占满父容器",
      ],
      answer: 1,
      explanation:
        "测量结果必须显式设置；缺失时父容器拿不到有效尺寸，布局会异常或塌陷。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "在 onDraw 中频繁 new Paint，主要影响是？",
      options: [
        "画笔颜色会失真",
        "增加分配与回收压力，造成滚动掉帧",
        "Canvas 拒绝绘制",
        "View 无法响应触摸",
      ],
      answer: 1,
      explanation:
        "onDraw 每帧执行，临时分配会放大成持续的 GC 压力；画笔与路径应作为字段复用。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "onTouchEvent 在 ACTION_DOWN 时返回 false，后续会怎样？",
      options: [
        "仍能收到 MOVE 与 UP",
        "收不到后续事件，点击与滑动逻辑都不执行",
        "只收到 UP",
        "系统抛出异常",
      ],
      answer: 1,
      explanation:
        "DOWN 返回 false 表示不消费手势，后续事件不再派发，这是按钮点不动的常见原因。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "obtainStyledAttributes 后没有 recycle，会怎样？",
      options: [
        "立即崩溃",
        "泄漏 TypedArray，并拖慢后续 inflate",
        "属性值被清空",
        "没有影响，GC 会自动处理",
      ],
      answer: 1,
      explanation:
        "TypedArray 持有资源引用，必须在 finally 中 recycle；否则反复 inflate 会累积开销。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "标签容器首屏挤成一行、横滑后关注按钮点不动且保持高亮。最可能的组合原因是？",
      options: [
        "onMeasure 未处理 AT_MOST，且拦截后未在 CANCEL 复位按压态",
        "onDraw 未分配对象，且没有设置 clickable",
        "没有实现 onSaveInstanceState，且未开启硬件加速",
        "requestLayout 调用过多，且字体过大",
      ],
      answer: 0,
      explanation:
        "AT_MOST 未处理导致 wrap_content 退化，CANCEL 未复位导致高亮残留；两者分别属于测量与手势两条主线。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "列表滚动时自定义 View 偶发掉帧，性能面板显示 onDraw 每次新建画笔并拼接字符串。最合理的修复是？",
      options: [
        "把绘制整体移到子线程",
        "复用画笔、缓存文字测量结果，避免在 onDraw 中分配",
        "关闭硬件加速",
        "增大 View 的高度",
      ],
      answer: 1,
      explanation:
        "把分配移出绘制路径是根因修复；Canvas 绘制仍需在主线程录制，不能简单搬到子线程。",
    },
  ],
};

export const ANDROID_APP_PLUS2_A_CAPSTONES = {
  "fragment-backstack": {
    title: "场景：筛选页返回两次才退出",
    scenario:
      "促销活动期间，筛选结果页可以从首页、推送与深链三个入口进入。灰度后出现三类反馈：部分用户要按两次返回才退出；从结果页点进商品再返回，筛选条件被清空；快速连点筛选按钮时，页面叠了两层相同结果页。日志显示同一 destination 对应两条返回栈记录，筛选条件保存在 Fragment 的普通字段里，宿主 Activity 的 launchMode 是 singleTask。运营还反馈，活动期间有的用户从商品详情按返回，直接回到了首页而不是结果页，埋点里同一会话的返回栈深度在两次到四次之间波动。",
    questions: [
      {
        q: "要确认重复返回是否由重复入栈导致，最直接的证据是？",
        options: [
          "打印 FragmentManager 的栈深度与事务名，确认同一 destination 是否出现两条记录",
          "统计 Activity 的 onCreate 执行次数",
          "查看当前进程的 adj 值",
          "对比两次启动的 Intent extras",
        ],
        answer: 0,
        explanation:
          "栈深度与事务名能直接区分是事务重复还是页面实例重复，是定位返回栈问题的第一手证据。",
      },
      {
        q: "要同时修复筛选条件丢失与重复入栈，最合理的组合是？",
        options: [
          "关闭 Activity 重建，禁止屏幕旋转",
          "把条件放进 SavedStateHandle，导航入口用当前 destination 判断并限制单实例",
          "每次返回都重新请求筛选接口",
          "用静态变量保存条件，并清空返回栈",
        ],
        answer: 1,
        explanation:
          "状态进入可恢复容器解决丢失，幂等入口解决重复；禁止旋转与清空返回栈都只是掩盖问题。",
      },
      {
        q: "上线前最有价值的回归方式是？",
        options: [
          "只在大屏设备上人工点一遍",
          "用 monkey 随机点击十分钟",
          "开启不保留活动，覆盖三个入口、旋转与连续点击，断言栈深度稳定且条件恢复",
          "只在单元测试里断言 ViewModel 不为空",
        ],
        answer: 2,
        explanation:
          "强制重建与多入口覆盖能同时暴露重复入栈和状态丢失，随机点击无法稳定复现这两类时序问题。",
      },
    ],
  },
  "fragment-result": {
    title: "场景：地址选择结果重复跳转",
    scenario:
      "地址选择页由列表页打开，选中后通过 Fragment Result 回传地址 id，列表页收到后自动进入确认页。灰度发现三类问题：旋转后确认页会重复打开；从选择页返回后偶尔要第二次选择才生效；某次重构把 requestKey 从常量改成内联字面量后，回传彻底失效。日志显示结果发送时接收方尚未注册，确认页的导航写在结果回调里。该页面同时被首页与订单页复用，两处各自注册监听，key 由字符串拼接生成，重构后又各自改成了不同的字面量。",
    questions: [
      {
        q: "第一次选择偶尔不生效、要第二次才生效，最可能的原因是？",
        options: [
          "接收方在打开选择页时才注册监听，发送时尚未注册，结果暂存到返回后才交付",
          "Fragment Result 不支持 Bundle 参数",
          "选择页没有调用 setResult",
          "返回栈被系统清空",
        ],
        answer: 0,
        explanation:
          "结果会暂存，但交付要等注册并进入 STARTED；晚注册表现为延迟一次，而不是彻底丢失。",
      },
      {
        q: "要同时修复重复跳转与 key 失效，最合理的做法是？",
        options: [
          "把结果存静态变量，并从 onResume 读取",
          "每次返回都重建列表页",
          "在 onViewCreated 绑定 viewLifecycleOwner 注册，用事件 id 去重，并把 key 集中为常量",
          "改用广播并动态注册",
        ],
        answer: 2,
        explanation:
          "早注册、去重与常量分别解决时机、一次性语义与地址漂移，正好覆盖三个症状。",
      },
      {
        q: "如何验证结果只被消费一次且重建后仍可交付？",
        options: [
          "只检查编译是否通过",
          "用 FragmentScenario 触发旋转与进程重建，断言导航次数与结果消费次数",
          "在真机上连续点击十次",
          "查看崩溃平台是否有异常",
        ],
        answer: 1,
        explanation:
          "重建测试能复现结果重放，计数断言能量化是否重复消费；点击与崩溃率都无法覆盖该路径。",
      },
    ],
  },
  "fragment-animation": {
    title: "场景：共享元素飞错卡片",
    scenario:
      "商品列表点卡片进入详情，使用共享元素从缩略图放大到主图。灰度反馈：冷启动首次进入时动画从屏幕左上角飞入；快速滑动后点击，动画飞向另一张卡片；返回手势中途取消后，详情页停在半透明状态。排查发现 transitionName 由列表位置生成，详情页在图片加载完成后才调用 startPostponedEnterTransition，部分页面还重写了 onBackPressed。动画资源在进入与退出时使用了不同时长，冷启动首帧还会同步解码三张主图，低端机上首帧耗时超过一帧预算。",
    questions: [
      {
        q: "冷启动从左上角飞入、快速滑动后飞向别的卡片，根因组合是？",
        options: [
          "共享元素数量太少",
          "动画时长超过三百毫秒",
          "宿主没有开启硬件加速",
          "transitionName 用位置生成，且目标 View 未完成布局",
        ],
        answer: 3,
        explanation:
          "位置名称在复用后指向错误条目，未等布局则没有可配对目标，两者叠加导致错位与退化。",
      },
      {
        q: "要同时解决错位与取消后卡住，最合理的方案是？",
        options: [
          "用稳定 id 生成 transitionName，设置延迟转场超时兜底，迁移到 OnBackInvokedDispatcher 并支持取消回滚",
          "去掉所有动画，直接切换",
          "把动画时长改为零",
          "只在冷启动时禁用共享元素",
        ],
        answer: 0,
        explanation:
          "稳定名称解决配对，超时兜底避免永久透明，可回滚的返回实现解决取消路径；禁用动画只是回避。",
      },
      {
        q: "验证转场稳定性的关键路径是？",
        options: [
          "只看正常播放一次的录屏",
          "只在旗舰机上测试",
          "覆盖冷启动、快速滑动后点击、返回手势取消，并采集帧率与最终页面状态",
          "只跑布局检查器",
        ],
        answer: 2,
        explanation:
          "三条路径分别对应冷启动布局、复用错位与取消回滚，帧率与终态能同时验证性能与状态正确性。",
      },
    ],
  },
  "state-registry": {
    title: "场景：播放页状态互相覆盖",
    scenario:
      "视频播放页包含播放器、弹幕开关与剧集列表三个模块，各自保存状态。灰度后发现：旋转后弹幕开关回到默认值；从后台回来偶尔崩溃，日志是 TransactionTooLargeException；新接入的字幕模块注册 provider 后，覆盖了播放器保存的进度。排查发现三个模块共用同一个 key，字幕模块在 onResume 才注册 provider，并把字幕全文写进了 Bundle。播放器把进度写成浮点数，弹幕模块保存开关与提示文案，剧集列表保存展开状态；三个模块由不同小组维护，注册与注销分散在各自的生命周期回调里。",
    questions: [
      {
        q: "弹幕开关丢失、播放进度被覆盖、旋转崩溃，最可能的组合原因是？",
        options: [
          "FragmentManager 不保存 Fragment 状态",
          "key 冲突导致覆盖、字幕注册晚于恢复、全文写入导致 Bundle 超限",
          "ViewModel 在旋转时被销毁",
          "弹幕开关没有设置 View id",
        ],
        answer: 1,
        explanation:
          "三个症状分别对应 key 契约、注册时机与容量约束，正好是 registry 的三条边界。",
      },
      {
        q: "最合理的修复组合是？",
        options: [
          "为每个模块使用带前缀的 key，在初始化阶段注册，全文落库只存字幕 id 与播放进度",
          "把三个模块合并成一个 provider",
          "关闭 Activity 的状态保存",
          "用静态变量替代 registry",
        ],
        answer: 0,
        explanation:
          "前缀消除覆盖，早注册保证恢复，索引化控制容量；合并 provider 与关闭保存都会引入新问题。",
      },
      {
        q: "如何验证修复有效且不再超限？",
        options: [
          "只检查旋转一次是否正常",
          "只查看日志有无异常",
          "只在大内存设备测试",
          "开启不保留活动覆盖首次、恢复、二次保存，并断言 Bundle 大小与 key 唯一性",
        ],
        answer: 3,
        explanation:
          "容量问题往往只在特定数据量下出现，必须结合强制重建与大小断言，单次旋转无法暴露。",
      },
    ],
  },
  "savedstate-handle": {
    title: "场景：笔记草稿的恢复缺口",
    scenario:
      "笔记编辑页用 SavedStateHandle 保存标题、正文与光标位置。灰度反馈：进程回收后正文丢失但标题还在；切换深色模式后筛选条件被重置；某次版本升级后从最近任务恢复直接崩溃。排查发现正文被截断后写入 Handle，筛选条件存在 Fragment 的普通字段里，升级时删除了一个 Parcelable 字段。编辑页还接入了自动保存，每三秒把全文写入 Handle 一次，用户在大文档上编辑超过十分钟后，保存耗时明显上升，恢复链路的埋点只记录了成功次数，无法区分是哪个模块写入失败。",
    questions: [
      {
        q: "正文丢失、深色模式重置、升级崩溃，最可能的组合原因是？",
        options: [
          "Handle 不支持 String，配置变更销毁 ViewModel",
          "StateFlow 去重导致丢值，Bundle 被压缩",
          "正文超出 Bundle 限制被截断，筛选条件未进 Handle，Parcelable 字段删除破坏反序列化",
          "Fragment 没有调用 setRetainInstance",
        ],
        answer: 2,
        explanation:
          "三个症状分别指向容量、承载位置与版本兼容；它们不是同一个 API 的问题，而是同一套恢复契约的三处缺口。",
      },
      {
        q: "最合理的改造是？",
        options: [
          "把正文截断得更短",
          "正文落库并在恢复后按 id 读回，筛选条件迁入 Handle，为 Parcelable 增加版本兼容与字段迁移",
          "用静态变量保存正文",
          "禁止用户旋转屏幕",
        ],
        answer: 1,
        explanation:
          "大文本离开 Bundle、轻状态进入 Handle、结构变更保留兼容，才能同时解决丢失与崩溃。",
      },
      {
        q: "验证恢复链路应覆盖哪些路径？",
        options: [
          "进程回收、配置变更、升级安装三类路径，断言标题正文与筛选条件一致",
          "只验证首次进入",
          "只验证杀进程后重新登录",
          "只看崩溃率",
        ],
        answer: 0,
        explanation:
          "三类路径分别对应 Handle 的序列化、ViewModel 保留与字段兼容，少覆盖一类就会漏掉一种症状。",
      },
    ],
  },
  "custom-view": {
    title: "场景：流式标签容器的测量与手势",
    scenario:
      "社区首页的流式标签容器由团队自研，标签按宽度换行，外层是纵向滚动列表。灰度反馈：冷启动首屏标签挤成一行，进入页面后瞬间跳动；横滑标签区后再点关注按钮没有反应，按钮还保持高亮；列表滚动偶发掉帧，性能面板显示 onDraw 每次都在新建画笔与字符串。该容器重写了 onMeasure 但没有处理 AT_MOST，也没有在 CANCEL 时复位按压态。标签数量最多三十个，单个标签宽度随文案变化，容器同时支持横向滑动与点击关注，外层列表使用 RecyclerView。",
    questions: [
      {
        q: "标签挤成一行、按钮点不动且保持高亮、滚动掉帧，最可能的组合原因是？",
        options: [
          "没有设置背景色、字体过大、未开启硬件加速",
          "测量未处理 AT_MOST、拦截后未复位按压态、onDraw 分配对象",
          "未调用 requestLayout、未实现 onLayout、未设置 clickable",
          "布局层级过深、图片未压缩、动画时长过长",
        ],
        answer: 1,
        explanation:
          "三个症状分别落在测量契约、事件归属与绘制性能三条主线上，正好对应自定义 View 的三大高频缺陷。",
      },
      {
        q: "要同时修复布局与手势，最合理的方案是？",
        options: [
          "把所有标签改成固定宽度",
          "用 WebView 承载标签",
          "关闭列表滚动",
          "onMeasure 用 resolveSize 处理三种模式，CANCEL 时复位状态，onDraw 复用画笔并缓存文字测量",
        ],
        answer: 3,
        explanation:
          "约束处理解决换行与跳动，CANCEL 复位解决高亮残留，复用与缓存解决掉帧；三者都是根因修复。",
      },
      {
        q: "上线前应重点验证哪些场景？",
        options: [
          "只验证深色模式下的颜色",
          "只跑一次 monkey",
          "wrap_content 与横竖屏测量、拦截与取消手势、滚动帧率与过度绘制",
          "只在平板上截图",
        ],
        answer: 2,
        explanation:
          "测量、手势与绘制是三条独立风险线，必须分别覆盖；只验证外观无法发现交互与性能问题。",
      },
    ],
  },
};
