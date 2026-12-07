// Native Atlas · Android Framework 进阶（IPC 与组件 · B 部分）
// 与 framework.js 共用同一套 schema：sections 只用 p / h / code / table / callout 五种块。
// 这一组章节聚焦「组件边界」：Intent 解析与启动、Parcel 体积、深链验证、广播投递与 URI 授权，
// 只写稳定机制与可观测信号，不重复 binder 线程池、AIDL、PendingIntent 与 Activity result 已有章节的论证。

export const FRAMEWORK_PLUS2_IPC_B_TOPICS = [
  {
    id: "ipc-intent-filter",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 15,
    title: "IntentFilter 匹配：一次隐式启动要过几道门",
    subtitle: "action 主索引、data 与 category 的联合判定，以及多命中时的排序与可见性过滤。",
    minutes: 46,
    difficulty: 3,
    tags: ["IntentFilter", "PackageManager", "隐式 Intent", "priority", "包可见性"],
    keyPoints: [
      "PMS 用 IntentResolver 按 action 建索引，查询先取出候选桶，再逐个 filter 做联合判定。",
      "匹配要求 action 命中、Intent 的每个 category 都被 filter 覆盖，data 与 MIME 一旦声明就必须同时满足。",
      "Activity 的隐式启动由系统补上 CATEGORY_DEFAULT，filter 漏写这一项是最常见的「声明了却起不来」。",
      "priority 只影响候选排序，不改变是否匹配；同一 priority 下的顺序没有保证，不能当路由依据。",
      "包可见性在结果返回前裁掉候选，queryIntentActivities 为空而 startActivity 成功是两条解析路径的差异。",
    ],
    sections: [
      {
        type: "p",
        text: "一次隐式 startActivity，在进入 ATMS 之前先在 PMS 里被翻了一遍。系统并不遍历所有已安装应用，而是在内存中的 IntentResolver 索引上做匹配：先按 action 收窄候选，再用 category、data 与 MIME 逐条判定。很多「明明声明了却匹配不到」「两个应用都声明了却总进同一个」的问题，答案都在这一层：前者是某一组条件没有同时成立，后者是排序与选择器的行为。这一节按索引、联合判定、排序与可见性三段展开，目标是把匹配拆成可验证的步骤，而不是背一遍 filter 的字段。先澄清一个常见误解：filter 不是正则，也不是声明得越多越优先，它是一组必须同时成立的约束，任何一项断开都等于不匹配。",
      },
      {
        type: "h",
        text: "索引与联合判定",
      },
      {
        type: "p",
        text: "PMS 在扫描阶段就把每个组件的 IntentFilter 注册进 IntentResolver：action 是主键，每个 action 对应一组 filter，同时维护 scheme、authority 与 MIME 的辅助索引。查询时如果 Intent 带 action，就先取这个桶；不带 action 的查询会退化成扫描更大的集合，代价明显更高，这也是隐式 Intent 尽量带 action 的现实原因。取出候选后还要做数据面预过滤，例如 MIME 为空时如何从 data 推断类型、authority 是否出现在二级索引里。候选集越小，逐条判定越便宜；反过来，VIEW 与 SEND 这类被大量应用声明的通用 action 会让候选集变得很大，冷启动后的第一次查询开销也就更明显。系统对解析结果有缓存，但缓存键包含用户、flag 与包可见性状态，任何一项变化都会让它失效。索引在开机扫描完成后基本只读，所以匹配的性能问题通常来自候选集太大，而不是索引本身在频繁变化。",
      },
      {
        type: "table",
        headers: ["判定项", "规则", "常见错误"],
        rows: [
          ["action", "必须与 filter 中某个 action 完全相等", "自定义 action 字符串在调用方拼错"],
          ["category", "Intent 的每个 category 都要被 filter 覆盖", "Activity 的 filter 漏写 DEFAULT"],
          ["data", "scheme、authority、path 一旦声明就必须命中", "只写 host 没写 scheme，或 pathPrefix 少了斜杠"],
          ["mimeType", "与 data 同时存在时必须同时满足", "只声明 type，却期望匹配带具体 URI 的请求"],
          ["priority", "只影响排序，不影响是否匹配", "以为调高数字就能独占某个 action"],
        ],
      },
      {
        type: "p",
        text: "data 的判定是联合的：scheme、authority、path、pathPrefix、pathPattern 与 mimeType 都可以缺省，但一旦写了就必须命中。声明了 scheme，就只能匹配该 scheme 的 URI；声明了 authority，host 必须完全相等；path 系列三者只能出现一个，pathPattern 支持通配但要求整段匹配。MIME 还有一个容易忽略的分支：Intent 同时带 data 与 type 时，filter 必须同时覆盖两者；只声明 type 的 filter 匹配不了带具体 URI 的请求，反之亦然。多个 data 标签之间是「或」，同一个 data 里的属性是「与」，这个区别决定了同时支持两个 host 时该怎么写。category 的判定方向也常被记反：是 Intent 里的每个 category 都要能在 filter 中找到，而不是反过来；所以只声明 BROWSABLE 的 filter，匹配不了带 DEFAULT 的启动请求。匹配没有「部分命中」这种中间状态，任何一项断开都直接判负，排查时只能逐项对照，不能凭整体感觉。",
      },
      {
        type: "h",
        text: "排序、选择器与默认应用",
      },
      {
        type: "p",
        text: "多个 filter 命中时，系统按 priority 从高到低排序，priority 相同的顺序没有保证。priority 只在同一 Intent 有多个候选时影响排列，不会让本该不匹配的 filter 命中；把它当作路由开关是典型误用。真正的选择发生在更上层：Activity 的隐式启动如果存在多个候选，系统会弹 ResolverActivity 让用户挑，除非调用方用 setPackage 或显式组件收窄。用户一旦勾选「总是」，系统会记录默认处理者，此后同条件的链接不再询问；这属于用户设置，不是应用能通过 manifest 争夺的东西。Android 8.0 之后大部分隐式广播的静态注册被移除，priority 在广播上的抢占能力随之消失，有序广播虽然仍按 priority 投递，但那是另一套机制。",
      },
      {
        type: "code",
        title: "把声明、命中与选择分别取证",
        language: "bash",
        code: "# 按 action 与 data 查询所有可见候选，观察命中集合\nadb shell cmd package query-activities -a android.intent.action.VIEW -d https://example.com/path\n\n# 看某个应用到底声明了哪些 filter 与 priority\nadb shell dumpsys package com.example.app | grep -A 8 \"IntentFilter\"\n\n# 只问「谁会处理」，不启动；用于对比 query 与 start 的差异\nadb shell cmd package resolve-activity --brief -a com.example.app.ACTION_OPEN",
      },
      {
        type: "p",
        text: "ResolverActivity 的行为值得单独说一句：它把候选列给用户，并把选择结果写进默认应用配置；如果候选里有两个同包 Activity，系统未必弹框，可能按优先级与注册顺序取一条，这种不确定性不该被业务依赖。更稳的做法是给每个入口一个独立的 action，并在调用方用 setPackage 限定范围，让候选集天然收敛到一个。需要「让用户选浏览器」的场景则相反：应该保留多候选，交给系统弹框，而不是自己维护一份白名单去猜。如果候选来自不同用户配置文件，解析会先按用户隔离，再在可见集合内排序，跨用户启动通常直接被拒绝，这一点在多开与工作资料场景里尤其明显。",
      },
      {
        type: "h",
        text: "包可见性与解析成本",
      },
      {
        type: "callout",
        tone: "warn",
        title: "query 为空不等于没有目标",
        text: "targetSdk 30 起，queryIntentActivities 只返回对本应用可见的包，可见性来自 queries 声明、系统白名单与对方主动暴露的组件。于是会出现割裂：查询返回空，startActivity 却成功，因为启动走的是另一条解析路径。反过来，缺少可见性时隐式启动会以 ActivityNotFoundException 结束，日志不会提示被过滤，只会说没找到。先确认 queries 是否覆盖目标包或 intent，再用 dumpsys package queries 看实际生效的可见性，顺序反了就会在错误的方向上改 manifest。",
      },
      {
        type: "p",
        text: "把这条链路收成三问：候选是怎么进来的，这一条为什么没命中，最后为什么进了别人。三问对应三层证据：dumpsys package 看声明，query-activities 看命中，ResolverActivity 与默认应用配置看选择。多数隐式启动问题不需要读框架源码，把三层对齐就能定位；真正需要读源码的场景，通常是自定义 IntentResolver、系统级组件的匹配顺序，或者厂商对白名单的额外裁剪，这些都要以设备上的实际输出为准。还要记住解析结果会随安装、卸载与用户设置变化，任何「查询一次、长期缓存」的写法都要设失效条件，否则会出现装完新应用仍然打不开的怪现象。",
      },
    ],
    interview: [
      {
        q: "隐式 Intent 的匹配按什么顺序判定？哪一步最容易出错？",
        level: "高频",
        a: "先按 action 取出候选，再逐条 filter 判定 category 与 data，最后按 priority 排序。action 是硬门槛，字符串必须完全相等；category 的方向是 Intent 的每一项都要被 filter 覆盖；data 则要求 scheme、authority、path 与 MIME 一旦声明就同时命中。最容易出错的是 Activity 启动时系统自动补上的 CATEGORY_DEFAULT：filter 里只写了自定义 category 或 BROWSABLE，看起来声明齐全，实际匹配不了带 DEFAULT 的启动请求。另一个高频错误是 data 只写 host 不写 scheme，或 pathPrefix 少了结尾斜杠导致前缀判定失败。",
      },
      {
        q: "声明了 intent-filter，startActivity 还是抛 ActivityNotFoundException，怎么查？",
        level: "高频",
        a: "按四层排查：第一，action 字符串是否完全一致，包括包名前缀；第二，filter 是否包含 DEFAULT，以及 data 的 scheme、host、path 是否与传入的 URI 对得上；第三，组件是否 exported，或者是否被组件级 permission 拦住，这两种情况可能表现为找不到或 SecurityException；第四，包可见性是否把目标过滤掉了，targetSdk 30 以上要在 queries 里声明。用 cmd package query-activities 与 dumpsys package 对照，能快速区分是声明问题还是可见性问题。",
      },
      {
        q: "priority 能决定谁先收到 Intent 吗？",
        level: "进阶",
        a: "不能。priority 只影响同一组候选的排序，不改变是否匹配，也不保证最终由谁处理。Activity 的多候选会走 ResolverActivity 或默认应用，用户的选择优先级高于 manifest 里的数字；广播侧从 Android 8.0 起对大部分隐式广播关闭了静态注册，priority 的抢占语义基本只剩有序广播。把 priority 当作路由手段，结果会随安装列表与用户设置漂移，正确做法是用 setPackage、显式组件或独立 action 收窄候选。",
      },
      {
        q: "同一个应用里两个 Activity 声明了相同的 filter，会发生什么？",
        level: "进阶",
        a: "两者都会进入候选集，系统可能弹选择器，也可能按优先级与注册顺序取一条，具体行为不适合作为设计依赖。同包多候选还容易让「默认打开」落到错误页面，且不同版本与厂商的实现细节并不一致。治理方式不是调 priority，而是拆分 action：每个入口一个唯一 action，或者在调用方用 ComponentName 直接指定。若确实需要「同 action 多入口」，应把选择逻辑放到应用内的路由层，用一个中转 Activity 接住 Intent 再分发。",
      },
      {
        q: "如果让你优化一次高频隐式查询，你会从哪里下手？",
        level: "系统",
        a: "先看候选集大小：通用 action 会让 filter 列表很长，逐条判定成本高，改为唯一 action 或显式组件能直接降一个量级。其次看缓存是否命中，解析结果缓存依赖用户、flag 与可见性状态，频繁变化的调用会让缓存失效。再看出现在冷启动路径上的查询：把解析从主线程移走，或在启动前预取候选，能减少首帧前的阻塞。最后才是框架层的索引优化，例如按 scheme 与 authority 做二级索引、减少无 action 的全表扫描，这些改动影响面大，收益要先用量化数据证明。",
      },
      {
        q: "queryIntentActivities 与 startActivity 的结果为什么不一致？",
        level: "系统",
        a: "两者走的是不同的解析路径。查询接口会先按包可见性过滤结果，再返回给调用方；启动接口在 ATMS 侧重新解析，除了可见性还要检查 exported、组件权限、用户状态与后台启动限制。所以查询为空可能只是看不见，启动成功说明目标实际可交互；反过来查询有结果、启动失败，多半是被 exported 或权限拦住。排查时不要只信查询结果，也不要只信异常信息，把 dumpsys package queries、组件声明与 logcat 的拒绝原因放在一起看。",
      },
    ],
    quiz: [
      {
        q: "filter 声明了 scheme 为 https、host 为 example.com，Intent 只设置了 host 没有 scheme，结果是？",
        options: [
          "匹配，host 对得上就够",
          "不匹配，声明了的 scheme 必须命中",
          "匹配，但会降级为通用浏览器",
          "取决于 priority 高低",
        ],
        answer: 1,
        explanation:
          "data 的各个属性是联合判定，filter 里声明了 scheme 就必须匹配该 scheme；只对 host 不足以命中。",
      },
      {
        q: "隐式启动 Activity 时，系统会自动补上哪个 category？",
        options: ["BROWSABLE", "DEFAULT", "LAUNCHER", "HOME"],
        answer: 1,
        explanation:
          "Activity 的隐式启动会补 CATEGORY_DEFAULT，因此 filter 漏写 DEFAULT 是最常见的匹配失败原因；Service 与 Receiver 没有这个补全。",
      },
      {
        q: "关于 priority 的作用，描述正确的是？",
        options: [
          "决定 filter 是否匹配",
          "让应用成为系统默认处理者",
          "只影响候选排序，不改变是否匹配",
          "提升应用进程的 oom_adj",
        ],
        answer: 2,
        explanation:
          "priority 是排序键，不是匹配条件，也不能替代用户设置默认应用；同 priority 的顺序没有保证。",
      },
    ],
  },
  {
    id: "ipc-explicit-implicit",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 16,
    title: "显式与隐式启动：组件边界上的三道门",
    subtitle: "ComponentName 的确定性、exported 与权限的约束，以及 intent 重定向是怎么被利用的。",
    minutes: 48,
    difficulty: 3,
    tags: ["显式 Intent", "exported", "intent redirection", "组件安全", "taskAffinity"],
    keyPoints: [
      "显式 Intent 用 ComponentName 直接定位组件，跳过滤配；隐式 Intent 依赖 filter 匹配，可能落到任意可见应用。",
      "exported 的默认值由是否声明 intent-filter 决定，Android 12 起带 filter 的组件必须显式写出该属性。",
      "组件级 permission 只在跨应用调用时生效，同 uid 或同签名仍可能放行，普通权限不能当作安全边界。",
      "把外部传入的 Intent 直接转发，等于把启动能力借给攻击者，这是 intent 重定向的典型形态。",
      "taskAffinity 与 allowTaskReparenting 的组合会改变 task 归属，task 劫持类攻击正是利用这一点。",
    ],
    sections: [
      {
        type: "p",
        text: "显式与隐式的区别，表面上是「有没有写类名」，实际是三件不同的事：能不能到达目标、该不该允许到达、到达之后怎么解释参数。显式 Intent 用 ComponentName 直接指向组件，跳过滤配，失败会立刻抛异常；隐式 Intent 交给系统解析，可能命中零个、一个或多个目标，行为随安装列表与用户设置变化。把这三件事混在一起，就会出现「为了省事全用隐式」「为了安全全部 exported=false」这两种极端，前者把入口暴露给全系统，后者连自己的 Launcher 都起不来。这一节按定位方式、导出与权限、重定向与 task 劫持三段展开，每一段都给出可落地的约束，而不是只讲概念。",
      },
      {
        type: "h",
        text: "定位：确定性与可预测性",
      },
      {
        type: "p",
        text: "显式启动有三种写法：setComponent 传 ComponentName、setClassName 传包名与类名、直接构造带 Class 的 Intent；三者最终都落到 ComponentName，区别只在可读性。显式路径不经过 IntentFilter，因此 manifest 里写不写 filter 都不影响它，exported 与 permission 仍然生效。隐式路径则完全依赖解析，调用方拿不到目标的确定身份，只能接受系统给出的候选；setPackage 是一种折中，它保留 action 的语义，同时把候选限制在指定包内，常用来避免自定义 action 被其他应用抢注。需要注意的是，setPackage 只约束包，不约束类，包内仍可能有多个组件声明同一 action，所以它降低的是跨应用风险，不是包内歧义。",
      },
      {
        type: "table",
        headers: ["启动方式", "定位依据", "失败或异常表现"],
        rows: [
          ["ComponentName", "包名加类名，跳过解析", "目标不存在或未导出时立刻抛异常"],
          ["action 加 setPackage", "包内解析，候选收敛到单包", "包内无匹配时抛 ActivityNotFoundException"],
          ["纯 action 隐式", "全系统解析，候选可能多个", "弹选择器，或落到用户设定的默认应用"],
          ["已验证的 App Link", "域名校验加 filter", "校验失效时退回浏览器或选择器"],
          ["显式加权限", "ComponentName 加组件权限", "调用方缺少权限时抛 SecurityException"],
        ],
      },
      {
        type: "p",
        text: "「内部页面用隐式 action 启动」是最常见的设计债。隐式 action 是一个全局命名空间，任何应用都可以声明同名 action 并接收你的 Intent，包括里面的 extras；如果这个 Intent 还带着用户标识或一次性 token，等于主动外泄。反过来，外部应用也可以声明一个同名 action 来「冒充」你的页面，用户在选择器里看到两个相似条目，很难分辨。内部跳转应当一律显式，跨应用协作才用隐式，并且用 setPackage、签名校验或 App Links 把候选收窄。这条规则没有例外场景，只有「暂时没出事」的侥幸。",
      },
      {
        type: "h",
        text: "exported、权限与签名",
      },
      {
        type: "p",
        text: "exported 决定外部应用能否启动这个组件。没有 intent-filter 时默认 false，有 filter 时默认 true；Android 12 起，targetSdk 31 的应用只要组件带 filter，就必须显式写 android:exported，否则安装阶段直接失败。这个改动不是形式主义，它逼开发者对每个入口做一次「要不要对外开放」的决策。组件级 permission 是第二道门：调用方必须持有对应权限，否则 AMS 在启动时拒绝。权限的保护级别决定强度，normal 权限声明即可获得，几乎没有防护作用；dangerous 需要用户授权；signature 只对同签名应用开放，是平台内共享的常用手段。还要记住同 uid 的调用不走权限检查，多进程同包共享 uid 时，组件权限挡不住自己人。",
      },
      {
        type: "code",
        title: "显式优先，跨包时把候选收窄",
        language: "java",
        code: "// 内部页面：显式启动，失败能立刻定位\nIntent detail = new Intent(this, DetailActivity.class);\ndetail.putExtra(\"id\", id);\nstartActivity(detail);\n\n// 跨包协作：保留 action 语义，但只允许指定包接收\nIntent scoped = new Intent(\"com.example.app.ACTION_OPEN\")\n        .setPackage(\"com.example.app\");\nif (scoped.resolveActivity(getPackageManager()) == null) {\n    // 没有可见目标时降级到浏览器，而不是盲发\n    openInBrowser(fallbackUrl);\n    return;\n}\nstartActivity(scoped);",
      },
      {
        type: "p",
        text: "入口处还要做一次身份校验，但校验的对象不是 Intent，而是调用方。Activity 可以用 getCallingActivity 与 getCallingPackage 判断来源，前者只在 forResult 启动时非空，不能作为通用依据；Service 与 Provider 更可靠的方式是 Binder.getCallingUid，再通过 PackageManager 反查包名与签名。校验签名用 checkSignatures，比较的是证书摘要，不是包名，包名可以伪造，签名不能。参数侧则要假定全部不可信：id 要做范围与归属校验，URL 要限制 scheme 与 host，文件路径要规范化后确认仍在允许目录内。把这些检查放在入口的第一层，比散落在业务代码里更难漏。",
      },
      {
        type: "h",
        text: "重定向与 task 劫持",
      },
      {
        type: "callout",
        tone: "warn",
        title: "resolveActivity 不是安全校验",
        text: "resolveActivity 返回的是「当前这一刻谁会处理」，它会随安装、卸载与默认应用变化，检查与启动之间还存在时间窗。用它的非空结果当作「目标可信」的证据，等于把安全边界交给环境。真正的边界只有三条：组件是否 exported、调用方是否持有权限、签名是否匹配。解析结果可以用来做体验降级，不能用来做信任判断。",
      },
      {
        type: "p",
        text: "intent 重定向的形态很固定：应用从外部收到一个 Intent，取出其中的 extra 或 data，不做限制就 startActivity 或 sendBroadcast。攻击者构造一个指向私有组件的 Intent，借受害应用的 uid 完成启动，绕过 exported=false；如果这个 Intent 还带着 URI 读权限，连文件也可能被读走。修复方式不是「检查一下包名」，而是根本不转发外部 Intent：把需要的信息解析成自己的数据模型，再用显式组件重新构造。确实需要转发时，用白名单限定 action 与目标包，清空 component 与 flags，并重新授予最小权限。task 劫持是另一条路径：恶意 Activity 声明与受害应用相同的 taskAffinity 并允许 reparent，就可能被塞进受害者的 task，显示一个足以乱真的界面；防护是入口组件不设 allowTaskReparenting，敏感页面不导出，并在关键流程里校验来源包与签名。把这一节收成三条设计原则：默认关闭，任何组件先假设不导出，确有需要再打开并配权限；显式优先，内部跳转一律 ComponentName，跨应用才用隐式并收窄到包或域名；参数不可信，入口处校验调用方身份与数据归属，而不是校验 Intent 长什么样。三条都做到，组件边界才是清晰的；只做其中一条，剩下的两条就会成为下一个漏洞的入口。",
      },
    ],
    interview: [
      {
        q: "显式与隐式 Intent 的本质差别是什么？什么时候必须用显式？",
        level: "高频",
        a: "显式用 ComponentName 直接指定目标，跳过滤配，结果确定；隐式交给系统解析，候选可能为零个、一个或多个，行为受安装列表与用户设置影响。凡是应用内部的页面跳转都必须显式，因为隐式 action 是全局命名空间，任何应用都能声明同名 action 接收你的 Intent 或冒充你的页面。跨应用协作才用隐式，并且要用 setPackage、签名权限或已验证的 App Links 收窄候选。判断标准不是「能不能跑通」，而是「候选是否可枚举」。",
      },
      {
        q: "exported 的默认规则是什么？Android 12 改了什么？",
        level: "高频",
        a: "没有 intent-filter 时默认 false，有 filter 时默认 true。Android 12 起，targetSdk 31 的应用只要组件带 filter，就必须显式声明 android:exported，否则安装失败。这个改动强制开发者为每个入口做一次开放决策，避免「加了个 filter 就顺带导出了」的意外。升级 targetSdk 时，安装失败信息会直接点名缺少该属性的组件，按提示逐个补齐即可，补齐前要先想清楚该不该导出。",
      },
      {
        q: "组件声明了 permission 就一定安全吗？",
        level: "进阶",
        a: "不一定。保护级别决定强度：normal 权限声明即得，几乎不构成防护；dangerous 由用户授权，可以被拒绝；signature 只对同签名开放，才是平台内共享的可靠边界。同 uid 的调用不走权限检查，多进程共享 uid 时组件权限挡不住自己人。另外，permission 只保护「能否调用」，不保护「参数是否合法」，入口处仍要校验数据归属与调用方身份。把 normal 权限当安全边界，是评审里最常见的高危项。",
      },
      {
        q: "收到外部传入的 Intent 后，怎样转发才安全？",
        level: "进阶",
        a: "最安全的做法是不转发：把需要的信息解析成自己的数据模型，再用显式组件重新构造 Intent，避免把 component、flags 与 extras 原样带过去。确实要转发时，用白名单限定 action 与目标包，清空调用方提供的 component 与 flag，只保留必要的参数，并重新授予最小权限。不要在转发前用 resolveActivity 做信任判断，它只反映当下环境。若必须跨应用回传，用 PendingIntent 并锁定显式组件，比裸 Intent 可控得多。",
      },
      {
        q: "task 劫持的原理是什么？怎么防？",
        level: "系统",
        a: "核心是 task 归属可以被 affinity 与 reparent 规则改变。恶意 Activity 声明与受害应用相同的 taskAffinity 并允许 reparent，就可能被塞进受害者的 task，用户看到的是「同一个应用」里的伪造界面，输入的凭据直接进了攻击者进程。防护有三层：入口组件不设 allowTaskReparenting；敏感页面不导出或加 signature 权限；关键流程校验来源包与签名，并对异常 task 归属做兜底。系统版本演进会收紧后台启动与 task 嵌入，但不能替代应用侧的这些约束。",
      },
      {
        q: "startActivity 抛 SecurityException 的常见原因有哪些？",
        level: "系统",
        a: "典型有四类：目标组件 exported=false，外部调用被拒；目标声明了组件级 permission，调用方没有；调用方缺少 neededUriPermission，或 URI 授权没有随 Intent 带过去；以及后台启动限制或用户配置文件隔离导致 ATMS 拒绝。日志里通常有明确的拒绝原因，例如 permission denial 或 not exported。排查时先看 logcat 的 ATMS 行，再对照 dumpsys package 里的组件声明与权限，最后确认调用发生的时机是否处于后台限制窗口。",
      },
    ],
    quiz: [
      {
        q: "Android 12 起，带 intent-filter 的组件在 manifest 里必须？",
        options: [
          "显式声明 android:exported",
          "声明 android:permission",
          "设置 launchMode 为 singleTop",
          "关闭 allowTaskReparenting",
        ],
        answer: 0,
        explanation:
          "targetSdk 31 起，带 filter 的组件必须显式写 exported，否则安装失败；权限与 launchMode 都不是强制项。",
      },
      {
        q: "只想让同签名应用启动某个组件，最合适的做法是？",
        options: [
          "使用 normal 级自定义权限",
          "使用 signature 级自定义权限并设 exported=true",
          "把 exported 设为 false",
          "在代码里判断包名是否包含公司域名",
        ],
        answer: 1,
        explanation:
          "signature 权限只对同签名应用开放，是平台内共享的可靠边界；normal 权限声明即得，包名判断可以被伪造。",
      },
      {
        q: "收到外部 Intent 后直接 startActivity(收到的 Intent)，主要风险是？",
        options: [
          "一定会崩溃",
          "intent 重定向，攻击者借本应用 uid 启动私有组件",
          "会导致内存泄漏",
          "只会影响应用启动速度",
        ],
        answer: 1,
        explanation:
          "外部 Intent 的 component 与 flags 由攻击者控制，直接转发等于把启动能力借出去，可能绕过 exported 限制。",
      },
    ],
  },
  {
    id: "ipc-bundle-size",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 17,
    title: "Bundle 与 Parcel：1MB 缓冲区是怎么被打满的",
    subtitle: "TransactionTooLargeException 的两端、savedInstanceState 的配额，以及跨进程传大数据的正解。",
    minutes: 50,
    difficulty: 3,
    tags: ["Parcel", "TransactionTooLargeException", "savedInstanceState", "共享内存", "binder"],
    keyPoints: [
      "每个进程的 binder 映射区约 1MB，被该进程的所有事务共享，并发事务会互相挤占。",
      "TransactionTooLargeException 抛在调用方，根因却可能是同进程内另一个正在进行的大事务。",
      "onSaveInstanceState 的 Bundle 同样跨进程交给 system_server，超过配额会在 stop 阶段失败。",
      "Intent 从调用方到目标进程要跨两次 binder，同一份数据被序列化并复制两遍。",
      "大数据的正解是 URI、临时文件、共享内存或 ContentProvider，跨进程只传句柄。",
    ],
    sections: [
      {
        type: "p",
        text: "跨进程传数据有一个硬上限，它不是由 Java 堆决定，而是由 binder 的映射区决定。每个进程在打开 binder 驱动时 mmap 一块约 1MB 的区域，所有进出该进程的事务共用这块空间；单次事务太大，或者多个中等事务同时进行，都会把它填满。填满之后的表现是 TransactionTooLargeException，异常抛在调用方，看起来像「这次调用太大」，实际可能是隔壁一个并发事务占了大头。这个反直觉的细节决定了排查方向：只盯着报错的那次调用，经常找不到原因。这一节按缓冲区、Bundle 的两次复制、替代路径三段展开，把「多大算大」「为什么会失败」「应该怎么传」讲清楚。",
      },
      {
        type: "h",
        text: "共享缓冲区与两次复制",
      },
      {
        type: "p",
        text: "binder 事务的数据不是零拷贝，内核会把用户态序列化好的 Parcel 复制进目标进程的映射区，接收方再从这块内存反序列化。映射区按进程分配，大小在驱动初始化时确定，通常是 1MB 减去少量头部空间；这意味着同一进程内所有 binder 事务共享这一个池子。一个 600KB 的 Intent 加上另一个 500KB 的并发事务，就可能让其中一个失败，即使单独测量时两者都「没超」。oneway 事务走独立的异步配额，仍然受同一块映射区约束，只是不等待回复，失败得更安静。理解「共享」二字，才能解释为什么重试有时成功、有时失败，以及为什么把大数据拆成多次小调用反而更稳。",
      },
      {
        type: "table",
        headers: ["环节", "数据落在哪", "典型触发条件"],
        rows: [
          ["startActivity 第一段", "system_server 的映射区", "Intent 带大 Bitmap 或长列表"],
          ["startActivity 第二段", "目标进程的映射区", "同一份数据再复制一次，叠加后超限"],
          ["onSaveInstanceState", "system_server 的映射区", "View 状态或 Bundle 累积到数百 KB"],
          ["Service 接口返回值", "调用方映射区", "服务端一次性返回大结果集"],
          ["ContentProvider 查询", "调用方映射区", "一次 query 返回过多行与大字段"],
          ["oneway 回调", "目标进程的异步缓冲", "高频事件携带较大负载"],
        ],
      },
      {
        type: "p",
        text: "Intent 的传递要跨两次 binder：调用方把 Intent 交给 ATMS，ATMS 再把启动参数发给目标进程。每一段都受接收方缓冲区约束，同一份数据被序列化、复制、反序列化两遍，内存峰值和 CPU 开销都翻倍。所以「900KB 的 Intent 偶尔能启动成功」并不矛盾：第一段可能刚好挤过去，第二段叠加了 ATMS 自己的状态就失败；也可能反过来。异常抛在调用方，但失败点在 system_server 或目标进程，日志里往往只有一行 TransactionTooLargeException，没有调用栈指向真正的数据来源，这使得「谁把 Intent 撑大了」需要靠代码审查与体积埋点来回答。",
      },
      {
        type: "h",
        text: "Bundle 的两次复制与状态配额",
      },
      {
        type: "p",
        text: "onSaveInstanceState 走的是同一条路。Activity 进入 stop 前，系统把状态 Bundle 序列化后交给 system_server 暂存，等重建时再取回；这个 Bundle 也占用接收方的映射区，而且它在整个后台期间一直由系统持有。把大列表、长文本或图片塞进状态里，短期看只是「保存得慢」，长期看会推高系统侧内存，并在某个时刻以 TransactionTooLargeException 的形式失败。更隐蔽的是 View 层级自带的状态：TextView 的文本、自定义 View 的临时数据都会进 Bundle，几个控件叠加就可能到数百 KB。实践中把状态控制在几十 KB 以内是安全区，超过百 KB 就该考虑改用持久化或按 id 重新加载。",
      },
      {
        type: "code",
        title: "先量化，再决定怎么传",
        language: "java",
        code: "// 错误：把大对象直接塞进 Intent，体积不可见\nintent.putExtra(\"bitmap\", bitmap);\n\n// 量化：marshall 后的字节数才是真实成本\nParcel parcel = Parcel.obtain();\ntry {\n    intent.writeToParcel(parcel, 0);\n    Log.d(TAG, \"intent bytes = \" + parcel.dataSize());\n} finally {\n    parcel.recycle();\n}\n\n// 正确：只传句柄，数据走文件或共享内存\nintent.putExtra(\"uri\", fileUri);\nintent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);",
      },
      {
        type: "p",
        text: "把大对象塞进 Bundle 还有一个隐性成本：它必须在主线程完成序列化。序列化 2MB 的列表可能只要几十毫秒，但在冷启动或转场的关键路径上，这几十毫秒正好落在首帧之前，用户看到的就是「点了没反应」。反序列化同样在接收方的主线程或 binder 线程上发生，接收方如果正在处理别的请求，还会争抢 CPU。更不用说对象在内存里存在两份、GC 压力翻倍。用「传引用」的直觉去理解跨进程传递是行不通的，跨进程没有共享堆，只有字节流。",
      },
      {
        type: "h",
        text: "替代路径与排查",
      },
      {
        type: "callout",
        tone: "tip",
        title: "只传句柄，不传内容",
        text: "跨进程传大数据的三条正路：一是把内容落成文件，用 FileProvider 生成 content URI，配合一次性读权限传递；二是用 ContentProvider 的 openFile 或 openAssetFile 返回 ParcelFileDescriptor，让接收方自己读；三是用 SharedMemory 或 MemoryFile 建立共享映射，只把文件描述符传过去。三者都把「数据」留在原进程或内核，跨进程只走一个很小的句柄。数据库场景则应该分页查询，而不是一次 query 全表。",
      },
      {
        type: "p",
        text: "排查这类问题，先从 logcat 抓两个关键词：TransactionTooLargeException 与 FAILED BINDER TRANSACTION，前者是 Java 层异常，后者是 native 层的失败日志，两者经常成对出现。然后在构造 Intent 与写 savedInstanceState 的位置加体积埋点，用 Parcel.dataSize 记录真实字节数，按页面与场景聚合。接着确认失败时刻是否有并发大事务，例如同时进行的列表刷新或图片回传；最后检查是否在 binder 线程里做了重活，导致事务持有时间过长、缓冲区迟迟不释放。把「体积」与「并发」两个维度都测到，才能区分是单次过大还是瞬时挤占。设计上可以给自己定三条硬规则：跨进程只传标识与句柄，不传内容；单个 Intent 的体积在开发期就设上限并在 CI 里断言；savedInstanceState 只保存恢复界面所需的最小状态，列表与图片一律按 id 重新加载。三条规则看起来保守，却能让「偶发的启动失败」从不可复现变成可预防。真正需要传大数据的场景，应该被识别为架构问题，而不是靠调大缓冲区或加重试来掩盖。如果业务确实需要携带大对象，应该把它当成接口设计问题：先落盘再通知，或者让接收方按标识主动拉取，都比硬塞进事务更可靠。",
      },
    ],
    interview: [
      {
        q: "TransactionTooLargeException 到底是什么超了？",
        level: "高频",
        a: "超的是 binder 事务数据在接收方进程映射区里的空间。每个进程的 binder 映射区约 1MB，由该进程的所有事务共享，内核在传输时把 Parcel 复制进去。单次事务接近上限，或多个中等事务并发，都会把它填满。异常在调用方抛出，因为失败会沿事务返回；但根因可能在 system_server 或目标进程侧，所以只看报错的那次调用经常找不到原因。判断时要同时看数据体积与并发情况。",
      },
      {
        q: "为什么 onSaveInstanceState 也会触发这个异常？",
        level: "高频",
        a: "状态 Bundle 并不是留在应用进程里，它要序列化后交给 system_server 暂存，重建时再取回，这一来一回都走 binder。Bundle 太大就会在 stop 阶段失败，表现为页面重建后状态丢失，或者直接在后台崩溃。除了自己放进去的列表与文本，View 层级自带的状态也会累积，几个大文本控件就能到数百 KB。治理方式是给状态瘦身：只存 id、页码、筛选条件这类可重建的信息，内容重新加载。",
      },
      {
        q: "传 Bitmap 给另一个进程，Intent 与文件各有什么代价？",
        level: "进阶",
        a: "Intent 传 Bitmap 会在两端各序列化与反序列化一次，像素数据被完整复制，体积随分辨率线性增长，很容易触发 TransactionTooLargeException；同时两份位图常驻内存，GC 压力明显。文件方式把像素写到磁盘或缓存，跨进程只传 URI 与读权限，接收方按需解码，还能利用磁盘缓存。代价是多了 IO 与一次解码，适合大图与多次复用；小图标这类几十 KB 的数据，直接传反而更简单。选择标准是体积与复用次数，不是习惯。",
      },
      {
        q: "如何量化一个 Intent 或 Bundle 的大小？",
        level: "进阶",
        a: "用 Parcel.obtain 拿到一个空 Parcel，调用 Intent 或 Bundle 的 writeToParcel，然后读 dataSize，得到的就是序列化后的字节数；用完必须 recycle，否则会泄漏 native 内存。这个方法适合在开发期与灰度期做埋点，按页面聚合 P99。注意它衡量的是当前实现下的体积，不同版本对同一对象的编码可能有差异，所以要以线上数据为准。也可以在 CI 里对关键 Intent 做断言，防止某次改动悄悄把列表塞了进去。",
      },
      {
        q: "binder 缓冲区为什么设计成每进程共享，而不是每次事务独立分配？",
        level: "系统",
        a: "共享映射区的目的是复用与可预测：每个进程一次性 mmap 固定大小，事务期间不需要动态分配内核内存，复制路径短，失败也早。如果按事务独立分配，内核要维护复杂的生命周期与配额，高频小事务的开销会明显上升。代价就是并发事务互相挤占，以及「单次不大但合计超限」这类难查的问题。理解这个取舍，就不会指望调大某个参数一劳永逸：池子变大只是把失败推迟，滥用大事务的架构问题仍然存在。",
      },
      {
        q: "如果必须跨进程传 10MB 数据，你会怎么设计？",
        level: "系统",
        a: "不会走 binder 直接传。首选把数据写成文件，用 FileProvider 或 ContentProvider 暴露 content URI，接收方通过 openFileDescriptor 自行读取，跨进程只传 URI 与临时读权限。需要低延迟共享时用 SharedMemory 建立匿名共享映射，把文件描述符传过去，双方映射同一块物理内存。结构化数据则落数据库，按页查询。无论哪种，都要约定生命周期与清理责任，避免文件泄漏或共享内存未释放。最后加体积与耗时的监控，确认没有退化成一次性大传输。",
      },
    ],
    quiz: [
      {
        q: "binder 的 1MB 缓冲区归属于？",
        options: [
          "每个 binder 线程独享",
          "每个进程的映射区，所有事务共享",
          "每次事务独立分配",
          "system_server 全局唯一",
        ],
        answer: 1,
        explanation:
          "映射区按进程建立，进出该进程的事务共用；并发事务会互相挤占，这是「单次不大也失败」的原因。",
      },
      {
        q: "下列哪种做法最不容易触发 TransactionTooLargeException？",
        options: [
          "把 2MB 的 byte 数组放进 Intent",
          "在 onSaveInstanceState 里保存完整列表",
          "传一个 int 型 id，让目标自己查数据",
          "把 500KB 的 Bitmap 放进 Bundle",
        ],
        answer: 2,
        explanation:
          "只传标识、由接收方按需加载，跨进程数据量最小；其余三项都会把内容本身放进事务。",
      },
      {
        q: "跨进程共享一个大文件，最合适的做法是？",
        options: [
          "读成 byte 数组放进 Intent",
          "用 FileProvider 生成 URI 并授予临时读权限",
          "用静态变量保存路径",
          "把文件内容 Base64 后放进 Bundle",
        ],
        answer: 1,
        explanation:
          "URI 加临时读权限只传句柄，数据留在文件系统；Base64 与 byte 数组都会把体积放大后塞进 binder。",
      },
    ],
  },
  {
    id: "ipc-deeplink",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 18,
    title: "Deep Link 与 App Links：一条链接的验证与落地",
    subtitle: "autoVerify 的校验链、path 匹配的细节，以及链接最终落进哪个 task。",
    minutes: 49,
    difficulty: 3,
    tags: ["App Links", "autoVerify", "assetlinks", "intent-filter", "深链路由"],
    keyPoints: [
      "链接先被系统按 intent-filter 解析，命中后才交给应用内路由，两层失败的表现完全不同。",
      "App Links 通过 assetlinks.json 做域名所有权校验，通过后 http 与 https 链接直接进入应用。",
      "autoVerify 在安装与手动触发时执行，证书轮换、声明变动或网络失败都会让它退回未验证。",
      "路径规则 path、pathPrefix 与 pathPattern 互斥，多 filter 命中时按 priority 与具体程度选择。",
      "链接落地时的 task 归属由 flags 与 launchMode 决定，冷启动与热启动的返回栈可能完全不同。",
    ],
    sections: [
      {
        type: "p",
        text: "一条深链要经过两套完全不同的逻辑：系统先用 intent-filter 判断「谁来接」，应用再用自己的路由判断「接到哪一页」。前者失败，用户会看到浏览器或选择器；后者失败，用户会看到首页、空白页或者一个 404。把两者混在一起排查，就会在错误的一层改代码，例如明明是域名没验证通过，却在路由表里加规则。这一节按解析、验证、落地三段展开：先讲系统如何从 URI 找到组件，再讲 App Links 如何证明域名归属，最后讲链接进入应用后的 task 与返回栈。每一段都给出可复现的命令，方便在真机上对照。",
      },
      {
        type: "h",
        text: "解析：从 URI 到组件",
      },
      {
        type: "p",
        text: "系统接到 VIEW Intent 后，按 action、category 与 data 做匹配。一个可被浏览器之外的应用接收的链接，filter 里通常要同时写 VIEW、DEFAULT 与 BROWSABLE，data 则声明 scheme、host 与路径规则。BROWSABLE 是硬性要求：没有它，链接只能从应用内部触发，从浏览器点过来不会命中。路径规则有三种：path 要求完全相等，pathPrefix 按字符串前缀匹配，pathPattern 支持通配但要求整段匹配。三者互斥，同一个 data 里只能写一个，需要多条规则就声明多个 data。scheme 与 host 在比较前会做规范化，path 则区分大小写，这一点在带签名参数的链接上经常出问题。",
      },
      {
        type: "p",
        text: "没有 autoVerify 的 http 链接，或者验证失败的链接，会退回到「候选集合」：浏览器、其他声明了同一 host 的应用，以及你的应用一起出现在选择器里。自定义 scheme 更糟，它没有域名归属的概念，任何应用都能声明同样的 scheme 并抢走链接，用户看到的只是两个相似图标。因此自定义 scheme 只适合应用内部或已知合作方之间的跳转，对公网链接应当使用 https 加 App Links。另一个细节是 host 的通配：可以用星号匹配子域，但通配 host 与具体 host 通常要拆成不同的 data 标签，这会影响后续的验证范围。端口也可以单独声明，声明后只匹配该端口，不声明时端口不参与判定。",
      },
      {
        type: "h",
        text: "验证：autoVerify 的完整链路",
      },
      {
        type: "p",
        text: "声明 autoVerify 只是提出申请，真正的验证由系统在安装后发起：它向每个声明的 host 请求 /.well-known/assetlinks.json，检查响应是 200、Content-Type 为 application/json、没有重定向，并且文件里的 relation 包含 delegate_permission/common.handle_all_urls，target 的包名与 sha256 证书指纹与应用一致。所有声明的 host 必须全部通过，只要有一个失败，整个应用的验证就失败，链接退回选择器。指纹取自签名证书，使用 Play App Signing 时是 Google 持有的那份，不是本地调试证书，这是「本地能过、线上不过」的最常见原因。",
      },
      {
        type: "table",
        headers: ["状态", "含义", "用户侧表现"],
        rows: [
          ["verified", "全部 host 校验通过", "链接直接进入应用，无选择器"],
          ["legacy_failure", "校验失败，退回旧行为", "弹选择器或进浏览器"],
          ["未声明 autoVerify", "从未发起校验", "始终走候选集合"],
          ["部分 host 失败", "整体判定失败", "所有链接都不再直进"],
          ["证书轮换未更新", "指纹与文件不一致", "更新后突然失效"],
          ["用户清除默认", "应用不再是默认处理者", "重新开始询问"],
        ],
      },
      {
        type: "code",
        title: "在设备上查看与触发验证",
        language: "bash",
        code: "# manifest 关键项：VIEW + DEFAULT + BROWSABLE，autoVerify=true，host 为 www.example.com\n# 查看当前验证状态，verified 与 legacy_failure 是最常见的两个值\nadb shell pm get-app-links com.example.app\n\n# 手动触发重新校验，改完 assetlinks 后不必重装\nadb shell pm verify-app-links --re-verify com.example.app\n\n# 用真实 Intent 验证落地页与返回栈\nadb shell am start -a android.intent.action.VIEW -d \"https://www.example.com/product/42\"",
      },
      {
        type: "p",
        text: "验证失败时不要急着重装，先按链路逐段确认。用 curl 直接请求 assetlinks 地址，确认没有 301 或 302、Content-Type 正确、JSON 能被解析；再核对指纹是否来自当前安装包的签名证书，debug 与 release、本地与 Play 签名经常是两套；然后确认 manifest 里声明的 host 是否都在文件里出现，通配 host 是否被正确覆盖；最后看设备是否能访问该域名，企业网络或代理会拦截校验请求。验证通过后状态会持久化，但证书轮换、包名变更或用户清除默认都会让它重新开始。使用多个域名时，建议每个域名单独列一条验证记录并分别监控，避免一处失败拖垮全部入口。另外，assetlinks 可能被 CDN 缓存，改完要确认边缘节点已经刷新，否则会看到「文件已改、校验仍失败」的假象。",
      },
      {
        type: "h",
        text: "落地：task、返回栈与参数",
      },
      {
        type: "callout",
        tone: "warn",
        title: "验证通过不等于参数可信",
        text: "App Links 证明的是「这个域名属于你」，不是「这个链接的内容可信」。链接里的 id、价格、跳转地址都可以被伪造，客户端不能拿它直接下单或越权读取。正确做法是把链接当作入口提示：取出资源标识后向服务端确认归属与权限，再决定展示什么。跳转目标也要用白名单，不要把链接里的 url 参数直接交给 WebView 或外部应用。",
      },
      {
        type: "p",
        text: "链接进入应用时，Intent 通常由浏览器或系统发出，往往带 NEW_TASK，因此目标 Activity 可能成为新 task 的根，也可能复用已有 task。若 Activity 是 singleTask，热启动走 onNewIntent，冷启动走 onCreate，两处都要解析链接，且 onNewIntent 里必须调用 setIntent，否则 getIntent 还是旧值。返回栈需要应用自己合成：用 TaskStackBuilder 按 parentActivityName 逐级构建，或让 Navigation 组件按 deep link 生成合成栈。否则用户从商品页按返回，会直接回到浏览器，而不是商品列表。参数处理上，先做 URI 解码再校验，空值与非法格式都要有降级路径。把这条链路收成三问：系统为什么没把链接给我，验证为什么没通过，进来之后为什么返回不对。三问分别对应 filter 声明、assetlinks 与签名、task 与返回栈合成。线上还应加两个监控：链接进入的成功率与落地页的分布，前者能发现验证失效，后者能发现路由错配。深链问题往往在发版后才暴露，因为域名、证书与用户默认设置都不在应用的直接控制之内，越早把这三层拆开观测，越不容易在出问题时手忙脚乱。发版检查单里可以固定三项：assetlinks 可访问、指纹与签名一致、主要入口各跑一遍冷启动与热启动。",
      },
    ],
    interview: [
      {
        q: "Deep Link 与 App Links 的区别是什么？",
        level: "高频",
        a: "Deep Link 是泛指：任何能把用户带到应用内页面的链接，包括自定义 scheme 与 http 链接。App Links 是其中一种受验证的形态：应用声明 http 或 https 的 host 并通过 assetlinks.json 证明域名归属，验证通过后系统把链接直接交给应用，不再询问。自定义 scheme 没有归属校验，任何应用都能抢注；未验证的 http 链接会走选择器。生产环境应优先用 App Links。",
      },
      {
        q: "autoVerify 验证失败的常见原因有哪些？",
        level: "高频",
        a: "常见有五类：assetlinks 地址有重定向或返回非 200；Content-Type 不是 application/json；证书指纹与实际签名不一致，尤其是 Play App Signing 与本地调试证书混用；manifest 声明的某个 host 没有出现在文件里，导致整体失败；设备网络无法访问该域名，被代理或企业网络拦截。逐项用 curl 与 pm get-app-links 对照，比反复重装有效。",
      },
      {
        q: "多个应用声明同一个 host，会发生什么？",
        level: "进阶",
        a: "如果多个应用都通过了验证，系统会把它们都视为合法处理者，通常由用户选择，或在某些版本上按优先级与安装顺序决定，行为不适合作为设计依赖。若只有一个通过验证，链接直接进入该应用。若都未通过，则退回选择器与浏览器。对业务来说，不应该假设自己一定独占某个域名，落地页要能处理「被别的应用接走」的情况，例如通过浏览器兜底。",
      },
      {
        q: "从深链进入后，返回键应该回到哪里？怎么构造？",
        level: "进阶",
        a: "应该回到链接所表达层级的上一级，而不是浏览器。做法有两种：用 TaskStackBuilder 按 parentActivityName 逐级 addNextIntentWithParentStack 再 startActivities，合成一条完整的返回栈；或使用 Navigation 组件的 deep link，让 NavController 自动生成合成栈。无论哪种，都要保证冷启动与热启动行为一致，singleTask 场景要在 onNewIntent 里重新处理并 setIntent，否则返回栈会沿用旧状态。",
      },
      {
        q: "系统是如何校验 assetlinks 的？失败后状态存在哪？",
        level: "系统",
        a: "PackageManagerService 在安装后或收到重新校验命令时，向每个声明 host 请求 well-known 文件，校验状态码、Content-Type、JSON 结构、包名与证书指纹。结果按包与 host 记录在系统的域名验证状态里，可通过 pm get-app-links 查询，并且会持久化，重启不丢。任一声明 host 失败会导致应用整体验证失败，之后即使补好文件，也要等下一次触发（重装、系统重试或手动 verify-app-links）才会更新。",
      },
      {
        q: "冷启动与热启动接收深链，处理逻辑有什么不同？",
        level: "系统",
        a: "冷启动时 Activity 不存在，链接通过 onCreate 的 Intent 传入，返回栈需要从零合成。热启动时若 Activity 已在栈中且 launchMode 为 singleTask 或 singleTop，系统不会新建实例，而是回调 onNewIntent，此时 getIntent 仍是旧值，必须调用 setIntent 更新，并重新执行路由。两种路径都要覆盖，否则会出现「第一次点对了，第二次点错页」的现象。测试时应该分别用 adb 强制停止与不停止两种方式各跑一遍。",
      },
    ],
    quiz: [
      {
        q: "App Links 的域名校验文件应放在？",
        options: [
          "https://host/assetlinks.json",
          "https://host/.well-known/assetlinks.json",
          "应用内的 assets 目录",
          "AndroidManifest 的 meta-data",
        ],
        answer: 1,
        explanation:
          "固定路径是 /.well-known/assetlinks.json，且要求 200、application/json、无重定向，否则校验失败。",
      },
      {
        q: "未通过验证的 https 深链被点击，通常会发生什么？",
        options: [
          "直接进入应用",
          "进入浏览器或弹出选择器",
          "安装应用",
          "触发系统崩溃",
        ],
        answer: 1,
        explanation:
          "没有通过域名校验时，链接不会被直接交给应用，而是回到浏览器与候选应用的选择流程。",
      },
      {
        q: "singleTask 的页面被深链热启动时，正确的做法是？",
        options: [
          "什么都不用做",
          "在 onNewIntent 中处理链接并调用 setIntent",
          "在 onResume 里重新读取旧 Intent",
          "强制重建 Activity",
        ],
        answer: 1,
        explanation:
          "热启动走 onNewIntent，getIntent 不会自动更新，必须 setIntent 后再按新链接路由。",
      },
    ],
  },
  {
    id: "ipc-broadcast-queue",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 19,
    title: "广播投递：一次 sendBroadcast 之后的排队与限流",
    subtitle: "并行与有序的差别、前台与后台队列的超时，以及静态注册为什么越来越少。",
    minutes: 45,
    difficulty: 3,
    tags: ["BroadcastReceiver", "AMS", "有序广播", "后台限制", "静态注册"],
    keyPoints: [
      "sendBroadcast 是异步的：调用方只把 Intent 交给 AMS，投递在 system_server 的队列里逐个进行。",
      "普通广播并行投递、接收者之间没有顺序；有序广播串行投递，可以修改结果或中止，但会放大时延。",
      "前台与后台广播队列分开限流，后台队列一次只派发少数几个，堆积时表现为延迟数分钟。",
      "Android 8.0 起大部分隐式广播不再接受静态注册，动态注册则必须成对注销，否则泄漏接收者。",
      "广播是有损通道：进程死亡、限流与注册失效都会让投递消失，关键状态要靠拉取对账。",
    ],
    sections: [
      {
        type: "p",
        text: "sendBroadcast 常常被当成「发个消息」：调用返回了，就以为对方收到了。实际发生的是，调用方把 Intent 交给 AMS，AMS 按注册关系找到接收者，把它们放进广播队列，再由调度器逐个投递到目标进程。整个过程是异步的，队列还分前台与后台、普通与有序，每一类都有自己的限流与超时。所以「广播延迟几分钟」「接收者没被调用」「onReceive 里做网络导致 ANR」都能从队列模型解释。它既不是点对点调用，也不是可靠的消息队列，而是介于两者之间的一条通知通道。这一节按投递模型、有序与权限、可靠性与排查三段展开，重点是把广播当成一条有损、有队列、有超时的通道，而不是一次远程调用。",
      },
      {
        type: "h",
        text: "投递模型：从 sendBroadcast 到队列",
      },
      {
        type: "p",
        text: "sendBroadcast 在调用方只做一次 binder 调用，AMS 收到后先解析出所有匹配的接收者：静态注册的在包扫描时就已登记，动态注册的挂在各自的进程记录上。解析完成后，广播被放进 BroadcastQueue，普通广播与有序广播走不同的队列，前台与后台也分开调度。普通广播并行投递，一个接收者慢不会阻塞其他人；有序广播串行投递，前一个返回后才轮到下一个，还能修改结果或中止。显式广播只查指定包，隐式广播要遍历已注册的 filter，候选越多，入队前的成本越高。调度器一次只派发有限个广播，避免大量唤醒把系统拖垮，这也解释了后台队列为什么会积压：不是广播丢了，而是在排队。",
      },
      {
        type: "table",
        headers: ["类型", "投递方式", "典型表现"],
        rows: [
          ["普通广播", "并行投递，接收者之间无序", "单个接收者慢不影响其他"],
          ["有序广播", "串行，可改结果与中止", "任一环慢会拖住后面"],
          ["前台队列", "优先调度", "超时约 10 秒，可能触发 ANR"],
          ["后台队列", "延迟调度，限流更严", "延迟数分钟，日志可见积压"],
          ["静态注册", "随包扫描登记", "隐式广播在 8.0 后大多失效"],
          ["动态注册", "随 Context 生命周期", "未注销会泄漏接收者"],
        ],
      },
      {
        type: "p",
        text: "队列的限流是刻意设计的。后台广播如果无限制地并行派发，会让大量进程同时被唤醒，CPU 与电量都受不了，所以系统一次只放行少数几个，其余的等前一个完成。等待时间一长，业务侧看到的就是「广播延迟」甚至「广播丢失」，而 dumpsys 里其实还排着队。前台队列调度更积极，但单个接收者的执行时间仍有上限，普通广播约 10 秒、后台约 60 秒，超时会在日志里留下 BroadcastQueue 相关的记录，前台场景还可能弹出 ANR。同一秒内如果有几十个广播入队，排在后面的要等前面全部完成，这也是「越忙越慢」的来源。把耗时逻辑放进 onReceive，等于用主线程去赌这个上限。",
      },
      {
        type: "h",
        text: "有序、权限与注册限制",
      },
      {
        type: "p",
        text: "有序广播适合「需要按顺序处理并汇总结果」的场景，接收者可以用 setResultCode 与 setResultData 传递结果，也可以用 abortBroadcast 终止后续投递。代价是串行：链路上任何一环慢，后面全部等待，所以有序广播不适合扇出很大的场景。权限有两个方向：发送方用 sendBroadcast 的重载要求接收者持有权限，接收方在 manifest 里用 android:permission 要求发送方持有权限，两者可以叠加。注册方式也在收紧：Android 8.0 起大部分隐式广播不再接受静态注册，Android 14 起动态注册必须显式声明 RECEIVER_EXPORTED 或 RECEIVER_NOT_EXPORTED，否则直接抛异常。这两个方向互相独立，别只配一边。这些变化都指向同一个方向：广播的暴露面要显式管理。",
      },
      {
        type: "code",
        title: "动态注册要声明导出性，并成对注销",
        language: "java",
        code: "// targetSdk 34 起，动态注册必须显式声明是否对外导出\nIntentFilter filter = new IntentFilter(ACTION_SYNC_DONE);\nContextCompat.registerReceiver(\n        this, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);\n\n// 成对注销，避免接收者泄漏\n@Override\nprotected void onDestroy() {\n    unregisterReceiver(receiver);\n    super.onDestroy();\n}",
      },
      {
        type: "p",
        text: "onReceive 跑在主线程，这是广播最常见的 ANR 来源。需要做一点异步工作时，可以调用 goAsync 拿到 PendingResult，把任务交给后台线程，处理完再 finish；但这不是无限期的许可，超时时间仍然存在，只是把同步阻塞换成了「异步也必须按时完成」。超过十秒的活应该交给 WorkManager 或前台服务，而不是硬塞进广播。goAsync 拿到的 PendingResult 只能 finish 一次，重复调用会抛异常。另一个细节是接收者的幂等：广播可能重复投递，配置变化、进程重启、重试都可能让同一件事执行两次，写入侧要用唯一键或状态机去重。",
      },
      {
        type: "h",
        text: "可靠性与排查",
      },
      {
        type: "callout",
        tone: "warn",
        title: "广播不是可靠消息",
        text: "进程被杀、后台限制、队列积压、静态注册失效，任何一种都会让投递消失，而且发送方不会收到失败通知。把广播当成「通知一下」可以，当成「必须送达」就会出问题。关键状态应该落到数据库或服务端，由接收方在启动时主动拉取对账；广播只负责触发一次「该刷新了」的提示，重复与丢失都要能容忍；如果业务无法接受丢失，就不该用广播承载状态。",
      },
      {
        type: "p",
        text: "排查广播问题，先看队列再看接收者。dumpsys activity broadcasts 能列出正在派发与排队的广播、接收者与超时记录；logcat 里搜 BroadcastQueue 与 ANR in broadcast，能区分「没投递」与「投递了但超时」；顺序反了，就会在发送方反复加重试，而问题其实在接收方的注册或执行。静态注册是否生效，可以用 dumpsys package 查 receiver 的 filter，再对照隐式广播的限制清单。如果日志里出现「Broadcast of Intent」的超时记录，先看接收者做了什么，而不是怀疑发送方。最后确认注册与注销是否成对：动态注册的接收者如果持有 Activity 或 View 的引用，泄漏的不只是对象，还有整个页面的内存。",
      },
    ],
    interview: [
      {
        q: "sendBroadcast 返回是否代表接收者已经执行？",
        level: "高频",
        a: "不代表。sendBroadcast 只是把 Intent 交给 AMS，AMS 解析接收者后放进广播队列，投递是异步的，接收者在自己的进程与主线程上执行。普通广播并行派发，有序广播串行派发，两者都不保证调用返回时已经送达。要确认是否送达，只能靠接收方回执或状态对账，不能靠 sendBroadcast 的返回值。",
      },
      {
        q: "普通广播与有序广播的核心差别是什么？",
        level: "高频",
        a: "普通广播并行投递，接收者之间没有顺序，一个慢不会影响其他人；有序广播串行投递，前一个处理完才轮到下一个，接收者可以用 setResultCode 传结果，也可以用 abortBroadcast 中止后续。串行带来确定性，也带来时延放大：链路上任何一环超时，后面的都要等。扇出大、实时性要求高的场景不适合有序广播。",
      },
      {
        q: "后台广播为什么会延迟几分钟？",
        level: "进阶",
        a: "因为后台广播队列有独立的限流。系统一次只派发少数几个广播，避免大量进程被同时唤醒，其余的排队等待；当前台有更紧急的广播时，后台队列还会让路。延迟并不等于丢失，dumpsys activity broadcasts 里能看到排队状态与已派发记录。要降低影响，应该把非紧急的触发改为 WorkManager 或拉取，而不是提高 priority 硬挤。",
      },
      {
        q: "静态注册的广播为什么越来越少？动态注册要注意什么？",
        level: "进阶",
        a: "静态注册的接收者会在包扫描时登记，应用没启动也能被拉起，容易被滥用成唤醒与常驻手段，所以 Android 8.0 起大部分隐式广播不再接受静态注册，只保留少量例外。动态注册随 Context 生命周期存在，更可控，但必须与注销成对，否则会泄漏接收者以及它持有的页面引用。Android 14 起动态注册还要显式声明 RECEIVER_EXPORTED 或 RECEIVER_NOT_EXPORTED。",
      },
      {
        q: "onReceive 里做耗时操作会怎样？goAsync 能解决吗？",
        level: "系统",
        a: "onReceive 在主线程执行，超过时限会触发广播超时，前台场景可能直接 ANR，日志里能看到 BroadcastQueue 的超时记录。goAsync 返回 PendingResult，允许把工作移到后台线程并在完成后 finish，但它只是把同步阻塞换成异步完成，超时限制仍然存在。真正超过十秒的工作应该交给 WorkManager、前台服务或 JobScheduler，广播只负责触发。",
      },
      {
        q: "如何排查「广播偶尔收不到」？",
        level: "系统",
        a: "先确认发送侧是否真的发出：看 sendBroadcast 的调用点与包名限定，避免被 setPackage 或权限拦住。再看接收侧是否注册成功：dumpsys package 查静态 receiver 的 filter，dumpsys activity broadcasts 查队列与已派发记录。然后排除限制：隐式广播的静态注册限制、后台队列延迟、应用处于 restricted standby。最后检查是否重复与丢失同时存在，把关键状态改为可对账的拉取模型。",
      },
    ],
    quiz: [
      {
        q: "sendBroadcast 返回后，接收者通常？",
        options: [
          "已经执行完毕",
          "可能还在 AMS 的队列里等待投递",
          "一定被系统丢弃",
          "只在有序广播时才未执行",
        ],
        answer: 1,
        explanation:
          "投递是异步的，sendBroadcast 只完成交接；接收者在自己的进程与主线程上执行，调用方无法从返回值判断是否送达。",
      },
      {
        q: "Android 8.0 之后，静态注册的隐式广播？",
        options: [
          "全部失效",
          "大部分不再投递，例外清单除外",
          "需要 root 才能注册",
          "自动转为动态注册",
        ],
        answer: 1,
        explanation:
          "系统保留了少量例外，其余隐式广播不再接受静态注册，目的是抑制滥用唤醒；显式广播与动态注册仍可用。",
      },
      {
        q: "接收者处理时间过长，最可能的结果是？",
        options: [
          "自动切到后台线程继续执行",
          "广播超时，前台场景可能 ANR",
          "系统自动提高进程优先级",
          "广播被转为有序广播",
        ],
        answer: 1,
        explanation:
          "onReceive 在主线程执行，超时会记录 BroadcastQueue 超时，前台场景可能直接 ANR；goAsync 也只是把完成推迟到后台。",
      },
    ],
  },
  {
    id: "ipc-uri-grant",
    domainId: "framework",
    module: "IPC 与组件",
    moduleOrder: 20,
    title: "content:// 授权：一次 grant 的边界与回收",
    subtitle: "临时 URI 权限的作用域、FileProvider 的路径约束，以及授权泄漏的几种形态。",
    minutes: 51,
    difficulty: 3,
    tags: ["FileProvider", "grantUriPermission", "ContentResolver", "URI 权限", "安全"],
    keyPoints: [
      "content:// 默认不可跨进程访问，能否读写由 provider 的导出属性、权限与逐次授权共同决定。",
      "grantUriPermission 与 Intent flag 下发的都是「URI 加 uid」的临时授权，读与写是两套独立的位。",
      "FileProvider 用 paths 声明可暴露的目录，getUriForFile 会做规范化校验，越界直接抛异常。",
      "临时授权在接收方任务结束、进程死亡或显式 revoke 时回收，长期共享必须申请持久化授权。",
      "授权泄漏多来自 root-path 暴露、把 grant 转授第三方，以及把带 token 的 URI 写进日志或剪贴板。",
    ],
    sections: [
      {
        type: "p",
        text: "content:// 看起来像一个路径，实际是一张能力凭证。URI 本身不携带权限，真正决定能不能读写的是三件事：provider 是否导出、调用方是否持有 provider 声明的读或写权限、以及是否被逐次授予了这个 URI 的访问权。第三件事最灵活也最容易出错，因为它的作用域精确到「某个 uid 对某个 URI」，既不是全局，也不会自动继承给第三方。分享图片、打开文档、导出备份都走这条路，一旦授权范围给大了，或者该回收时没回收，文件就可能被不该读的应用读走。这一节按授权模型、FileProvider 的路径约束、泄漏与回收三段展开，把「谁能读」「读多久」「怎么收回」讲清楚。",
      },
      {
        type: "h",
        text: "授权模型：URI 与 uid 的绑定",
      },
      {
        type: "p",
        text: "Provider 在 manifest 里通过 exported、permission 与 grantUriPermissions 三个属性决定访问策略。exported 为 false 时只有同 uid 能访问；为 true 时外部可访问，但仍要过 permission 检查；grantUriPermissions 为 true 才允许逐次授权。URI 权限按 uid 记录，读与写是独立的位，可以只给读。逐次授权有两种入口：一是 Intent 带 FLAG_GRANT_READ_URI_PERMISSION 或写标志，系统在启动目标时把权限授给接收方；二是调用 grantUriPermission 指定包名与模式。前者随 Intent 走，后者由调用方主动管理，两者都会被系统记录在 URI 权限表里。还有一层常被忽略：provider 的 authority 必须全局唯一，与第三方库冲突时会在安装阶段失败，而不是等到运行时才暴露。",
      },
      {
        type: "table",
        headers: ["授权方式", "作用域", "回收时机"],
        rows: [
          ["Intent 携带读标志", "Intent 的 data 或 ClipData 中的 URI", "接收方任务结束或进程死亡"],
          ["grantUriPermission", "指定包名与 URI", "显式 revoke 或重启后失效"],
          ["takePersistableUriPermission", "SAF 授权的文档或目录", "release 或卸载应用"],
          ["FileProvider 临时 URI", "paths 映射下的具体文件", "随授权一并回收"],
          ["provider 全局读写权限", "所有匹配的 URI", "权限被撤销或应用卸载"],
        ],
      },
      {
        type: "p",
        text: "多个 URI 要一起分享时，只把其中一个放进 data 是不够的，其余必须放进 ClipData，系统只会为它看得见的那些 URI 授权；SEND 系列系统会把 EXTRA_STREAM 迁移成 ClipData，自定义 action 不会，必须自己设置。使用选择器时还有一个陷阱：授权是发给最终接收方的，选择器本身不是接收方，如果中间还有一层转发，权限不会自动延续。这正是 confused deputy 的温床：A 把带 grant 的 URI 转给 B，B 再转给 C，C 拿到的是一个仍然有效的 token，却不在最初授权的意图里。正确的做法是每一跳都重新确认接收方，或者干脆不让 URI 离开自己的进程，改为由 provider 校验调用方后按需返回数据。",
      },
      {
        type: "h",
        text: "FileProvider 的路径约束",
      },
      {
        type: "p",
        text: "FileProvider 把文件系统映射成 content://，映射规则写在 res/xml 的 paths 文件里。可用的元素包括 files-path、cache-path、external-files-path、external-cache-path、external-path 与 root-path，每个元素用 name 与 path 指定一个子目录。getUriForFile 会先做规范化，确认目标文件确实落在声明的目录内，越界会直接抛 IllegalArgumentException，不会静默降级。风险最高的是 root-path，它把整个可访问的文件系统根暴露给映射，一旦 URI 构造被污染，攻击者就可能读到应用私有目录之外的文件。合理的做法是只声明真正需要分享的子目录，name 用语义化命名，避免把整个 files 目录暴露出去。",
      },
      {
        type: "code",
        title: "生成 URI、授予读权限、用完回收",
        language: "java",
        code: "// authority 与 manifest 中的声明一致，路径必须落在 paths 允许的目录内\nUri uri = FileProvider.getUriForFile(\n        this, \"com.example.app.fileprovider\", imageFile);\n\nIntent share = new Intent(Intent.ACTION_SEND)\n        .setType(\"image/jpeg\")\n        .putExtra(Intent.EXTRA_STREAM, uri)\n        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);\nstartActivity(Intent.createChooser(share, \"分享图片\"));\n\n// 显式授权给某个包时，用完要主动回收\ngrantUriPermission(\"com.example.reader\", uri,\n        Intent.FLAG_GRANT_READ_URI_PERMISSION);\n// 对方使用完毕后\nrevokeUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);",
      },
      {
        type: "p",
        text: "路径校验不只在 FileProvider 内部。Provider 收到外部传入的 URI 时，如果直接拼路径去 openFile，就要防住 ../ 这类穿越；如果按 id 查询数据库，就要确认这条记录属于调用方。很多越权读取并不是 provider 没设权限，而是 provider 信任了 URI 里的参数。另一个常见错误是把 grant 当成永久授权：接收方在下次冷启动后可能已经失去权限，表现为「第一次能打开，第二次打不开」。需要跨重启访问时，应该走 SAF 的持久化授权，并且注意系统对持久化授权数量有上限，超限会失败。对外暴露的 URI 还可以带过期时间或签名，避免被长期复用。",
      },
      {
        type: "h",
        text: "泄漏与回收",
      },
      {
        type: "callout",
        tone: "danger",
        title: "file:// 已经不能再用",
        text: "Android 7.0 起，直接对外暴露 file:// URI 会触发 FileUriExposedException，因为接收方拿到的路径没有权限约束，等于绕过了整套授权模型。迁移到 FileProvider 不是换个 API，而是换一种思维：对外只给 content:// 加临时权限，让系统记录「谁在什么时候被允许读哪个文件」。仍在用 file:// 的旧代码，要么已经崩溃，要么在用某种绕过方式，两者都应该尽快清理。",
      },
      {
        type: "p",
        text: "泄漏的形态比想象中多。把 root-path 声明进 paths，等于给所有可读文件开了一个映射入口；把带 grant 的 URI 放进剪贴板或日志，任何能读剪贴板或日志的应用都可能复用；把权限转授给第三方，等于让最初的授权意图失效；长期持有大量持久化授权而不释放，会撞上系统配额，也会在卸载重装后留下失效记录。把目录树的持久化授权转给其他应用，更可能让第三方长期读到整棵目录。回收的手段有三类：接收方任务结束或进程死亡时系统自动回收，显式调用 revokeUriPermission，以及用完后主动 releasePersistableUriPermission。授权表可以在系统侧查看，排查「为什么还能读」时，先确认是不是某次 grant 没有回收。把这一节收成三问：这个 URI 该给谁、给多久、怎么收回。第一问决定用 Intent flag 还是显式 grant，第二问决定临时还是持久化，第三问决定在哪里 revoke。三问都有明确答案时，授权边界才是闭合的；只回答第一问，剩下的两问就会变成线上「文件被读走」或「突然打不开」的事故。分享类功能尤其要在测试里覆盖「接收方冷启动后是否仍有权限」与「多 URI 是否都被授权」这两条路径。三问里有任何一问答不上来，宁可缩小授权范围，也不要用「先跑通再说」的方案。",
      },
    ],
    interview: [
      {
        q: "content:// 的权限由哪些因素决定？",
        level: "高频",
        a: "三层：provider 的 exported 决定外部能否访问，permission 决定调用方是否持有读或写权限，grantUriPermissions 决定是否允许逐次授权。逐次授权再按 uid 与 URI 记录读、写两个独立的位。任何一层不满足都会失败，表现为 SecurityException 或找不到 provider。排查时先看 manifest 声明，再看调用方权限，最后看 URI 权限表里有没有对应的临时授权。",
      },
      {
        q: "FileProvider 相比 file:// 解决了什么问题？",
        level: "高频",
        a: "file:// 把真实路径直接交给接收方，没有权限约束，Android 7.0 起会抛 FileUriExposedException。FileProvider 把文件映射成 content://，接收方必须拿到临时 URI 权限才能读，权限按 uid 与 URI 记录，可以精确到单个文件并自动回收。它还通过 paths 限制可暴露的目录，getUriForFile 做规范化校验，避免越界。代价是多了映射配置与权限管理。",
      },
      {
        q: "Intent 里带一个 URI 并加读标志，权限授给了谁？多个 URI 怎么办？",
        level: "进阶",
        a: "权限授给 Intent 的最终接收方，按 uid 记录，作用域是 data 里的那个 URI。多个 URI 通常要放进 ClipData，系统会为其中可见的 URI 一并授权；SEND 与 SEND_MULTIPLE 例外，系统会把 EXTRA_STREAM 迁移成 ClipData 并补上读标志，自定义 action 没有这层迁移，必须自己设置。使用选择器时，授权发给用户选中的目标，选择器本身不持有权限。若中间还有转发，权限不会自动延续，每一跳都要重新确认。",
      },
      {
        q: "持久化 URI 授权怎么申请与释放？有什么限制？",
        level: "进阶",
        a: "通过 SAF 的 OPEN_DOCUMENT 或 OPEN_DOCUMENT_TREE 拿到 URI 后，调用 takePersistableUriPermission 并传入读或写标志，系统会把它记录为跨重启有效的授权。释放用 releasePersistableUriPermission，卸载应用时系统也会清理。限制主要有两个：每个应用可持有的持久化授权数量有上限，超限会失败；权限绑定到具体的文档或目录树，文件被移动或删除后授权可能失效。使用前要判空并做降级。",
      },
      {
        q: "confused deputy 在 provider 场景是怎么发生的？怎么防？",
        level: "系统",
        a: "当持有权限的组件代替调用方去访问资源，却没有校验调用方是否有权时，就形成 confused deputy。典型形态是 A 把带 grant 的 URI 转给 B，B 又转给 C，C 借 B 的身份读到了本不该读的文件；或者 provider 直接信任 URI 参数拼路径，导致穿越到私有目录。防护是每一跳都校验调用方身份与数据归属，provider 侧按调用 uid 过滤结果，不把 grant 当成可转授的通行证。",
      },
      {
        q: "如何验证一个分享功能的授权边界是否闭合？",
        level: "系统",
        a: "用另一个 uid 的测试应用尝试直接 openInputStream，确认没有授权时失败；再走正常分享路径，确认成功后能读、任务结束后失效。覆盖多条路径：接收方冷启动后是否仍可读、多 URI 是否都被授权、选择器转发后权限是否仍在预期范围内、卸载重装后持久化授权是否清理。最后检查日志与剪贴板里是否出现带 token 的 URI。能在测试里稳定复现「无授权必失败」，边界才算闭合。",
      },
    ],
    quiz: [
      {
        q: "FLAG_GRANT_READ_URI_PERMISSION 授予的是？",
        options: [
          "对所有 content:// 的读权限",
          "对 Intent 中指定 URI 的临时读权限，给最终接收方",
          "永久读权限，重启后仍有效",
          "对 provider 所在目录的读权限",
        ],
        answer: 1,
        explanation:
          "授权按 uid 与具体 URI 记录，只覆盖 Intent 的 data 或 ClipData 中的 URI，且默认是临时的。",
      },
      {
        q: "在 FileProvider 的 paths 中使用 root-path 的主要风险是？",
        options: [
          "会让应用启动变慢",
          "把可访问的文件系统根暴露成映射入口",
          "只能分享图片",
          "会与 authority 冲突导致安装失败",
        ],
        answer: 1,
        explanation:
          "root-path 映射范围过大，URI 构造一旦被污染就可能读到私有目录之外的文件；应只声明必要子目录。",
      },
      {
        q: "一次分享多个文件时，正确的做法是？",
        options: [
          "把多个路径拼成一个字符串放进 data",
          "把 URI 放进 ClipData，让系统一并授权",
          "依次启动多个 Intent",
          "先复制到公共目录再传 file://",
        ],
        answer: 1,
        explanation:
          "只有 data 中的 URI 会被授权；多个 URI 必须放入 ClipData，系统才会为可见的每一项授权。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_IPC_B_CHECKS = {
  "ipc-intent-filter": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "PMS 解析隐式 Intent 时，最先用来收窄候选的是？",
      options: [
        "filter 的 priority",
        "action 对应的索引桶",
        "组件的 exported 属性",
        "调用方的签名摘要",
      ],
      answer: 1,
      explanation:
        "IntentResolver 以 action 为主键，先取出对应桶，再用 category、data 与 MIME 逐条过滤；priority 只影响排序。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "filter 只声明了 BROWSABLE，Intent 只带 DEFAULT，匹配结果是？",
      options: [
        "匹配，因为 BROWSABLE 覆盖 DEFAULT",
        "不匹配，Intent 的每个 category 都必须出现在 filter 中",
        "匹配，但会弹出选择器",
        "取决于 priority 高低",
      ],
      answer: 1,
      explanation:
        "category 的判定方向是 Intent 的每一项都要被 filter 覆盖；filter 缺 DEFAULT 就匹配不了带 DEFAULT 的启动。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "filter 声明 scheme 为 content、authority 为 media，Intent 的 URI 是 content://media/audio/1 且没有 type，结果是？",
      options: [
        "不匹配，因为没有声明 MIME",
        "匹配，已声明的 scheme 与 authority 都被满足",
        "匹配，但会降级为文件选择器",
        "不匹配，因为没有声明 path",
      ],
      answer: 1,
      explanation:
        "没有声明的维度不参与判定，声明了的必须命中；scheme 与 authority 都对上即可匹配，path 与 MIME 可缺省。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "两个应用声明同一 action，priority 分别为 10 和 0，用户未设默认，点击后最可能？",
      options: [
        "一定进入 priority 高的应用",
        "弹出选择器让用户选择",
        "随机进入一个且没有任何提示",
        "进入系统浏览器",
      ],
      answer: 1,
      explanation:
        "priority 只影响候选排序，多候选仍会走 ResolverActivity；用户的选择优先于 manifest 里的数字。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "queryIntentActivities 返回空，但 startActivity 成功，最可能的原因是？",
      options: [
        "查询结果被永久缓存",
        "包可见性过滤了查询结果，启动走了另一条解析路径",
        "目标组件没有 exported",
        "priority 设置得太低",
      ],
      answer: 1,
      explanation:
        "查询按包可见性裁剪结果，启动由 ATMS 重新解析；两者不一致时先看 queries 与 dumpsys package queries。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "自定义 action 的隐式启动在部分机型抛 ActivityNotFoundException，query 也为空，日志没有权限信息。最合理的排查顺序是？",
      options: [
        "先看 queries 与 dumpsys package queries，再核对 action 与 data 是否一致",
        "先把 priority 调高再试",
        "先把 exported 改成 false",
        "先改成 startService 绕过解析",
      ],
      answer: 0,
      explanation:
        "查询为空且无权限报错，优先怀疑包可见性；确认可见后再核对声明的 action 与 data，顺序反了会在错误层改配置。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "产品要求点击通知里的活动入口，不能被其他应用的同名 action 截走，同时要落到指定页面。最合适的做法是？",
      options: [
        "提高 priority 并保留隐式 action",
        "用 setPackage 限定本包，并直接指定组件",
        "把 action 改成空字符串",
        "改为发送广播再启动",
      ],
      answer: 1,
      explanation:
        "setPackage 把候选收敛到单包，显式组件进一步消除歧义；priority 与广播都不能保证落点。",
    },
  ],

  "ipc-explicit-implicit": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "显式 Intent 相比隐式，最关键的差别是？",
      options: [
        "不经过 filter 解析，目标由 ComponentName 确定",
        "启动速度一定更快",
        "不需要 exported 属性",
        "完全不受权限检查",
      ],
      answer: 0,
      explanation:
        "显式路径直接定位组件，结果确定；exported 与权限仍然生效，速度也不由显式与否决定。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "targetSdk 31 的应用，组件带 intent-filter 但未写 android:exported，结果是？",
      options: ["默认导出", "默认不导出", "安装失败", "运行时抛 SecurityException"],
      answer: 2,
      explanation:
        "Android 12 起带 filter 的组件必须显式声明 exported，缺失会在安装阶段直接失败。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "组件声明了 normal 级自定义权限，外部应用要启动它需要？",
      options: [
        "用户手动授权",
        "在 manifest 里声明该权限即可",
        "必须同签名",
        "必须 root",
      ],
      answer: 1,
      explanation:
        "normal 权限声明即得，几乎不构成防护；真正可靠的是 signature 级权限加调用方身份校验。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "把外部传入的 Intent 直接 startActivity，最可能被利用成？",
      options: [
        "内存泄漏",
        "intent 重定向，借本应用 uid 启动私有组件",
        "ANR",
        "冷启动变慢",
      ],
      answer: 1,
      explanation:
        "外部 Intent 的 component 与 flags 由攻击者控制，直接转发等于把启动能力借出去，可绕过 exported 限制。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "allowTaskReparenting 与相同 taskAffinity 组合的风险是？",
      options: [
        "task 被恶意 Activity 插入，显示伪造界面",
        "应用无法启动",
        "通知无法展示",
        "binder 线程被耗尽",
      ],
      answer: 0,
      explanation:
        "task 归属可被 affinity 与 reparent 改写，攻击者可把伪造页面塞进受害者 task，形成 task 劫持。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "分享入口收到外部 Intent，读取其中的 url extra 后直接打开 WebView。要同时防重定向与钓鱼，最合理的组合是？",
      options: [
        "校验调用方签名，并对 url 做 scheme 与 host 白名单后再加载",
        "只在 WebView 里禁用 JavaScript",
        "把 url 存进静态变量供下次使用",
        "提高 Activity 的 priority",
      ],
      answer: 0,
      explanation:
        "身份校验解决「谁在调用」，白名单解决「能加载什么」；禁用 JS 与 priority 都无法约束跳转目标。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "需要让同一签名体系下的另一个应用启动某个页面，但不能让任意应用启动，最合适的方案是？",
      options: [
        "exported=true 且不设权限",
        "exported=true 加 signature 级权限",
        "exported=false 并改为发送广播",
        "exported=true 并校验包名前缀",
      ],
      answer: 1,
      explanation:
        "signature 权限只对同签名应用开放，是平台内共享的可靠边界；包名前缀可以被伪造，广播也不解决导出问题。",
    },
  ],

  "ipc-bundle-size": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "binder 事务使用的 1MB 空间属于？",
      options: [
        "每个 binder 线程独享",
        "每个进程的映射区，所有事务共享",
        "每次事务独立分配",
        "system_server 全局唯一",
      ],
      answer: 1,
      explanation:
        "映射区按进程建立，进出该进程的事务共用，因此并发事务会互相挤占，单次不大也可能失败。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "TransactionTooLargeException 抛在调用方，最可能的原因是？",
      options: [
        "调用方 Java 堆不足",
        "接收方映射区被本次或并发事务占满",
        "CPU 频率过低",
        "目标进程已经崩溃",
      ],
      answer: 1,
      explanation:
        "异常表示事务数据无法放进接收方缓冲区，可能来自本次体积，也可能来自同进程内并发的大事务。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "onSaveInstanceState 的 Bundle 为什么会触发 TransactionTooLargeException？",
      options: [
        "它被写入磁盘",
        "它跨 binder 交给 system_server 暂存",
        "它会被 GC 回收",
        "它必须被压缩",
      ],
      answer: 1,
      explanation:
        "状态 Bundle 要序列化后交给 system_server，占用对方映射区；体积过大就在 stop 阶段失败。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "把 2MB 的列表放进 Intent，最先付出的代价通常是？",
      options: [
        "磁盘 IO",
        "主线程序列化与两次复制带来的延迟和内存峰值",
        "网络请求",
        "数据库锁",
      ],
      answer: 1,
      explanation:
        "Intent 在调用方与目标之间跨两次 binder，数据被序列化并复制两遍，延迟与内存峰值都落在关键路径上。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "跨进程传一个大文件，最合适的做法是？",
      options: [
        "Base64 后放进 Bundle",
        "用 FileProvider 生成 URI 并授予临时读权限",
        "存进静态变量",
        "写进 SharedPreferences",
      ],
      answer: 1,
      explanation:
        "URI 加临时权限只传句柄，数据留在文件系统；Base64 会放大体积，静态变量跨进程无效。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "页面转屏后偶发状态丢失，logcat 里有 TransactionTooLargeException。最应优先处理的是？",
      options: [
        "关闭转屏",
        "把大列表从 savedInstanceState 移出，改为按 id 重新加载",
        "加大 Java 堆",
        "把 launchMode 改成 singleInstance",
      ],
      answer: 1,
      explanation:
        "根因是状态体积超过 binder 配额，瘦身状态才是修复；关闭转屏只是掩盖，堆大小与配额无关。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "列表页把整页数据通过 Intent 传给详情页，启动偶发失败。既要保留详情页独立启动能力，又要稳定，最合理的是？",
      options: [
        "只传 id，详情页自行拉取并做缓存",
        "压缩后放进 Bundle",
        "拆成多次 Intent 依次发送",
        "改用静态缓存并传下标",
      ],
      answer: 0,
      explanation:
        "只传标识把跨进程数据量降到最小，详情页仍可独立启动；压缩只是延后失败，多次发送与静态缓存都不可靠。",
    },
  ],

  "ipc-deeplink": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "从浏览器点击一个声明了 BROWSABLE 的 https 链接，系统第一步做什么？",
      options: [
        "直接启动应用",
        "按 action、category 与 data 解析候选组件",
        "先请求 assetlinks.json",
        "读取应用内的路由表",
      ],
      answer: 1,
      explanation:
        "系统先解析 intent-filter 决定谁来接；assetlinks 是安装后的域名验证，路由表属于应用内逻辑。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "assetlinks.json 必须满足的条件不包括？",
      options: [
        "返回 200 状态码",
        "Content-Type 为 application/json",
        "校验过程没有重定向",
        "文件放在应用的 assets 目录",
      ],
      answer: 3,
      explanation:
        "校验文件必须部署在域名的 well-known 路径下，由系统在线请求；放在应用内无法证明域名归属。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "manifest 声明了三个 host，其中一个校验失败，结果通常是？",
      options: [
        "只有该 host 失效",
        "整个应用退回未验证状态",
        "系统自动重试直到成功",
        "应用无法安装",
      ],
      answer: 1,
      explanation:
        "验证以应用为单位，任一声明 host 失败就整体失败，所有链接都不再直接进入应用。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "path、pathPrefix、pathPattern 三者的关系，描述正确的是？",
      options: [
        "可以在同一个 data 里叠加使用",
        "只能选一个，按具体程度参与判定",
        "pathPrefix 支持通配符",
        "path 匹配不区分大小写",
      ],
      answer: 1,
      explanation:
        "三者互斥，只能声明一个；path 精确匹配、pathPrefix 是前缀、pathPattern 支持通配，path 区分大小写。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "singleTask 页面被深链热启动时，必须做什么？",
      options: [
        "重建 Activity 实例",
        "在 onNewIntent 中处理链接并调用 setIntent",
        "清空返回栈",
        "把 launchMode 改成 standard",
      ],
      answer: 1,
      explanation:
        "热启动不会新建实例，getIntent 仍是旧值；必须 setIntent 后再按新链接路由，否则会停在旧页面。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "应用上线后链接全部退回浏览器，pm get-app-links 显示 legacy_failure。最应先查的是？",
      options: [
        "证书指纹与线上签名是否一致，以及所有声明 host 是否都有记录",
        "用户的默认浏览器设置",
        "Activity 的 launchMode",
        "应用的 targetSdk 版本",
      ],
      answer: 0,
      explanation:
        "legacy_failure 表示域名校验未通过，最常见的是 Play 签名与本地证书不一致，或某个 host 缺失记录。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "从深链直接进入商品详情，用户按返回却回到浏览器。最合理的修复是？",
      options: [
        "把详情页改成 singleInstance",
        "用 TaskStackBuilder 按 parentActivityName 合成返回栈",
        "在详情页拦截返回键并退出应用",
        "禁用 App Links 改用自定义 scheme",
      ],
      answer: 1,
      explanation:
        "返回栈需要应用自己合成，TaskStackBuilder 或 Navigation 的 deep link 能把列表页补进栈中；其余做法只是掩盖。",
    },
  ],

  "ipc-broadcast-queue": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "sendBroadcast 返回后，接收者一定已经执行了吗？",
      options: [
        "是，binder 调用返回即代表送达",
        "否，投递是异步的，接收者还在队列里排队",
        "只有有序广播才是同步的",
        "取决于接收者是否静态注册",
      ],
      answer: 1,
      explanation:
        "sendBroadcast 只完成与 AMS 的交接，解析与投递都在 system_server 侧异步进行，返回值不能证明送达。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "普通广播与有序广播的关键差别是？",
      options: [
        "普通广播并行无序，有序广播串行且可中止",
        "普通广播不走 binder",
        "有序广播只能静态注册",
        "普通广播不能携带权限",
      ],
      answer: 0,
      explanation:
        "普通广播并行派发、接收者之间没有顺序；有序广播串行派发，可以修改结果或中止后续投递。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "后台广播延迟数分钟才被处理，最可能的原因是？",
      options: [
        "后台队列限流，一次只派发少数几个",
        "广播被系统永久丢弃",
        "接收者没有声明权限",
        "Intent 的体积超过了 1MB",
      ],
      answer: 0,
      explanation:
        "后台队列为避免唤醒风暴而限流，广播在排队而不是丢失；dumpsys activity broadcasts 能看到排队状态。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Android 14 起，动态注册广播接收者必须？",
      options: [
        "显式声明 RECEIVER_EXPORTED 或 RECEIVER_NOT_EXPORTED",
        "使用静态注册代替",
        "声明 READ_PHONE_STATE 权限",
        "把接收者放在独立进程",
      ],
      answer: 0,
      explanation:
        "未声明导出性会直接抛异常，目的是逼开发者明确广播的暴露面；静态注册并不能替代。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "把广播当作「必须送达」的通道，主要问题是？",
      options: [
        "只能传字符串",
        "有损：进程死亡、限流与注册失效都会丢，且没有失败通知",
        "必须加密传输",
        "只能在前台使用",
      ],
      answer: 1,
      explanation:
        "广播没有投递保证，也没有失败回执；关键状态应落到可对账的存储，由接收方主动拉取。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "需要在收到广播后做 3 秒的同步上传，同时避免 ANR，最合理的做法是？",
      options: [
        "直接在 onReceive 里同步上传",
        "调用 goAsync 交给后台线程，并在时限内 finish",
        "改成静态注册",
        "改成有序广播并提高 priority",
      ],
      answer: 1,
      explanation:
        "goAsync 能把工作移出主线程，但仍受广播时限约束；直接同步会阻塞主线程，静态注册与 priority 都不解决执行时长。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "用户反馈「同步完成通知偶尔不来」，日志没有异常。最合理的排查与修复组合是？",
      options: [
        "先看 dumpsys activity broadcasts 与静态注册限制，再把关键状态改为启动时拉取对账",
        "连续重发十次广播",
        "把接收者改成 exported 并提高 priority",
        "把广播改成有序广播以保证送达",
      ],
      answer: 0,
      explanation:
        "先确认是没发、没注册还是被限流，再用可对账的拉取兜底；重发与提高 priority 都不能提供投递保证。",
    },
  ],

  "ipc-uri-grant": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "content:// 能否被其他应用读取，取决于？",
      options: [
        "URI 是否以 content 开头",
        "provider 的导出属性、权限与逐次授权",
        "文件系统上的可读位",
        "两个应用是否在同一进程",
      ],
      answer: 1,
      explanation:
        "访问由 exported、permission 与 grantUriPermissions 共同决定，再叠加按 uid 与 URI 记录的临时授权。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "FLAG_GRANT_READ_URI_PERMISSION 的作用域是？",
      options: [
        "所有 content URI",
        "Intent 的 data 或 ClipData 中的 URI，按 uid 记录",
        "provider 所在的整个目录",
        "应用的私有目录",
      ],
      answer: 1,
      explanation:
        "授权精确到具体 URI 与接收方 uid，读与写是两个独立的位，不会扩散到其他文件。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "FileProvider 的 getUriForFile 遇到 paths 之外的路径会？",
      options: [
        "静默返回 null",
        "抛 IllegalArgumentException",
        "自动加入映射",
        "降级为 file://",
      ],
      answer: 1,
      explanation:
        "它会做规范化校验，越界直接抛异常而不是降级，避免把未声明的目录暴露出去。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "临时 URI 授权通常在什么时候回收？",
      options: [
        "授权后立即回收",
        "接收方任务结束、进程死亡或显式 revoke 时",
        "只在设备重启时",
        "永不回收",
      ],
      answer: 1,
      explanation:
        "Intent 携带的临时授权随接收方任务或进程结束而失效；显式 grant 需要主动 revoke。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "下列哪种做法最容易造成授权泄漏？",
      options: [
        "只声明必要的子目录",
        "使用 root-path 并把带 token 的 URI 写进日志",
        "用完调用 revokeUriPermission",
        "用 ClipData 传递多个 URI",
      ],
      answer: 1,
      explanation:
        "root-path 把映射范围扩到文件系统根，URI 进日志后又可被其他应用读取，两者叠加就是典型的越权入口。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "分享图片给社交应用后，对方反馈偶尔打不开。最可能的原因是？",
      options: [
        "没有随 Intent 授予读权限，或授权在转发链条中断了",
        "图片分辨率太高",
        "provider 没有设置 exported",
        "应用没有网络权限",
      ],
      answer: 0,
      explanation:
        "读标志必须随 Intent 一起传，data 与 ClipData 中的 URI 才会被授权；中间多一层转发，权限不会自动延续。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "需要让文档编辑应用长期访问用户选中的目录，正确做法是？",
      options: [
        "每次启动重新授予临时 URI",
        "通过 SAF 获取目录并 takePersistableUriPermission，用完释放",
        "把目录复制到公共存储",
        "把 file:// 路径直接发给对方",
      ],
      answer: 1,
      explanation:
        "持久化授权可以跨重启，且绑定用户选中的目录；复制文件会带来同步问题，file:// 已被禁止。",
    },
  ],
};

export const FRAMEWORK_PLUS2_IPC_B_CAPSTONES = {
  "ipc-intent-filter": {
    title: "场景：活动页链接被截走与偶发打不开",
    scenario:
      "电商 App 的活动页用自定义 action 暴露，首页 banner、推送与站内消息三个入口都通过隐式 Intent 启动。灰度后出现三类反馈：部分用户点 banner 后进了竞品应用；部分渠道的链接直接抛出 ActivityNotFoundException；还有用户每次都要在弹框里手动选一次才进入活动页。排查发现首页用的是纯 action 启动，推送里带了 setPackage，站内消息则两者都没有；活动页的 filter 声明了自定义 action、DEFAULT 与 BROWSABLE，但部分渠道的链接带了 data 的 scheme，filter 里没有对应声明；priority 被同事调到了 100。",
    questions: [
      {
        q: "要确认活动页是否被其他应用的同名 action 抢走，最直接的证据是？",
        options: [
          "用 dumpsys package 查看声明了同一 action 的包、priority 与组件",
          "查看应用自己的堆内存占用",
          "统计 CPU 使用率的变化",
          "检查通知渠道是否被关闭",
        ],
        answer: 0,
        explanation:
          "组件声明与 priority 直接决定候选集合，dumpsys package 能把「谁在竞争」列清楚，是定位抢注的第一手证据。",
      },
      {
        q: "要同时解决「被截走」与「部分机型找不到」，最合理的组合是？",
        options: [
          "继续提高 priority 并保留纯隐式启动",
          "内部入口改为显式组件，对外入口用 App Links 或 setPackage 收窄",
          "把 action 改成空字符串",
          "把活动页 exported 改成 false 并继续隐式启动",
        ],
        answer: 1,
        explanation:
          "显式组件消除内部歧义，App Links 或 setPackage 把外部候选收敛；priority 不影响匹配，exported=false 会让外部入口彻底不可用。",
      },
      {
        q: "上线前最有价值的回归方式是？",
        options: [
          "只在最新款机型上人工点一次",
          "在多机型上覆盖三个入口，安装竞品后重试，并断言最终落点",
          "用 monkey 随机点击十分钟",
          "只看崩溃平台的崩溃率",
        ],
        answer: 1,
        explanation:
          "多入口加竞品共存的场景能同时暴露候选歧义与可见性问题，断言落点比随机点击更能量化结果。",
      },
    ],
  },
  "ipc-explicit-implicit": {
    title: "场景：分享入口被当成跳板",
    scenario:
      "资讯 App 的分享面板支持外部应用把内容「分享到」本应用，入口 Activity 声明了 exported=true 与一个自定义 action。安全团队在渗透测试中发现，构造一个带特定 extra 的 Intent，可以借该 Activity 的 uid 启动应用内一个未导出的设置页，并读取其中的缓存路径。进一步检查发现，入口代码把收到的 Intent 原样交给了 startActivity，组件只声明了 normal 级权限，taskAffinity 沿用了默认值且开启了 allowTaskReparenting。",
    questions: [
      {
        q: "要确认还有哪些组件对外可见，最直接的做法是？",
        options: [
          "用 dumpsys package 查看组件的 exported 与 permission 声明",
          "查看应用的堆内存快照",
          "统计启动耗时分布",
          "检查通知的展示数量",
        ],
        answer: 0,
        explanation:
          "组件是否导出、是否受权限保护都写在 manifest 并经 PMS 解析，dumpsys package 能一次列全。",
      },
      {
        q: "要堵住借 uid 启动私有组件的路径，最合理的修复是？",
        options: [
          "在 WebView 里禁用 JavaScript",
          "不转发外部 Intent，解析出数据后用显式组件重新构造",
          "给 APK 做加固并混淆类名",
          "把入口 Activity 的 priority 调高",
        ],
        answer: 1,
        explanation:
          "重定向的根因是原样转发，重建 Intent 并显式指定目标才能切断攻击者控制 component 的能力；加固与 priority 都不解决。",
      },
      {
        q: "灰度阶段如何验证边界已经闭合？",
        options: [
          "只跑一遍单元测试",
          "用另一个 uid 的测试应用尝试启动未导出组件与传入构造的 Intent，断言被拒",
          "只看崩溃平台的日活",
          "让测试同学手工点一遍分享",
        ],
        answer: 1,
        explanation:
          "跨 uid 的负向测试能直接验证 exported、权限与重定向防护是否生效，手工点击与崩溃率都覆盖不到攻击路径。",
      },
    ],
  },
  "ipc-bundle-size": {
    title: "场景：详情页转屏后偶发白屏",
    scenario:
      "商品详情页在转屏或从后台恢复时偶发白屏，崩溃平台显示 TransactionTooLargeException，堆栈落在 stop 阶段。页面把商品标题、图集、规格列表与推荐位一次性放进 savedInstanceState，图集是本地缓存的 Bitmap 数组，规格列表有上百条。灰度期间白屏率与机型和内存压力相关，低端机更明显；同一页面从通知冷启动时反而正常，因为那条路径不经过状态保存。团队此前已经把 launchMode 改成 singleTask，问题依旧。",
    questions: [
      {
        q: "要定位是哪些数据把状态撑大，最有效的做法是？",
        options: [
          "对 savedInstanceState 做 Parcel 序列化并记录 dataSize，按字段与页面聚合",
          "用 CPU Profiler 抓主线程火焰图",
          "统计网络请求的响应体大小",
          "查看磁盘剩余空间",
        ],
        answer: 0,
        explanation:
          "体积问题要用字节数说话，Parcel.dataSize 能直接量化每个字段的贡献，比猜测哪个列表大更可靠。",
      },
      {
        q: "最合理的修复组合是？",
        options: [
          "关闭转屏并禁止后台恢复",
          "状态只保留 id、滚动位置与筛选条件，图集与列表按 id 重新加载",
          "把 Java 堆上限调大",
          "把详情页改成 singleInstance 避免重建",
        ],
        answer: 1,
        explanation:
          "状态瘦身针对根因，且保留可恢复性；关闭转屏与改 launchMode 只是绕过重建，堆大小与 binder 配额无关。",
      },
      {
        q: "怎样防止同类问题再次出现？",
        options: [
          "在 CI 中对关键页面的状态与 Intent 体积设上限并断言",
          "只依赖崩溃平台的告警",
          "每次发版前手工转屏十次",
          "把 targetSdk 降到旧版本",
        ],
        answer: 0,
        explanation:
          "体积是可量化的，把它变成 CI 断言能在合入前拦住回归；告警与手工测试都滞后且不稳定。",
      },
    ],
  },
  "ipc-deeplink": {
    title: "场景：活动深链全部退回浏览器",
    scenario:
      "市场部投放了带 https 链接的短信与信息流广告，链接指向商品详情。上线当天大量用户点击后停留在浏览器，少量用户能看到应用选择器。pm get-app-links 显示 legacy_failure，assetlinks 地址可以访问，但返回 302 跳到了带 www 的域名；manifest 声明了 www 与非 www 两个 host，证书用的是 Play App Signing，本地调试证书指纹被写进了校验文件。另外，从链接进入详情后按返回，用户直接回到了浏览器。",
    questions: [
      {
        q: "要修复验证失败，最先要处理的是？",
        options: [
          "把 assetlinks 改成无重定向、Content-Type 正确，并换成线上签名指纹",
          "把 Activity 的 launchMode 改成 singleTask",
          "在应用内加一个欢迎页",
          "把 targetSdk 降到 30",
        ],
        answer: 0,
        explanation:
          "302 与错误指纹都会让校验失败，且任一 host 失败会导致整体失败；launchMode 与 targetSdk 都不影响域名验证。",
      },
      {
        q: "要修好「返回回到浏览器」，最合理的做法是？",
        options: [
          "在详情页拦截返回键并退出应用",
          "用 TaskStackBuilder 按 parentActivityName 合成返回栈",
          "把详情页改成 singleInstance",
          "禁用 App Links 改用自定义 scheme",
        ],
        answer: 1,
        explanation:
          "返回栈需要应用合成，把列表页补进栈中；拦截返回与 singleInstance 都会让导航更不可预测。",
      },
      {
        q: "链接参数里带了商品 id 与跳转地址，正确的处理方式是？",
        options: [
          "直接信任 id 并下单",
          "把跳转地址直接交给 WebView 打开",
          "用 id 向服务端确认归属与权限，跳转地址走白名单",
          "把参数全部放进 Intent extras 供后续页面使用",
        ],
        answer: 2,
        explanation:
          "App Links 只证明域名归属，不证明参数可信；资源归属要服务端确认，跳转目标要白名单约束。",
      },
    ],
  },
  "ipc-broadcast-queue": {
    title: "场景：同步完成的广播偶尔不来",
    scenario:
      "笔记应用在同步完成后发送一条应用内广播，列表页收到后刷新，同时弹一个「同步完成」的提示。灰度后出现三类反馈：部分用户同步成功但列表不刷新；少数用户看到提示延迟了几分钟；还有用户在同步大文件时应用直接 ANR。代码里列表页在 onStart 注册、onStop 注销接收者，onReceive 中同步读取数据库并上传埋点；广播用隐式 action 发送，没有限定包名；同步任务在后台完成时，列表页往往已经注销了接收者。",
    questions: [
      {
        q: "要判断广播是没发出、没注册还是被限流，最直接的证据是？",
        options: [
          "dumpsys activity broadcasts 查看队列、已派发记录与接收者",
          "查看应用的内存占用曲线",
          "统计数据库的读写次数",
          "检查通知渠道是否被关闭",
        ],
        answer: 0,
        explanation:
          "队列与投递记录能区分「没到」与「在排队」，接收者列表能确认注册是否生效，是排查广播问题的第一手证据。",
      },
      {
        q: "要消除 onReceive 造成的 ANR，同时保留刷新能力，最合理的做法是？",
        options: [
          "把数据库读取与上传都留在 onReceive，但提高进程优先级",
          "onReceive 只做轻量通知，重活交给 WorkManager 或后台线程并限时完成",
          "改成有序广播让系统等待",
          "把接收者声明为 exported 以加快调度",
        ],
        answer: 1,
        explanation:
          "广播只负责触发，耗时工作移到受管理的后台任务；提高优先级、改有序广播或导出都不能绕过主线程时限。",
      },
      {
        q: "要保证「同步完成后列表最终一定刷新」，最可靠的组合是？",
        options: [
          "广播重发三次并加延迟",
          "把广播改成粘性广播",
          "状态落库，列表在 onStart 时拉取对账，广播仅作为即时触发",
          "提高广播 priority 并使用前台队列",
        ],
        answer: 2,
        explanation:
          "广播没有投递保证，最终一致性要靠可对账的状态与主动拉取；重发、粘性与 priority 都无法保证送达。",
      },
    ],
  },

  "ipc-uri-grant": {
    title: "场景：导出的备份文件被越权读取",
    scenario:
      "工具应用支持把配置导出为文件并分享给其他应用，自带一个 ContentProvider 负责读取备份目录。安全审计发现，一个没有获得任何授权的应用可以构造 content URI 读到备份目录之外的文件；日志里还能看到完整的 URI 被打印。检查发现 provider 声明了 exported=true 却没有组件权限，实现里直接把 URI 的 path 拼到根目录后调用 openFile；FileProvider 的 paths 还声明了 root-path，另一个分享入口在收到外部 URI 后也没有做规范化校验。",
    questions: [
      {
        q: "要确认越权读取是否真实存在，最直接的做法是？",
        options: [
          "用另一个 uid 的测试应用在没有授权时尝试 openInputStream，并对照 URI 权限表",
          "查看应用的 CPU 占用",
          "统计分享按钮的点击量",
          "检查通知栏是否有常驻通知",
        ],
        answer: 0,
        explanation:
          "越权是权限边界问题，必须用不同 uid 做负向验证；CPU 与点击量都无法反映授权是否生效。",
      },
      {
        q: "要同时修掉越权与路径穿越，最合理的组合是？",
        options: [
          "关闭 FileProvider，改回 file://",
          "去掉 root-path，并在两个入口都校验调用方与规范化后的路径",
          "把文件名改成随机字符串",
          "把 provider 的 exported 设为 false 但继续分享",
        ],
        answer: 1,
        explanation:
          "映射范围与入口校验要同时收紧；file:// 已被禁止，exported=false 会让正常分享也失效。",
      },
      {
        q: "上线前的安全回归应覆盖哪些点？",
        options: [
          "只跑一次正常的分享流程",
          "无授权必失败、任务结束后失效、多 URI 都被授权、日志不含带 token 的 URI",
          "只看崩溃率是否下降",
          "只在 Android 最新版本上验证",
        ],
        answer: 1,
        explanation:
          "授权边界要同时验证正向可用与负向被拒，并检查日志泄漏；单条正向流程与崩溃率都不足以证明边界闭合。",
      },
    ],
  },
};
