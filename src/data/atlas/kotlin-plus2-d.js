// Native Atlas · Kotlin / KMP 领域 · 跨端工程扩容（D 组）
// 模块「跨端工程」补六章：XCFramework 产物、Swift 侧 API 表面、CocoaPods 与 SPM、
// CMP 的 iOS 宿主、CMP 桌面端进程与分发、KMP 的 CI 矩阵与产物发布。
// 与同批 C 组的分工：C 组讲共享层内部（状态、数据、组件），D 组只讲「共享代码出了模块之后」
// 的产物、链接、宿主与流水线，不复述语言机制与运行时原理。
// 每章 12 个内容块（3 个非 sub 标题、1 段 Kotlin 代码、1 张表、1 个 callout、1 个清单），
// 7 道章节检查：keyPoint 0..4 各一道，keyPoint 5/6 为跨知识点综合题，三个章节均至少覆盖一次。
// 全部使用普通字符串，避免模板字面量；代码为示意，省略 import 与样板。

export const KOTLIN_PLUS2_D_TOPICS = [
  {
    id: "kmp-ios-framework",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "KMP 产出 iOS 二进制：XCFramework 的构建矩阵与链接约束",
    subtitle: "共享代码到 iOS 要过三关：target 矩阵、链接方式、符号与调试信息。",
    minutes: 40,
    difficulty: 3,
    tags: ["XCFramework", "Kotlin/Native", "静态链接", "符号导出", "dSYM"],
    keyPoints: [
      "XCFramework 是「每个平台与架构一份」的容器，产物形状由 target 集合决定，而不是由 Kotlin 代码决定",
      "静态与动态 framework 改变链接时机、加载方式与包体；同一模块混用会让符号重复出现",
      "Kotlin/Native 默认导出所有 public 声明，导出面就是 Swift 侧的 API 面，收敛要从可见性做起",
      "dSYM 必须与二进制严格对应并随归档上传，否则线上崩溃栈只剩地址与偏移",
      "可复现构建要求 Kotlin 版本、target 列表、Xcode 版本与链接参数同时固定，并在 CI 断言产物架构",
    ],
    sections: [
      {
        type: "p",
        text: "共享模块在 iOS 上的交付物不是源码，而是一个可被 Xcode 链接的二进制：framework 或 XCFramework。工程上的难点不在「能不能编出来」，而在三件事能否同时成立——产物覆盖所有需要运行的架构，链接方式与宿主工程一致，线上出问题时手里有符号可查。这三件事分别由 target 矩阵、静态与动态的选择、调试信息决定；任何一项缺失，都会在集成后期以找不到符号、上架被拒、崩溃栈只有地址的形式出现。把产物当成需要版本化与验收的交付件，而不是构建目录里的副产物，是这一章的前提。在只维护一份 Kotlin 代码的前提下，iOS 侧要复用的能力越多，产物边界就越重要：哪些符号允许宿主看到、哪些只是内部实现、哪些行为依赖平台版本，都必须提前决定。这份决定最好落在构建脚本与导出注解上，而不是散落在接入文档里：文档会过期，脚本与注解不会。",
      },
      { type: "h", text: "target 矩阵决定产物形状" },
      {
        type: "p",
        text: "Kotlin/Native 为每个 target 单独编译一次，产物按平台与架构切分：iosArm64 对应真机，iosSimulatorArm64 对应 Apple Silicon 模拟器，iosX64 对应 Intel 模拟器。三者不能塞进同一个 fat framework 上架，因为带模拟器切片的二进制会被 App Store 拒绝；正确做法是用 XCFramework 把每个平台的切片装进一个容器，由 Xcode 在构建时按运行环境挑。target 列表一改，CI 的构建时间、缓存键与产物校验都要跟着改，所以它应该只写在一处，由脚本读取后生成矩阵，而不是散落在多个 gradle 文件里各自维护。模拟器切片用于开发和自动化测试，真机切片用于归档与上架，两条链路应该共用同一份 target 定义，否则很容易出现模拟器能跑、真机链接失败的错位。命名与目录同样要稳定：路径一旦被宿主工程写死，改名就是一次全员改造，版本升级时最容易在这里产生无谓的联调。产物校验至少要看架构列表与最小系统版本，只确认文件存在远远不够。",
      },
      {
        type: "code",
        title: "用同一个 XCFramework 容器收集三个 iOS 切片",
        language: "kotlin",
        code:
          "val sharedXcf = XCFramework(\"Shared\")\n" +
          "\n" +
          "kotlin {\n" +
          "    listOf(iosArm64(), iosSimulatorArm64(), iosX64()).forEach { target ->\n" +
          "        target.binaries.framework {\n" +
          "            baseName = \"Shared\"\n" +
          "            isStatic = true\n" +
          "            sharedXcf.add(this)\n" +
          "        }\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "// 产物：build/XCFrameworks/release/Shared.xcframework\n" +
          "// 直接嵌进 Xcode 工程时改用 embedAndSignAppleFrameworkForXcode",
      },
      {
        type: "p",
        text: "静态与动态的选择会一路影响链接、启动与包体。isStatic 为 true 时，framework 只是一份静态库加 modulemap，代码在宿主链接阶段并入可执行文件，启动没有额外的 dyld 加载，但每个宿主 target 都会复制一份，主 App 与扩展同时链接时体积翻倍。动态 framework 需要 Embed and Sign，加载发生在启动路径上，数量一多就会拉长冷启动，还会引入重复的 Swift 运行时。两种方式不能在同一模块上混用：同一个静态库被两个动态 framework 同时链接，链接器会报 duplicate symbol，而这类错误往往只在真机归档时才暴露。还有一层容易忽略：静态库里的 Objective-C 分类不会自动加载，宿主需要加 -ObjC 或 -all_load，否则运行期表现为方法不响应。符号可见性也要配合：静态链接后未使用的符号仍可能被导出，链接参数里显式隐藏内部符号，能同时减小符号表与冲突概率。",
      },
      {
        type: "table",
        headers: ["形态", "链接时机", "包体", "启动开销", "主要风险"],
        rows: [
          ["静态 framework", "宿主链接期并入", "随 target 复制", "无", "多扩展重复、符号重复"],
          ["动态 framework", "启动时 dyld 加载", "一份共享", "有加载开销", "Embed 缺失、Swift 运行时重复"],
          ["CocoaPods 静态 pod", "pod 链接期", "随 pod 复制", "无", "use_frameworks! 配置不一致"],
          ["SPM binaryTarget", "按需链接", "一份", "取决于链接方式", "校验和与缓存不匹配"],
          ["直接嵌入 Xcode", "构建期拷贝", "随宿主", "无", "路径与签名容易漂移"],
        ],
      },
      { type: "h", text: "导出面就是 API 面" },
      {
        type: "p",
        text: "Kotlin/Native 默认把所有 public 声明导出到 Objective-C 头文件，Swift 通过 clang importer 看到的就是这份头文件。于是导出面等于 API 面：internal 不会出现，public 全部出现，连顶层工具函数也会被收进一个以文件名命名的类。导出面越大，头文件编译越慢、符号表越大、二进制兼容越难维持，因为每一个公开签名都变成了对 Swift 侧的承诺。收敛的办法是按能力划分模块：真正要给宿主用的类型才 public，其余留在 internal；需要跨模块共享又不想暴露的，拆成独立的 internal 实现模块，用一个薄门面统一导出。实际做法是给导出面划一个门面层，门面只包含宿主真正调用的类型与方法，内部实现通过组合而不是继承暴露能力。门面层的每次改动都按二进制兼容评审，导出面才是一份可维护的契约，而不是代码结构的副产品。评审清单至少包含三个问题：这个类型宿主真的需要吗、它的成员是否都能被 ObjC 表达、改动会不会让旧版 Swift 代码无法编译。",
      },
      { type: "h", text: "调试信息与可复现构建" },
      {
        type: "p",
        text: "崩溃定位依赖符号。Kotlin/Native 的栈帧在符号化之前只是一串地址，dSYM 必须与二进制严格对应；归档时如果 Xcode 剥离了 framework 的调试信息，就要确认 dSYM 一并保留并上传到崩溃平台，否则线上只能看到 Shared 加偏移。构建侧同样要可复现：Kotlin 版本、target 列表、Xcode 版本与链接参数任何一项漂移，产物的哈希都会变，缓存与校验随之失效。把这几项固定在一个版本文件里，并在 CI 里断言产物包含哪些架构，比事故之后比对二进制更省事。另一个常见坑是 bundle id：多个 framework 共用默认值会在归档时产生冲突，构建脚本应显式指定。镜像与缓存也要版本化：runner 镜像升级、konan 缓存目录变更都会改变产物，发布记录里应把它们和代码版本一起留档。断言之外再加一条：把产物哈希与 dSYM 的 UUID 写进发布元数据，出问题时能一眼对上。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "fat framework 上不了架",
        text: "含 x86_64 或模拟器切片的 fat framework 会被 App Store 拒绝，报错通常是 unsupported architectures。用 XCFramework 分发，或在归档前用 lipo 剥掉模拟器切片；后者只是临时手段，容易在下一次构建时被重新合并回来。",
      },
      {
        type: "list",
        items: [
          "duplicate symbol：静态库被两个动态 framework 同时链接，应该改依赖图而不是删代码",
          "Framework not found：Embed 与 Search Path 不一致，通常到真机归档才暴露",
          "Undefined symbol：Swift 侧没有 import 对应模块，或导出面被 internal 收掉了",
          "崩溃栈只有地址：dSYM 未随归档上传，或 UUID 与线上二进制不匹配",
          "包体异常增长：导出面包含了未使用的大模块，回到 public 声明的边界上查",
        ],
      },
    ],
    interview: [
      {
        q: "XCFramework 与 fat framework 的区别是什么？为什么模拟器架构不能上架？",
        a: "fat framework 是把多个架构的二进制用 lipo 合并成一个文件，XCFramework 则是按平台与架构分目录存放、由一份 Info.plist 描述，Xcode 在构建时按运行环境挑选合适的切片。App Store 只接受真机架构，包含 x86_64 或模拟器 arm64 切片的产物会被判为不支持架构而拒绝。XCFramework 让同一份分发包同时服务真机与模拟器，又不会把模拟器代码带进上架产物，所以它是多架构交付的标准形态；需要在归档前裁剪时，也应该在流水线里显式做，而不是靠人记得。",
        level: "高频",
      },
      {
        q: "KMP 的 iOS 产物该选静态还是动态 framework？判断依据是什么？",
        a: "先看宿主工程里已经有几个动态库：如果宿主已经有一堆动态 framework，再加一个只会继续拉长启动，静态更稳；如果共享模块被多个扩展或 App Clip 复用，动态可以只保留一份，但要接受 Embed and Sign 的维护成本。再看调试与热更新需求：静态库改动需要重链宿主，动态库替换文件即可。最后看符号冲突：静态库被两个动态 framework 同时链接必然重复定义，这种依赖图必须先理顺。多数团队从静态开始，只有在包体重复成为主要矛盾时才切动态，并且切的时候同步改 podspec 与 Xcode 的 Embed 配置。",
        level: "高频",
      },
      {
        q: "Kotlin/Native 的导出面为什么需要收敛？具体怎么收敛？",
        a: "因为导出面直接等于 Swift 侧看到的 API 面：每个 public 声明都会出现在 Objective-C 头文件里，成为头文件编译成本、符号表体积与二进制兼容承诺。收敛手段有三层：可见性层面只让面向宿主的能力 public，其余 internal；模块层面把实现拆到 internal 模块，用一个门面类导出；命名层面用 @ObjCName 与 @HiddenFromObjC 精确控制暴露的符号。还要注意顶层函数与 object 会被包成类，它们同样占导出面，最好收进有明确职责的门面对象里。",
        level: "进阶",
      },
      {
        q: "线上崩溃栈只有地址没有函数名，你会按什么顺序排查？",
        a: "先确认崩溃上报里拿到的二进制 UUID 与构建产物是否一致，不一致说明上传的 dSYM 属于另一次构建。再看 dSYM 是否随归档保留：Xcode 归档时如果剥离了 framework 的调试信息，而 dSYM 又没有单独保存，符号就永久丢失。接着确认上传链路，很多平台要求手动上传 framework 的 dSYM，只传主 App 的不够。最后才是符号化工具与地址偏移的计算。顺序不能反：UUID 对不上时，任何符号化工具都只会给出错误结果。",
        level: "进阶",
      },
      {
        q: "多个团队共用同一个共享模块，产物应该怎么发布与对齐版本？",
        a: "把它当成一个独立的交付件：版本号与 Git tag 一一对应，产物上传到统一的制品库，宿主通过版本号而不是分支引用。每次发布记录 Kotlin 版本、target 列表、Xcode 版本与校验和，宿主升级时按语义化版本判断影响面。内部再分两层：面向宿主的门面保持稳定，内部实现可以频繁变动。发布节奏上给一个稳定通道与一个预览通道，宿主团队在预览通道提前验证，避免所有团队在同一周集中升级。产物一旦发布就不再覆盖，只能追加新版本，否则缓存与校验和会互相矛盾。",
        level: "系统",
      },
      {
        q: "怎样让 iOS 产物的 CI 构建可复现？",
        a: "固定四样东西：Kotlin 与 Gradle 版本、target 列表、Xcode 版本、链接参数。前两者写进版本目录并锁定，Xcode 版本在 runner 镜像里固定而不是用 latest，链接参数集中在一处生成。缓存键要包含这四项的哈希，konan 依赖与 Gradle 缓存分开缓存。构建完成后断言产物包含哪些架构、导出了哪些符号、dSYM 是否存在，把断言放进流水线而不是靠人工检查。这样同一提交重复构建应得到相同的产物哈希，出现差异时能立刻定位到是工具链漂移还是代码变化。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "把 iosArm64、iosSimulatorArm64、iosX64 合成一个 fat framework 直接上架，最可能的结果是？",
        options: [
          "审核通过，但启动变慢",
          "被拒，因为包含模拟器架构",
          "只能跑在 Intel 模拟器上",
          "framework 体积减半",
        ],
        answer: 1,
        explanation: "上架产物不允许包含模拟器切片，含 x86_64 或模拟器 arm64 的 fat binary 会被判为不支持的架构；应使用 XCFramework 分发。",
      },
      {
        q: "isStatic 为 true 的 framework 被主 App 与一个扩展同时链接，最直接的代价是？",
        options: [
          "启动时需要 dyld 加载两次",
          "代码在每个宿主 target 中各复制一份",
          "Swift 无法 import 这个模块",
          "必须关闭 dead code stripping",
        ],
        answer: 1,
        explanation: "静态库在链接期并入可执行文件，每个宿主 target 都会各带一份代码，包体因此增加；它不产生 dyld 加载。",
      },
      {
        q: "线上崩溃栈只有 Shared 加偏移，最先应该核对的是？",
        options: [
          "Kotlin 协程版本",
          "崩溃设备的 iOS 版本",
          "dSYM 的 UUID 与二进制是否匹配",
          "是否开启了 R8",
        ],
        answer: 2,
        explanation: "符号化的前提是 dSYM 与二进制严格对应，UUID 不一致时任何符号化都会给出错误结果，其余信息都排在后面。",
      },
    ],
  },
  {
    id: "kmp-swift-interop",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "Swift 侧的 API 表面：suspend、Flow 与 sealed 的翻译规则",
    subtitle: "Kotlin 语义要经过 Objective-C 头文件，才能到达 Swift。",
    minutes: 42,
    difficulty: 3,
    tags: ["Swift 互操作", "async/await", "AsyncStream", "ObjC 导出", "API 演进"],
    keyPoints: [
      "导出经过 Objective-C 头文件，Swift 看到的类型受 ObjC 表达力限制：泛型、默认参数与重载都会失真",
      "suspend 导出为 completionHandler，Swift 可自动桥成 async，但 Task 取消不会自动传到 Kotlin 的 Job",
      "Flow 不适合直接导出，要用回调加句柄的形态适配，并在 Swift 侧包成 AsyncStream",
      "sealed class 导出为类层级，Swift 的 switch 不检查穷尽，必须显式处理未知分支",
      "导出面要按消费方语言设计：命名、错误类型、线程约束与版本演进都要写进契约",
    ],
    sections: [
      {
        type: "p",
        text: "Kotlin/Native 不生成 Swift 接口，而是生成 Objective-C 头文件，Swift 再通过 clang importer 把这份头文件翻译成可见的 API。这条链路决定了所有失真的来源：ObjC 没有泛型、没有默认参数、没有 sealed 的穷尽检查，这些语义在边界上被压平。设计跨语言 SDK 时，最好先把「Swift 侧长什么样」写出来，再回头决定 Kotlin 侧怎么声明；反过来做，接入方往往只能得到一堆需要包装的类方法和一个自己猜类型的字典。API 表面不是实现结构的投影，而是一份面向另一种语言的契约，这份契约一旦发布，修改成本由调用方承担。还有一个反向约束：Swift 侧能表达的便利，例如可选链、协议扩展与属性包装器，无法反向影响 Kotlin 的声明，所以这份契约天生不对称。让 Kotlin 迁就 Swift 的成本，远低于让 Swift 去模拟 Kotlin 语义；把不对称这件事写进设计评审，能避免很多「为什么这里要包一层」的争论。",
      },
      { type: "h", text: "类型映射的失真清单" },
      {
        type: "p",
        text: "基础类型基本对齐：Int 变 Int32，Long 变 Int64，可空类型变 optional，List 与 Map 退化成 NSArray 与 NSDictionary，元素类型要到运行期才能恢复。data class 变成普通类，copy 与解构不会导出；object 变成共享单例；顶层函数被收进以文件名命名的类；默认参数全部消失，Swift 调用必须补齐每一个参数。泛型函数会被擦除，返回类型退化成 Any。enum 也不是 Swift 枚举，而是带类属性的类，写不出穷尽 switch。理解这张映射表的价值在于，你能提前判断哪些 Kotlin 惯用法到了 Swift 侧会变成负担：凡是依赖编译期语法糖的写法，在边界上都会变成运行期开销或样板代码。导出模型与领域模型分离是常见解法：领域层继续用 value class、sealed 与泛型，导出层只保留 ObjC 能表达的形状，转换成本集中在少数几个映射函数里，也便于为 Swift 侧补默认值与文档。转换层多做一步校验，还能把 Kotlin 侧的空值与非法状态挡在边界内，避免 Swift 收到半成品对象。",
      },
      {
        type: "table",
        headers: ["Kotlin 构造", "Swift 侧形态", "设计建议"],
        rows: [
          ["suspend fun", "completionHandler 加 async 包装", "返回可释放的取消句柄"],
          ["Flow", "无法直接实现，需回调适配", "导出 observe 并返回句柄"],
          ["sealed class", "类层级，没有穷尽检查", "提供 visitor 或显式分支"],
          ["data class", "普通类，没有 copy", "只读属性加构造器"],
          ["默认参数", "全部必填", "用 @ObjCName 补重载"],
          ["泛型", "擦除为 Any", "改用具体类型或类型令牌"],
          ["object", "共享单例，全局可访问", "避免可变全局状态"],
        ],
      },
      { type: "h", text: "挂起函数与取消的跨语言桥" },
      {
        type: "p",
        text: "suspend 函数导出后带一个 completionHandler 参数，Swift 编译器据此自动生成 async throws 版本，调用侧看起来和原生异步一样。问题在取消：Task.cancel 只是把任务标记为已取消，不会调用 Kotlin 协程的 Job.cancel，挂起中的请求会继续跑完，回调仍然写回已经消失的界面。要补上这条链路，导出侧必须返回一个可释放的句柄，让 Swift 在取消时显式 dispose。异常同理：只有标注 @Throws 的函数才会把 Kotlin 异常映射成 NSError，未标注的异常会直接终止进程，监控上表现为一次没有堆栈的崩溃。取消与错误是两套独立机制，设计时要分别给出出口，而不是指望语言之间自动接续。超时也属于同一类问题：Kotlin 侧的 withTimeout 到点会取消协程，Swift 侧却仍挂起在 continuation 上，需要由导出层在超时时回调一个明确的错误，而不是让调用方无限等待。把超时、取消、失败三种终止原因分别映射成稳定的错误码，Swift 侧才能写出可读的分支。",
      },
      {
        type: "code",
        title: "Kotlin 侧：把取消做成可释放的句柄",
        language: "kotlin",
        code:
          "class FeedRepository(\n" +
          "    private val api: FeedApi,\n" +
          "    private val scope: CoroutineScope,\n" +
          ") {\n" +
          "    fun load(feedId: String, onDone: (Feed?, String?) -> Unit): DisposableHandle {\n" +
          "        val job = scope.launch {\n" +
          "            val result = runCatching { api.feed(feedId) }\n" +
          "            onDone(result.getOrNull(), result.exceptionOrNull()?.message)\n" +
          "        }\n" +
          "        return DisposableHandle { job.cancel() }\n" +
          "    }\n" +
          "}",
      },
      {
        type: "code",
        title: "Swift 侧：把回调包成 async，并把取消传回去",
        language: "swift",
        code:
          "final class FeedClient {\n" +
          "    private let repo: FeedRepository\n" +
          "    private var handles: [String: DisposableHandle] = [:]\n" +
          "\n" +
          "    func load(_ id: String) async throws -> Feed {\n" +
          "        try await withTaskCancellationHandler {\n" +
          "            try await withCheckedThrowingContinuation { cont in\n" +
          "                let handle = repo.load(feedId: id) { feed, message in\n" +
          "                    if let feed = feed {\n" +
          "                        cont.resume(returning: feed)\n" +
          "                    } else {\n" +
          "                        cont.resume(throwing: FeedError(message ?? \"unknown\"))\n" +
          "                    }\n" +
          "                }\n" +
          "                handles[id] = handle\n" +
          "            }\n" +
          "        } onCancel: {\n" +
          "            handles[id]?.dispose()\n" +
          "        }\n" +
          "    }\n" +
          "}",
      },
      { type: "h", text: "Flow、状态与生命周期" },
      {
        type: "p",
        text: "Flow 是带挂起 collect 的接口，直接导出后 Swift 侧几乎不可用，因为 ObjC 里无法实现挂起方法。可用的形态是回调：导出 observe(onEach) 并返回句柄，Swift 用 AsyncStream 的 continuation 把回调转成 for await 循环，视图消失或 deinit 时 dispose。StateFlow 还要额外导出当前 value，否则 Swift 首帧拿不到初始状态，只能等下一次发射。生命周期是这里最容易漏的一环：Swift 对象持有 Kotlin 对象，Kotlin 协程又持有 Swift 闭包，任何一侧忘记释放都会形成跨语言的循环引用，而 ARC 与 Kotlin/Native 的引用计数互相看不见对方。回调线程也要写进契约，否则 Swift 侧会在非主线程更新界面，表现为偶发崩溃或布局错乱。StateFlow 的重复值也要处理：Kotlin 侧 conflate 之后 Swift 可能收到相同状态，UI 层若每次都重建列表，滚动位置就会丢，去重应该在适配层完成而不该甩给视图。最后，把回调线程固定为主队列并在文档里声明，能省掉接入方大量猜测与手动切线程。释放顺序也要有约定：先取消订阅再释放宿主引用，否则最后一个回调可能落在已析构的对象上，因此适配层需要一个显式的 close 方法，而不是依赖 deinit 的时机。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "async 不等于可取消",
        text: "Swift 的 async 语法糖只改变调用形态，不改变语义。Task 被取消时，等待中的 continuation 不会自动抛错，Kotlin 侧的请求也不会停。取消协议要自己定义：句柄、dispose、以及 dispose 之后回调不再触发。把取消与超时都收敛成统一的错误出口，调用方才能用同一套分支处理终止原因。",
      },
      {
        type: "list",
        items: [
          "命名：用 @ObjCName 固定 Swift 侧名字，Kotlin 重命名不破坏调用方源码，也避免重载撞名",
          "参数：新增能力走重载或 options 对象，已有方法不增删参数，保证旧调用点不必改动",
          "错误：错误码与 message 分开，message 可本地化，错误码一旦发布就不可变，只能新增",
          "可见性：internal 一律不导出，公开类型只暴露必要成员，减少 ObjC 头文件的编译负担",
          "废弃：先标 Deprecated 并保留两个版本再删除，删除等同 ABI 破坏，必须走大版本",
        ],
      },
    ],
    interview: [
      {
        q: "Kotlin 的 suspend 函数到 Swift 侧变成了什么？取消为什么需要额外处理？",
        a: "导出后它是一个带 completionHandler 的普通方法，Swift 编译器识别这个签名并自动生成 async throws 版本。语法上像原生异步，语义上却只完成了结果回调，没有完成取消传播：Swift 的 Task.cancel 只把任务标记为已取消，Kotlin 侧的 Job 完全不知道。所以要由导出侧返回一个可释放的句柄，Swift 在 withTaskCancellationHandler 的 onCancel 里 dispose，Kotlin 收到 dispose 后 cancel 对应的 Job。没有这一步，页面消失后请求仍会完成，回调可能写进已经释放的 UI。",
        level: "高频",
      },
      {
        q: "为什么 Flow 不适合直接导出给 Swift？替代方案是什么？",
        a: "Flow 的唯一抽象方法是挂起函数 collect，而 Objective-C 协议无法声明挂起方法，Swift 也无法提供挂起实现，所以即使导出了也只是个无法使用的接口。可行的做法是把流降级成回调：导出一个 observe 方法接收 onEach 闭包并返回句柄，内部在指定调度器上收集。Swift 侧用 AsyncStream 或 AsyncThrowingStream 包一层，得到 for await 的写法，deinit 时 dispose 句柄取消上游。StateFlow 额外导出 value 供首帧同步读取。这样跨语言的语义边界清楚：谁持有、谁取消、在哪个线程回调，都写在类型上。",
        level: "高频",
      },
      {
        q: "sealed class 导出到 Swift 后，怎样才能安全地消费所有分支？",
        a: "它导出为一个类层级，Swift 只能按具体子类做类型判断，switch 也不会强制穷尽，所以新增子类时旧代码会静默走到 else。要安全消费，有两种做法：一是在 Kotlin 侧提供 visitor 或 when 的求值方法，把分支判断留在 Kotlin，Swift 只处理结果；二是在 Swift 侧写一个带默认分支的转换函数，并在新增子类时靠编译期或测试提醒。前者更稳，因为穷尽性由 Kotlin 编译器保证；后者适合 UI 侧确实需要按类型渲染的场景，但必须接受默认分支并加日志，避免静默丢状态。",
        level: "进阶",
      },
      {
        q: "默认参数与泛型为什么会丢失？工程上如何补偿？",
        a: "它们都依赖 ObjC 头文件无法表达的信息：默认参数是调用点的语法糖，导出后只剩完整参数列表；泛型在 ObjC 里被擦除为 id，Swift 侧看到的是 Any 或 NSArray。补偿手段是在导出层显式建模：默认参数用多个重载或一个带默认值的 options 对象替代，每个重载都起稳定的 ObjC 名字；泛型改成具体类型的方法，或者用类型令牌参数加运行期校验。不要试图让 Swift 侧去还原泛型，那等于在边界外重建一套类型系统，维护成本远高于多写几个具体方法。",
        level: "进阶",
      },
      {
        q: "让你设计一个给 Swift 团队用的 KMP SDK，API 表面会怎么定？",
        a: "先定契约而不是实现：命名用 Swift 习惯的动宾结构并通过 @ObjCName 固定，所有异步入口都返回可取消句柄，错误统一用错误码加可本地化 message，线程约束写在注释与文档里并尽量用主线程回调。类型上避免把 Kotlin 的数据结构直接暴露，改成专门的导出模型，减少 ObjC 映射的失真。再定演进规则：只增不改，新增参数用重载，废弃保留两个版本，导出面用内部模块收窄。最后用一份 Swift 侧的示例工程做验收，确保调用方不需要写包装类就能完成常见流程。",
        level: "系统",
      },
      {
        q: "Kotlin 异常传到 Swift 变成什么？怎样避免「无堆栈崩溃」？",
        a: "只有标了 @Throws 的函数才会把异常捕获并映射成 NSError，Swift 侧才能 catch；未标注时异常会穿过边界终止进程，崩溃报告里往往只有信号与地址，没有 Kotlin 的堆栈。避免的办法是双层的：对外 API 统一标注 @Throws 并在实现里把异常收敛成有错误码的领域错误，避免把内部异常类型泄漏给调用方；同时在边界加一层兜底捕获，记录原始异常与上下文后转换成可上报的错误。监控上要区分映射后的 NSError 与进程崩溃，两者的处理路径完全不同。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Swift 调用一个导出的挂起函数时，编译器自动生成 async 版本的依据是？",
        options: [
          "函数名以 Async 结尾",
          "方法的最后一个参数是 completionHandler 且返回 Void",
          "函数标注了 @Throws",
          "framework 以动态方式链接",
        ],
        answer: 1,
        explanation: "clang importer 依据「最后一个参数是 completion 回调」的签名生成 async 版本，与命名和链接方式无关；@Throws 决定的是错误如何映射。",
      },
      {
        q: "Swift 侧 Task 被取消后，Kotlin 的挂起请求仍在执行，根本原因是？",
        options: [
          "Kotlin 协程不支持取消",
          "取消信号没有跨语言传递，需要显式 dispose 句柄",
          "AsyncStream 缓冲了所有事件",
          "Kotlin/Native 的 GC 阻止了取消",
        ],
        answer: 1,
        explanation: "Task.cancel 只影响 Swift 任务本身，Kotlin 的 Job 需要由导出层提供的句柄显式取消，语言之间没有自动的取消传播。",
      },
      {
        q: "把 sealed class 直接导出给 Swift，新增一个子类后旧 Swift 代码最可能？",
        options: [
          "编译失败，提示 switch 不穷尽",
          "运行期崩溃在 Kotlin 侧",
          "静默走到默认分支，新状态被忽略",
          "自动重新生成 Swift 枚举",
        ],
        answer: 2,
        explanation: "Swift 对类层级的 switch 不做穷尽检查，旧代码会落入 else 或默认分支，新增状态被静默吞掉，所以要么由 Kotlin 侧求值，要么显式记录未知分支。",
      },
    ],
  },
  {
    id: "kmp-cocoapods",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "CocoaPods 与 SPM：把 KMP 产物接进 iOS 依赖体系",
    subtitle: "podspec 是契约：一行版本号背后是编译方式、链接方式与缓存。",
    minutes: 38,
    difficulty: 3,
    tags: ["CocoaPods", "SPM", "podspec", "二进制分发", "依赖解析"],
    keyPoints: [
      "cocoapods 插件把 Gradle 产物桥成 podspec，构建阶段挂进 Xcode，构建时机与缓存决定协作体验",
      "静态 framework 与 use_frameworks! 的组合改变链接方式与模块映射，Swift 的 import 名由 module_name 决定",
      "podspec 的版本必须与 Gradle 版本、Git tag 同源，否则解析到的仍是旧产物",
      "SPM 用 binaryTarget 分发 XCFramework，或用源码 target 包住 Gradle 构建，两者在缓存与可调试性上取舍不同",
      "本地开发用 path 指向 pod 快速迭代，发布走版本化 spec 仓库，避免把本地路径带进 CI",
    ],
    sections: [
      {
        type: "p",
        text: "KMP 的 iOS 产物最终要进入宿主的依赖体系，而 iOS 的依赖体系有两套：CocoaPods 用 podspec 描述二进制与构建脚本，Swift Package Manager 用 Package.swift 描述 target 与依赖。Kotlin 官方只提供 CocoaPods 插件，SPM 需要自己包一层。选哪套不取决于偏好，而取决于宿主工程已经在用什么，以及团队能否接受在依赖安装阶段触发 Gradle 构建这种耦合。把 podspec 当成一份契约来读，会更容易看清问题：它声明了产物路径、链接方式、模块名与构建阶段，任何一项与 Gradle 侧不一致，都会在集成时以模块找不到或符号重复的形式爆出来。契约的另一半在宿主：Podfile 的 linkage、Xcode 的 Search Path 与 Embed 配置必须同时对齐，单独修一边只是把错误推迟到下一次构建。还有一点容易被忽略：podspec 是给机器读的，不是给评审看的，它的注释不会出现在任何文档里；产物路径、模块名与版本这些关键字段，应该在 Gradle 侧有唯一的定义源，再由插件生成出来，避免两个文件各写一份然后慢慢漂移。",
      },
      { type: "h", text: "podspec 是构建契约" },
      {
        type: "p",
        text: "插件生成 podspec 时会把 Gradle 的构建挂进 Xcode 的 script phase：pod install 之后，每次 Xcode 构建都会执行一次 gradlew 同步 framework。好处是源码改动立即生效，坏处是构建时间不可控，缓存失效时会出现 pod install 卡住几分钟的情况。CI 上更稳的做法是预构建 XCFramework，podspec 用 vendored_frameworks 指向产物，把编译留在流水线而不是开发者机器。两条路径都要固定 CocoaPods 版本与 spec 仓库的更新策略，否则同一份 Podfile.lock 在不同机器上会解析出不同结果。script phase 还绕过了 Xcode 的依赖图，framework 变了 Xcode 不一定知道要重编宿主，增量构建偶尔会用到上一份产物，所以脚本里最好做内容哈希并在变化时触发一次标记。预构建路线要额外解决产物的可追溯性：每个 XCFramework 旁边至少要有版本号、提交号与构建时间，podspec 用本地路径或远端地址引用时才能对上。若用远端地址，还要考虑校验和与私有 CDN 的鉴权，否则 pod install 在外部网络下会随机失败。",
      },
      {
        type: "code",
        title: "Gradle 侧的 cocoapods 配置与 podspec 生成",
        language: "kotlin",
        code:
          "kotlin {\n" +
          "    cocoapods {\n" +
          "        version = \"1.4.0\"              // 必须与 Git tag 一致\n" +
          "        summary = \"Shared domain layer\"\n" +
          "        homepage = \"https://example.com/shared\"\n" +
          "        ios.deploymentTarget = \"15.0\"\n" +
          "        podfile = project.file(\"../iosApp/Podfile\")\n" +
          "        framework {\n" +
          "            baseName = \"Shared\"\n" +
          "            isStatic = true\n" +
          "        }\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "// ./gradlew :shared:podspec 生成 Shared.podspec",
      },
      {
        type: "p",
        text: "script phase 的另一个代价是它与 Gradle daemon 的耦合：Xcode 并行构建多个 target 时可能同时拉起多个 Gradle 进程，内存不足的机器会开始交换，表现为构建卡死而不是报错。限制 worker 数量、复用 daemon 比加内存更有效。缓存也要分清层次：Gradle 的 build 目录、konan 依赖与 CocoaPods 的 Pods 目录失效原因不同，放在同一个缓存键下会互相拖累，一次清理就把半天的工作量清掉。对开发者来说，最舒服的组合是本地用 script phase 拿即时反馈，CI 用预构建产物拿确定性，两条路径共用同一份 podspec 模板，靠一个开关切换。开发者体验也值得单独设计：给 Xcode 加一个 scheme 专门跑共享模块的测试，比在宿主里反复点击更省时间。让本地脚本只在检测到 Kotlin 侧变更时重建 framework，能显著减少等待，但判断条件要基于文件哈希而不是时间戳，否则每次切分支都会触发一次全量构建。",
      },
      { type: "h", text: "静态链接与模块映射" },
      {
        type: "p",
        text: "use_frameworks! 默认生成动态 framework，KMP 的静态产物混进去会改变链接方式；需要静态时明确写 :linkage => :static，或者在 podspec 里声明 static_framework。模块名由 podspec 的 module_name 决定，Swift 侧的 import 必须与它一致，改了 pod 名却不同步 module_name，是最常见的 module not found 来源。资源要放进 resource_bundles，否则会被打进主 bundle，按需加载或卸载时无法单独管理。静态链接还会让分类加载规则重新生效：如果 Kotlin 导出的类依赖运行期注册，被链接器合并掉的分类可能让方法在运行期消失，这类问题只在 release 构建出现。还有一个隐性成本是团队认知：linkage、module_name、resource_bundles 与 Xcode 的 Embed 配置分布在四个地方，任何一次调整都要同步检查。把这四项写进接入检查表，并在 CI 里用一个最小的示例工程做端到端编译，比依赖口头约定可靠得多。",
      },
      {
        type: "table",
        headers: ["分发方式", "构建触发", "缓存友好度", "可调试性", "适用场景"],
        rows: [
          ["Gradle 直出 XCFramework", "手动或 CI 触发", "高", "需要 dSYM", "宿主不用 CocoaPods"],
          ["CocoaPods 插件", "pod install 或构建期", "低", "源码级", "宿主已有 Podfile"],
          ["SPM binaryTarget", "解析包时下载", "高", "需要 dSYM", "宿主全面转 SPM"],
          ["源码 SPM target", "构建期编译", "低", "源码级", "需要断点进 Kotlin"],
        ],
      },
      { type: "h", text: "版本、缓存与本地开发" },
      {
        type: "p",
        text: "版本必须同源：podspec 的 version、Gradle 的 version、Git tag 与 Maven 坐标来自同一处，最好由构建脚本注入，而不是手写三遍。发布前用 pod spec lint 做静态校验，私有 spec repo 还要拿一个真实宿主工程跑集成验证，lint 通过不代表能被解析到。本地开发用 pod 加 path 指向工程，能跳过发布直接验证；但这条路径绝不能进 CI，否则流水线会依赖某台机器上的目录结构。版本号一旦发布就不再覆盖，只追加新版本，否则缓存与校验和会互相矛盾，回滚也会变成一场考古。发布之后还要能回答两个问题：这个版本对应哪次提交，以及宿主为什么解析到了它。前者靠制品元数据，后者靠 Podfile.lock 与 spec 仓库的版本历史，两者都应在发布记录里留痕，否则一次线上问题会变成多方扯皮。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "pod install 时编译",
        text: "把 Gradle 构建挂到依赖安装阶段，会让 Xcode 构建时间不可预测，而且 CI 缓存键必须包含 Kotlin、Gradle 与 target 列表。更稳的流水线是先构建 XCFramework 并校验哈希，podspec 只引用产物；本地才用 script phase 换即时反馈。",
      },
      {
        type: "list",
        items: [
          "module not found：pod 名与 module_name 不一致，或 Swift 侧 import 用了旧名字",
          "duplicate symbol：静态 pod 与动态 framework 同时链接，先看 Podfile 的 linkage 配置",
          "pod install 反复失败：spec 仓库索引过期，或 Gradle 在无网环境拉不到依赖",
          "版本解析到旧产物：podspec 未随 tag 更新，或本地 Pods 缓存没有清理",
          "架构缺失：EXCLUDED_ARCHS 误配，模拟器构建时缺 arm64 切片",
        ],
      },
    ],
    interview: [
      {
        q: "CocoaPods 插件在 KMP 里到底做了什么？为什么 CI 上不推荐用它构建？",
        a: "它读取 Gradle 的 framework 配置生成 podspec，并在 podspec 里写入一个 script phase，调用 Gradle wrapper 把产物同步到 build/cocoapods 目录。开发者 pod install 之后，Xcode 每次构建都会触发这段脚本，源码改动立即生效。CI 上不推荐是因为构建时间不可控：脚本依赖 Gradle daemon、konan 依赖与网络，缓存不命中时一次构建可能多花十几分钟，而且它绕过了 Xcode 的依赖图，增量构建可能用到旧产物。更稳的做法是流水线预构建 XCFramework，podspec 只声明 vendored_frameworks。",
        level: "高频",
      },
      {
        q: "podspec 的 module_name 与 pod 名不一致会怎样？怎么避免？",
        a: "CocoaPods 允许两者不同，Swift 侧的 import 必须使用 module_name 而不是 pod 名。如果沿用旧名字，编译期就会报 module not found；如果 module_name 与另一个 pod 冲突，还会出现类名歧义。避免的办法是把 pod 名、module_name、framework 的 baseName 三者固定为同一个值，并在 CI 里用一个最小宿主工程做编译验证。改名前先搜一遍宿主的 import 语句，改名脚本要同时更新 podspec、Podfile 与源码，任何一处遗漏都会在别人机器上才暴露。",
        level: "高频",
      },
      {
        q: "静态 framework 与 use_frameworks! 的组合有哪些副作用？",
        a: "use_frameworks! 默认把所有 pod 变成动态 framework，KMP 的静态产物混进去后链接方式会不一致；需要显式写 :linkage => :static 或声明 static_framework，否则可能出现重复符号或运行时找不到类。静态链接还意味着代码被并入宿主可执行文件，包体按 target 复制，主 App 与扩展各带一份。另一个副作用是分类与运行期注册：静态链接器可能把未被直接引用的分类合并掉，依赖运行期注册的导出类需要在链接参数里保留对应符号。",
        level: "进阶",
      },
      {
        q: "SPM 的 binaryTarget 与源码 target 各适合什么场景？",
        a: "binaryTarget 分发的是预编译的 XCFramework 加校验和，解析快、构建快，适合宿主已全面转向 SPM 且不需要断点进 Kotlin 的场景；代价是产物与源码分离，调试要靠 dSYM，校验和与缓存不一致时会解析失败。源码 target 把 Kotlin 构建包成 plugin 或脚本，构建期编译，能断点、能改一行就生效，但构建时间与工具链依赖都转移到宿主，CI 需要 macOS 与固定版本的 Kotlin。多数团队先用 binaryTarget 保证接入稳定，只在排查深层问题时切到源码形态。",
        level: "进阶",
      },
      {
        q: "共享模块要给多个宿主 App 使用，版本与发布流程怎么设计？",
        a: "把发布做成一条单向流水线：版本号由构建脚本从一处读取，先生成 podspec 与 XCFramework，跑 lint 与一个真实宿主的集成构建，通过后上传制品并打 tag，最后才推 spec 仓库。宿主按语义化版本升级，破坏性变更走大版本并提前给迁移说明。给一个预览通道让宿主提前验证，稳定通道只在集成验证通过后更新。任何一次发布都保留产物哈希与 dSYM，回滚时不是删版本，而是把宿主指回上一个可用版本。",
        level: "系统",
      },
      {
        q: "pod install 在 CI 上偶尔超时，你会怎么定位与治理？",
        a: "先分清是网络、索引还是构建：打开 verbose 日志看卡在 clone spec repo、解析依赖还是执行 script phase。索引问题用固定版本的 spec 仓库镜像或浅克隆解决；解析问题锁定 Podfile.lock 并禁止自动更新；构建问题则把 Gradle 调用从 pod install 里移出去。治理上做三件事：缓存 Pods 目录与 Gradle 缓存并设置合理过期、给 pod install 单独的超时与重试、把这一步从关键路径上挪到镜像构建阶段。最后用一个最小宿主工程做冒烟，确认依赖图本身没有循环或版本冲突。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "podspec 里 module_name 与 Swift 的 import 名是什么关系？",
        options: [
          "import 用 pod 名，与 module_name 无关",
          "import 必须用 module_name",
          "两者由 Xcode 自动对齐",
          "module_name 只影响 Objective-C",
        ],
        answer: 1,
        explanation: "Swift 的 import 对应 framework 的模块名，也就是 podspec 的 module_name；改名而不同步就会 module not found。",
      },
      {
        q: "CI 上把 Gradle 构建挂在 pod install 阶段，最主要的代价是？",
        options: [
          "产物无法签名",
          "构建时间不可控且绕过 Xcode 依赖图",
          "Swift 无法调用 Kotlin",
          "podspec 无法 lint",
        ],
        answer: 1,
        explanation: "script phase 每次构建都执行 Gradle，缓存不命中时耗时剧增，同时 Xcode 不知道产物已变，增量构建可能用旧产物。",
      },
      {
        q: "同一个静态 framework 被两个动态 framework 同时链接，最可能报什么错？",
        options: ["module not found", "duplicate symbol", "unsupported architectures", "code signature invalid"],
        answer: 1,
        explanation: "静态库的符号在每个链接单元里各存在一份，两个动态库同时链接同一个静态库会导致符号重复定义。",
      },
    ],
  },
  {
    id: "compose-multiplatform-ios",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "CMP 进 iOS 宿主：视图控制器嵌入、导航所有权与上架验收",
    subtitle: "共享界面只是画布，宿主才是产品；边界要在第一天划清。",
    minutes: 40,
    difficulty: 3,
    tags: ["Compose Multiplatform", "UIKit 宿主", "导航", "无障碍", "上架"],
    keyPoints: [
      "CMP 在 iOS 上是一个承载 Metal 画布的 UIViewController，界面元素不在 UIKit 视图树里",
      "导航所有权必须二选一：Compose 内部导航或 UIKit 导航栈，混用会让返回手势与栈状态不一致",
      "文本输入、无障碍与字体资源要走平台通道，否则体验与审核都会出问题",
      "多场景与状态恢复在 iOS 侧设计，共享层只保存可序列化的状态",
      "验收看启动首帧、滚动帧率、内存峰值与崩溃符号化，而不是界面能显示",
    ],
    sections: [
      {
        type: "p",
        text: "把 Compose Multiplatform 接进一个已经上线的 iOS App，和在 Android 上新写一个页面是两回事。iOS 侧不存在 Activity 承载 ComposeView 这种默认容器，只有一个由 Kotlin 创建的 UIViewController，它把整棵界面画进一层 Metal 画布。宿主看到的是一个视图控制器，而不是一堆原生控件；因此生命周期、导航、输入法、无障碍与手势都要在两种世界观之间翻译。集成方式决定了后面所有问题的形状：整屏替换、Tab 内嵌、还是只做一个模块，三种形态的边界完全不同。先选形态再谈优化，顺序反了会在架构上留下很难改的缝。还有一个前置判断：这项功能是否需要大量平台控件，例如相机取景、地图与支付面板。需要的话，画布式界面的收益会被频繁的桥接吃掉，不如把共享范围收缩到状态与网络层，界面仍用原生写。",
      },
      { type: "h", text: "宿主嵌入的三种形态" },
      {
        type: "p",
        text: "整屏嵌入最省事：宿主用一个容器控制器包住 Compose 控制器，把 viewDidAppear、内存警告与前后台事件显式转发进去。Tab 内嵌要把 appearance 回调补齐，否则切 Tab 时 Compose 收不到恢复事件，动画与协程会停在一个奇怪的状态。局部模块则要处理尺寸协商：Compose 视图的固有尺寸与 Auto Layout 不是一套体系，通常由宿主给定约束，Compose 内部再按测量结果布局，任何一侧假设对方会自适应，都会得到零高度或溢出。三种形态还要考虑返回键与手势的归属，整屏时它属于 Compose，局部模块时它必须还给宿主。布局协商的接口要尽早固定：宿主给定宽高与安全区，Compose 返回期望尺寸，任何回调式的高度变化都要防抖，否则会在滚动时反复测量，表现为列表抖动或内容跳动。",
      },
      {
        type: "code",
        title: "Kotlin 侧暴露一个可被 Swift 包住的控制器工厂",
        language: "kotlin",
        code:
          "fun makeRootController(onOpenDetail: (String) -> Unit): UIViewController =\n" +
          "    ComposeUIViewController {\n" +
          "        AppTheme {\n" +
          "            RootScreen(onOpenDetail = onOpenDetail)\n" +
          "        }\n" +
          "    }\n" +
          "\n" +
          "// Swift 侧只需要一个包装，不需要知道 Compose 的内部结构\n" +
          "// struct RootView: UIViewControllerRepresentable {\n" +
          "//     func makeUIViewController(context: Context) -> UIViewController {\n" +
          "//         SharedKt.makeRootController { id in context.coordinator.open(id) }\n" +
          "//     }\n" +
          "// }",
      },
      {
        type: "p",
        text: "嵌入之后第一件事是确认键盘：Compose 的输入框获得焦点时，键盘避让由谁负责要提前约定。让 Compose 处理，就要把安全区与键盘高度传进去；让宿主处理，就要在键盘通知里调整容器约束，二者同时做会双重偏移。相似的问题还有状态栏样式、横竖屏与安全区，这些都应该由宿主声明、Compose 只读取，避免两套系统各算一遍。宿主切换主题或字体大小时也要显式通知 Compose，否则画布里的颜色与字号不会跟着系统变化，用户会以为应用没有适配深色模式。iPad 的多场景也属于宿主职责：每个场景有自己的控制器与生命周期，共享层只保存可序列化状态，不能把界面状态挂在单例上，否则两个窗口会互相覆盖。如果宿主本身用了 SwiftUI，包装层还要处理状态同步：Compose 内部的状态变化不应直接改 SwiftUI 的 State，而应通过闭包回传事件，由 SwiftUI 决定是否重建视图，避免两套状态机互相触发。",
      },
      { type: "h", text: "导航所有权与返回手势" },
      {
        type: "p",
        text: "导航必须二选一。若 Compose 内部自带返回栈，iOS 的交互式返回手势就应该关闭或由 Compose 自己处理，否则用户右滑时系统把整个控制器 pop 掉，Compose 栈还停在原处，返回后再进入就出现两层状态。若坚持用 UIKit 的导航栈，那么 Compose 里每次跳转都要同步 push 一个控制器，返回时再同步栈，双向同步最容易出现死循环与栈错位。可靠的做法是单向数据流：只有一侧能发起导航，另一侧只负责渲染；把当前路由暴露成状态，由宿主观察并执行 push 或 pop。手势冲突也要一并处理：画布内部的横向滚动与外层 PageViewController 的滑动会争夺同一个手势，需要显式设置失败优先级或禁用外层手势，不能依赖默认行为。",
      },
      {
        type: "table",
        headers: ["宿主形态", "生命周期", "导航归属", "性能关注点", "适用场景"],
        rows: [
          ["整屏替换", "容器转发 appearance", "Compose 内部", "首帧与内存峰值", "新功能整页迁移"],
          ["Tab 内嵌", "需补 appearance 回调", "宿主或 Compose 单侧", "切 Tab 恢复耗时", "主框架保留原生"],
          ["局部模块", "随宿主视图销毁", "宿主", "尺寸协商与重组范围", "单页功能试点"],
          ["SwiftUI 包装", "由 representable 驱动", "SwiftUI 或 Compose", "状态同步频率", "新项目或混合栈"],
        ],
      },
      { type: "h", text: "资源、文本与上架验收" },
      {
        type: "p",
        text: "资源与字体随 framework 的资源包一起分发，Compose 的资源库按相对路径读取；如果 UIKit 侧也要复用同一份字体，才需要额外注册。文本输入要确认输入法组合串、选择手柄与复制粘贴在画布里可用，这些能力不是自动获得的。无障碍是把语义树桥接成系统元素，朗读顺序与原生控件仍有差异，必须用 VoiceOver 实测。上架前还要补隐私清单、图标与截图，并检查 iPad 多窗口与动态岛这类新形态下的布局。验收指标建议固定为冷启动到首帧、滚动掉帧率、内存峰值与崩溃符号化四项，任何一项没有基线，所谓优化都只是感觉。资源包大小也值得纳入验收：图片与字体是共享资源里最容易膨胀的部分，按分辨率与语言拆包能让首包与更新包都轻一些，这一点在移动网络下比帧率更容易被用户感知。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "返回手势不能两头管",
        text: "系统手势与 Compose 返回栈同时生效时，用户右滑会先 pop 控制器，Compose 却仍以为自己在二级页。要么禁用系统手势交给 Compose 自绘返回，要么让 Compose 只渲染、由宿主统一管理栈。",
      },
      {
        type: "list",
        items: [
          "首帧白屏：控制器已出现但首帧未绘制，检查画布初始化与首屏数据是否同步阻塞",
          "切 Tab 后动画停住：appearance 回调没有转发，Compose 收不到恢复事件",
          "键盘双重偏移：Compose 与宿主同时做避让，约定只由一侧处理",
          "VoiceOver 读不出内容：语义树没有桥接，或自绘文本缺少可访问标签",
          "审核被拒：缺少隐私清单，或界面在多窗口下布局错乱",
        ],
      },
    ],
    interview: [
      {
        q: "CMP 在 iOS 上的视图结构是什么？为什么说它不是原生视图树？",
        a: "它创建一个 UIViewController，内部是一层 CAMetalLayer，Compose 用自己的布局与绘制把整棵界面画进这块画布，UIKit 只能看到一层视图。因此界面元素不是 UIView，UIKit 的命中测试、自动布局、语义树都看不到单个控件。这带来两个后果：与原生视图混排需要显式桥接容器，无障碍与文本输入要靠 CMP 提供的桥接层。理解这一点，才能解释为什么 CMP 页面的手势、焦点与朗读行为与原生页面不同。",
        level: "高频",
      },
      {
        q: "把 CMP 页面放进既有 App，生命周期事件要怎么处理？",
        a: "宿主容器控制器要显式转发 viewWillAppear、viewDidAppear、viewWillDisappear 与内存警告，Tab 容器还要处理 appearance 回调，否则切 Tab 时 Compose 收不到恢复事件。前后台切换通过通知或场景代理传进共享层，由共享层决定是否暂停轮询或动画。销毁时先取消订阅再释放控制器，避免回调落在已释放的对象上。不要把生命周期判断写进 Composable，那会让重组时机与系统事件脱钩。",
        level: "高频",
      },
      {
        q: "导航所有权为什么要二选一？混用会出现什么现象？",
        a: "系统返回手势操作的是 UINavigationController 的栈，Compose 内部导航操作的是自己的返回栈，两者互不知情。混用时用户右滑，系统 pop 掉控制器，Compose 栈却仍停在二级页；下次进入时状态被复用，出现「返回后又回到详情」的错觉。修复不能靠监听手势补同步，因为同步本身有竞态。正确做法是选一侧作为唯一所有者，另一侧只渲染，把路由暴露成单一状态源。",
        level: "进阶",
      },
      {
        q: "文本输入与无障碍在 CMP 页面上要注意什么？",
        a: "文本输入方面，输入法组合串、选择手柄、复制粘贴与自动纠错都依赖平台桥接，要在真机上逐项验证，模拟器与英文输入法容易掩盖问题。无障碍方面，CMP 把语义树桥接成系统元素，但自绘文本的朗读顺序、分组与原生控件仍有差异，需要用 VoiceOver 实测并补 contentDescription。上架前还要确认动态字体与深色模式跟随系统，否则审核与用户反馈都会集中在可读性上。",
        level: "进阶",
      },
      {
        q: "决定把一个模块迁到 CMP，你会怎么评估收益与风险？",
        a: "收益侧看复用范围与迭代频率：同一功能在两端都要频繁改动时，共享 UI 的收益最大；一次性页面或强依赖平台控件的页面，收益很薄。风险侧看三件事：团队是否接受画布式界面的调试方式、无障碍与输入法等平台能力能否达标、以及包体与启动的增量是否可接受。评估方法不是做 demo，而是选一个中等复杂度的真实页面迁移，量首帧、内存、崩溃率与开发耗时，再决定是否扩大范围。",
        level: "系统",
      },
      {
        q: "CMP 页面的性能验收应该看哪些指标？怎么埋点？",
        a: "至少四项：冷启动到首帧、页面进入的首帧、滚动掉帧率、内存峰值。首帧用宿主侧的时间戳打点，从控制器创建到第一帧上屏；掉帧用 CADisplayLink 或 Instruments 采样，不要只看平均帧率；内存关注画布与图片缓存，CMP 的图片解码与原生不同，容易在长列表里堆积。崩溃要能符号化，保留 framework 的 dSYM。把这些指标做成宿主工程的自动化用例，每次升级依赖都跑一遍，才能发现渐进式退化。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "CMP 在 iOS 上呈现界面时，UIKit 看到的是什么？",
        options: [
          "每个 Composable 对应的 UIView",
          "一个承载画布的 UIViewController",
          "一棵原生的 UITableView",
          "一个 WebView",
        ],
        answer: 1,
        explanation: "CMP 用一层 Metal 画布绘制整棵界面，UIKit 只看到一个视图控制器与一层视图，界面元素不在原生视图树里。",
      },
      {
        q: "系统右滑返回后 Compose 仍显示二级页，最可能的原因是？",
        options: [
          "Compose 的重组被跳过",
          "导航所有权被两端同时持有，系统 pop 没有同步 Compose 栈",
          "Metal 画布没有刷新",
          "dSYM 缺失",
        ],
        answer: 1,
        explanation: "系统手势操作 UIKit 栈，Compose 栈独立存在；两侧都持有导航权时状态必然分叉，应改成单一所有者。",
      },
      {
        q: "下列哪项不属于 CMP iOS 的上架验收指标？",
        options: [
          "冷启动到首帧时间",
          "滚动掉帧率",
          "Kotlin 源码行数",
          "崩溃栈能否符号化",
        ],
        answer: 2,
        explanation: "源码行数与用户体验和上架风险无关，其余三项分别对应启动、流畅度与可诊断性。",
      },
    ],
  },
  {
    id: "compose-multiplatform-desktop",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "CMP 桌面端：窗口之外的进程、文件与分发",
    subtitle: "桌面没有 Activity，只有进程、窗口和用户的操作系统。",
    minutes: 36,
    difficulty: 2,
    tags: ["Compose Desktop", "单实例", "文件系统", "打包", "自动更新"],
    keyPoints: [
      "桌面生命周期以进程和窗口为单位，关窗是否退出、是否驻留托盘必须显式设计",
      "单实例、深链与文件关联是桌面特有入口，用文件锁或本地端口把二次启动转交给已有进程",
      "文件系统没有默认沙箱，路径、编码、权限与符号链接都要自己兜底",
      "分发不是运行构建产物：安装包、签名、公证与增量更新决定能否交付",
      "启动时间是桌面体验的第一指标，JVM 参数、类加载与首帧布局都要量化",
    ],
    sections: [
      {
        type: "p",
        text: "桌面端最容易被低估的是没有 Activity 这件事。Android 上很多默认行为由系统提供：返回栈、生命周期回调、进程优先级；桌面端只有一个 JVM 进程和若干窗口，关掉窗口是否退出、缩到托盘是否继续跑、崩溃后是否重启，全部要自己定义。Compose Desktop 复用了 Compose 的运行时与布局，但它不是 Android 的移植，窗口、菜单、文件对话框与剪贴板都是平台对象。把这些平台对象当成一等公民来设计，桌面应用才不会长成一个放大版的手机界面，也才不会在用户第一次点关闭按钮时就露出破绽。桌面用户的预期也很具体：双击图标要立刻出现窗口，窗口可以缩放到任意尺寸，菜单栏里能找到所有功能。这些预期与移动端完全不同，照搬手机的信息架构会让应用看起来像模拟器里的实验品。",
      },
      { type: "h", text: "进程与窗口的生命周期" },
      {
        type: "p",
        text: "application 与 Window 是入口，onCloseRequest 可以拦截关闭，托盘驻留时窗口关闭不等于退出。多窗口共享状态需要一个显式的应用级作用域，而不是让每个窗口各自持有 ViewModel；窗口销毁时取消该窗口的协程，应用退出时再统一收尾。未捕获异常默认会静默结束进程，必须设置线程的异常处理器并写日志，否则用户只看到窗口消失。退出路径也要设计：保存草稿、停止后台任务、释放文件锁，任何一步阻塞都会让用户觉得关不掉，所以保存要有超时，后台任务要能被强制取消。窗口尺寸与位置也要持久化，下次启动恢复到上次的状态，否则用户每次都要重新摆窗口，这在多显示器环境下尤其恼人。",
      },
      {
        type: "code",
        title: "用文件锁与本地端口实现单实例与参数转发",
        language: "kotlin",
        code:
          "object SingleInstance {\n" +
          "    fun acquire(port: Int, onArg: (String) -> Unit): Boolean {\n" +
          "        val lockFile = File(System.getProperty(\"user.home\"), \".reader.lock\")\n" +
          "        val lock = RandomAccessFile(lockFile, \"rw\").channel.tryLock()\n" +
          "            ?: return false                       // 已有实例在跑\n" +
          "        val server = ServerSocket(port)           // 主实例接收二次启动\n" +
          "        thread(isDaemon = true) {\n" +
          "            while (true) {\n" +
          "                server.accept().use { socket ->\n" +
          "                    onArg(socket.getInputStream().bufferedReader().readText())\n" +
          "                }\n" +
          "            }\n" +
          "        }\n" +
          "        check(lock.isValid)\n" +
          "        return true\n" +
          "    }\n" +
          "}",
      },
      {
        type: "p",
        text: "单实例是桌面特有的入口问题：用户双击第二次图标时，期望是唤回已有窗口而不是开第二个进程。常见做法是在用户目录放一个锁文件，拿到锁的进程作为主实例，同时监听一个本地端口；后启动的进程连上去把命令行参数转发过去，然后自己退出。文件关联与深链也走这条通道，把 URL 或文件路径当作参数传给主实例。实现要注意端口冲突、锁文件残留与权限：端口被别的程序占用时要能换一个，锁文件要看持有者是否还活着，不能让一次异常退出导致应用再也起不来。命令行参数也要统一解析：双击文件、拖到图标、从终端启动，三种来源的参数格式不同，入口处应归一到同一套结构再分发。",
      },
      { type: "h", text: "平台能力：文件、剪贴板与拖放" },
      {
        type: "p",
        text: "桌面没有默认沙箱：文件路径可能是任意位置，编码可能是本地编码，符号链接可能指向目录之外。文件选择要走平台对话框，拿到的是路径而不是字节流，读取时要处理权限拒绝、文件被占用与超大文件。剪贴板有纯文本、富文本与图片多种格式，写入前要声明类型，否则粘贴到别的应用会得到一堆乱码。拖放需要注册目标并区分拖入文件与拖入文本。macOS 上架 App Store 还要开沙箱与对应 entitlements，一旦开启，之前关于路径的所有假设都要重写。大文件还要避免一次性读进内存，流式处理与进度反馈是桌面用户的默认期待，卡住不动的进度条比慢更让人焦虑。",
      },
      { type: "h", text: "打包、签名与更新" },
      {
        type: "p",
        text: "分发不是运行构建产物。jpackage 把裁剪后的运行时与应用打成本地安装包，macOS 要签名并公证，Windows 要代码签名证书，Linux 按发行版选 deb 或 rpm。签名与公证的凭据必须走 secret，证书过期是最容易被忽略的发布事故。自动更新要设计版本检查、下载校验与失败回滚三件事，静默更新与提示更新的取舍取决于用户群。启动时间是桌面体验的第一指标，JVM 参数、类加载与首帧布局都要量化，必要时用 AppCDS 把冷启动的类加载成本摊薄。安装包的体积也要控制，裁剪运行时只保留用到的模块，比事后压缩资源更有效；用户下载安装包时的等待，同样属于启动体验的一部分。",
      },
      {
        type: "table",
        headers: ["能力", "默认行为", "设计点", "常见坑"],
        rows: [
          ["关窗", "窗口销毁", "是否退出由 onCloseRequest 决定", "后台任务未取消，进程残留"],
          ["托盘", "无图标", "模板图与点击菜单要区分平台", "图标在深色菜单栏不可见"],
          ["多窗口", "各自独立", "共享应用级作用域", "状态双写，窗口互相覆盖"],
          ["自动更新", "无", "校验、回滚与灰度", "更新后签名失效被系统拦截"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "关闭窗口不等于退出",
        text: "托盘驻留的应用如果直接调用 exitApplication，用户会以为程序崩了；反过来，主窗口关闭后进程一直不退，任务管理器里会堆积多个实例。退出策略必须显式：是隐藏到托盘、还是弹确认，写进产品需求而不是留给默认行为。",
      },
      {
        type: "list",
        items: [
          "首帧黑屏：启动时同步读配置或建连，改成就绪后再显示窗口",
          "托盘图标不显示：用了彩色图而不是平台要求的模板图，或尺寸不匹配",
          "更新后无法启动：签名或公证在新产物上失效，Gatekeeper 直接拦截",
          "文件打不开：路径含空格或非 ASCII 字符，命令行参数没有正确转义",
          "多开实例：锁文件路径依赖工作目录，换个启动方式就失效",
        ],
      },
    ],
    interview: [
      {
        q: "桌面端的进程与窗口生命周期该怎么划分？",
        a: "进程是唯一持久的作用域，窗口是短生命周期的展示单元。应用级状态、数据库连接与后台任务挂在进程作用域，窗口只持有自己的 UI 状态与协程。窗口销毁时取消该窗口的协程并释放视图引用，进程退出时统一收尾。多窗口场景要避免每个窗口各自建连或各写状态，否则数据会互相覆盖。关闭主窗口是否退出进程属于产品决策，必须显式实现，不能依赖框架默认值。",
        level: "高频",
      },
      {
        q: "单实例该怎么实现？为什么不能只靠端口或只靠锁文件？",
        a: "只靠端口会在端口被占用时误判，只靠锁文件无法把启动参数传给已有实例，用户双击文件时新进程只能退出了事。两者结合才完整：锁文件负责选主，端口负责传参。锁文件要放在稳定的用户目录而不是工作目录，并判断持有进程是否还活着；端口要允许回退到备用端口，并把最终端口写回锁文件供后来者读取。异常退出后要能自动清理，否则用户只能手动删文件才能再启动。",
        level: "高频",
      },
      {
        q: "桌面端的文件访问有哪些在移动端不存在的坑？",
        a: "路径可能来自任意目录，包含空格、非 ASCII 字符或超长路径；编码可能不是 UTF-8；符号链接可能指向目录外；文件可能被其他程序占用导致删除失败；权限可能被系统策略拒绝。读取前要校验类型与大小，写入要原子化（临时文件加改名），删除要处理占用重试。上架 macOS App Store 后还要面对沙箱，用户选过的目录才有访问权，安全作用域书签必须持久化，否则重启后再次访问会失败。",
        level: "进阶",
      },
      {
        q: "自动更新要设计哪些环节？失败时如何不把用户锁死？",
        a: "四个环节：版本检查与灰度、下载与完整性校验、安装与回滚、失败提示。下载后必须校验哈希与签名，安装前保留上一版本的可执行文件，启动失败时能回退。更新进程要与主进程分离，避免自己替换自己。灰度按用户或渠道分批，出问题能停止放量。最忌讳的是更新失败后既不回滚也不提示，用户只能重装；因此需要有一个独立的引导器或启动检查，在应用起不来时给出修复入口。",
        level: "进阶",
      },
      {
        q: "桌面应用启动慢，你会从哪些层面定位？",
        a: "先分段：JVM 启动、应用初始化、首帧绘制。JVM 侧看堆参数、类加载与 JIT，初始化侧看同步 IO、网络请求与插件扫描，首帧侧看布局层级与图片解码。工具上先用启动日志打点，再用 JFR 或 async-profiler 看火焰图。常见收益点是把非关键初始化延后、把配置读取改成异步、用 AppCDS 减少类加载、减少首屏的图片解码。桌面用户对三秒以上的白屏非常敏感，所以首帧要优先于功能完整性。",
        level: "系统",
      },
      {
        q: "桌面端的发布流水线怎么设计才能覆盖三大平台？",
        a: "按平台分 job，各自在对应系统上打包，因为 jpackage 不能交叉构建。每个 job 负责编译、打包、签名、公证或签名证书校验，最后汇总产物与校验和。签名凭据与公证账号放在 secret，只在受保护的分支上可用。产物要带版本号与提交号，安装包与更新包分开生成。发布前用一个干净的虚拟机做安装冒烟，验证首次启动、卸载与升级路径，这三条是打包工具本身测不出来的。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "托盘驻留的应用里，用户点击窗口关闭按钮后最合理的行为是？",
        options: [
          "立刻调用 exitApplication",
          "隐藏窗口并保留进程，退出由菜单显式触发",
          "重启应用",
          "清空本地数据",
        ],
        answer: 1,
        explanation: "托盘驻留意味着关窗不等于退出，隐藏窗口并保留进程才符合预期；退出应通过菜单或托盘显式触发。",
      },
      {
        q: "只用文件锁实现单实例，缺少的关键能力是？",
        options: [
          "阻止第二个进程启动",
          "把第二次启动的参数转交给已有实例",
          "在 Linux 上生效",
          "释放内存",
        ],
        answer: 1,
        explanation: "锁文件只能判断是否已有实例，无法传参；需要配合本地端口或 socket，把命令行参数与深链转交给主实例。",
      },
      {
        q: "jpackage 打包的一个硬性限制是？",
        options: [
          "只能打 dmg",
          "不能在非目标系统上交叉打包",
          "必须使用动态 framework",
          "不支持签名",
        ],
        answer: 1,
        explanation: "jpackage 依赖目标平台的工具链，Windows 包要在 Windows 上打，macOS 包要在 macOS 上打，因此流水线按平台分 job。",
      },
    ],
  },
  {
    id: "kmp-ci",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "KMP 的 CI：交叉编译矩阵、缓存与产物发布",
    subtitle: "一份代码多份产物，流水线要把能编变成可复现。",
    minutes: 42,
    difficulty: 3,
    tags: ["CI", "交叉编译", "Gradle 缓存", "konan", "产物发布"],
    keyPoints: [
      "构建矩阵由 target 决定：iOS 产物只能在 macOS runner 上构建，Android 与 JVM 可以在 Linux",
      "konan 依赖与 Gradle 缓存是构建时间的主要变量，缓存键必须包含 Kotlin 版本与 target 列表",
      "测试要分层：commonTest 跑在 JVM，native 测试需要模拟器，宿主 UI 测试留在各自工程",
      "发布要版本同源：Gradle 版本、podspec 版本、Git tag 与 Maven 坐标来自同一处",
      "流水线要可重入：签名与仓库凭据走 secret，失败重跑不产生重复版本",
    ],
    sections: [
      {
        type: "p",
        text: "KMP 项目一次提交要产出多种二进制：Android 的 AAR、iOS 的 XCFramework、JVM 的 jar，可能还有 JS 包与桌面安装包。CI 的设计问题因此不是跑不跑得动，而是任务图怎么切、缓存怎么放、产物怎么发。最贵的两个变量是 runner 类型与缓存命中率：iOS 产物必须在 macOS 上构建，konan 依赖与 Gradle 缓存的体积都在 GB 级，命中与不命中能差出十几分钟。把流水线当成一个分布式构建系统来设计，比单纯堆机器更有效，也更容易解释为什么某次构建突然变慢。还有一个组织问题：共享模块的一次提交会同时触发所有平台的构建，如果团队按平台分工，流水线的所有权也要明确，否则没人对总时长负责，缓存与并行配置会长期停在初始状态。把总时长与失败率写进值班看板，比每周开会讨论更有效。",
      },
      { type: "h", text: "runner 矩阵与任务图" },
      {
        type: "p",
        text: "按 target 切 runner：Linux 跑 Android、JVM 与 JS，macOS 跑 iOS 与桌面。每个 runner 只做自己能做的事，跨平台的聚合任务放在最后，用产物而不是源码传递。Gradle 侧开启 configuration cache 与并行，但要注意 native 任务对 daemon 内存的需求，并行度过高反而会 OOM。iOS 测试需要模拟器，用 Gradle 的 iosSimulatorArm64Test 或 xcodebuild test 都能跑，前者与构建共享缓存，后者更接近宿主真实环境。矩阵的每一项都要有超时与重试策略，卡住的 job 比失败的 job 更浪费，失败至少还能定位。矩阵的粒度也要权衡：拆得太细，排队与制品传输的成本超过收益；拆得太粗，失败重跑的时间又不可接受。经验值是单个 job 控制在十五分钟以内，超过就继续拆。同时给每个平台一个快速检查任务，只编译不测试，让明显的编译错误在几十秒内暴露。",
      },
      {
        type: "code",
        title: "把产物验收写成 Gradle 任务，交给流水线调用",
        language: "kotlin",
        code:
          "val verifyFramework by tasks.registering {\n" +
          "    dependsOn(\"assembleSharedXCFramework\")\n" +
          "    doLast {\n" +
          "        val xcf = layout.buildDirectory\n" +
          "            .dir(\"XCFrameworks/release/Shared.xcframework\").get().asFile\n" +
          "        check(xcf.resolve(\"ios-arm64\").isDirectory) {\n" +
          "            \"missing device slice\"\n" +
          "        }\n" +
          "        check(xcf.resolve(\"ios-arm64_x86_64-simulator\").isDirectory) {\n" +
          "            \"missing simulator slice\"\n" +
          "        }\n" +
          "    }\n" +
          "}",
      },
      {
        type: "p",
        text: "任务图里最容易被忽略的是聚合：Android 与 iOS 的产物要一起发布时，最好让发布任务依赖各平台的产出，而不是让一个 job 顺序执行所有平台。这样失败能定位到具体平台，重跑也只重跑失败的那一段。制品要在 job 之间显式上传下载，不要依赖工作目录残留，runner 是临时的。版本号由一次计算产生并作为输出传给下游，避免各平台各自读文件导致不一致；聚合 job 只做校验与发布，不重新构建，否则前面的构建就白跑了。产物命名与目录结构也属于任务图的一部分：下游 job 按约定路径下载，命名里带平台与版本，聚合时就不需要猜。制品保留期要覆盖回滚窗口，太短会导致旧版本无法重发。把这些约定写进流水线模板，新项目复制模板即可，而不是每次重新发明。",
      },
      { type: "h", text: "缓存与可复现" },
      {
        type: "p",
        text: "缓存要分层：Gradle 依赖与构建缓存、konan 编译器与平台库、CocoaPods 的 Pods 目录，三者失效原因不同，键也不同。konan 缓存的键至少要包含 Kotlin 版本、target 列表与宿主系统，缺一项就会出现链接到上一版本平台库这种难以解释的失败。缓存不该包含 build 目录本身，产物应由构建产生而不是被缓存搬运。远程缓存的信任边界也要明确：缓存内容可能被投毒，来自不可信分支的产物不应写回共享缓存，读取端最好开启依赖校验。可复现还要求构建环境本身可版本化：JDK 发行版、Xcode 版本、Android SDK 与 NDK 都要固定，runner 镜像用固定标签而不是 latest。任何一次镜像升级都应视为一次工具链变更，先在分支上跑对照构建；同一提交两次构建的产物哈希一致，才谈得上缓存可信。",
      },
      { type: "h", text: "测试分层与发布" },
      {
        type: "p",
        text: "测试按成本分层：commonTest 跑在 JVM 上最快，覆盖纯逻辑；native 测试需要模拟器或设备，覆盖内存与线程边界；宿主工程的 UI 测试留在各自的 iOS 与 Android 仓库，不塞进共享模块。发布要版本同源且幂等：版本号来自一处，发布前检查目标仓库是否已存在该版本，存在就跳过而不是覆盖。签名与仓库凭据走 secret，PR 流水线不接触发布凭据。回滚策略要提前定：Maven 与 spec 仓库通常不允许删除版本，回滚意味着发一个修复版本，所以版本号必须单调递增。测试分层还要有失败策略：commonTest 失败立刻阻断，native 测试失败按平台标记，宿主 UI 测试走夜间任务。全都在主链路里会让每次提交等上半小时，全都移出去又会让问题漏到发布前。发布后再跑一次冒烟，确认下载到的产物确实能启动，而不是只在构建日志里显示成功。",
      },
      {
        type: "table",
        headers: ["缓存对象", "键的组成", "失效后果"],
        rows: [
          ["Gradle 依赖", "构建脚本与版本目录哈希", "重新下载依赖，构建变慢"],
          ["Gradle 构建缓存", "任务输入与插件版本", "全量重编，时间翻倍"],
          ["konan 编译器", "Kotlin 版本与宿主系统", "链接到旧平台库，报错难懂"],
          ["Pods 目录", "Podfile.lock 与 podspec 版本", "解析到旧 framework"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "缓存键必须带 Kotlin 版本",
        text: "只按分支或哈希做缓存键，升级 Kotlin 后仍会命中旧的 konan 目录，症状是链接期报缺少符号或版本不匹配。把编译器版本、target 列表与宿主系统都放进键里，宁可少命中，也不要命中错的。",
      },
      {
        type: "list",
        items: [
          "iOS job 跑在 Linux 上：没有 Xcode，任务被跳过却显示成功",
          "升级 Kotlin 后链接失败：konan 缓存命中旧目录，清键重跑即可",
          "并行任务抢 daemon：限制 worker 数与 daemon 堆，避免 OOM 被杀",
          "版本漂移：各平台各自读文件，发布时坐标与 tag 不一致",
          "发布重跑 409：目标仓库已有该版本，改成检查后跳过而非覆盖",
        ],
      },
    ],
    interview: [
      {
        q: "KMP 的 CI 为什么必须区分 runner？矩阵该怎么切？",
        a: "因为产物依赖平台工具链：iOS 与 macOS 需要 Xcode，Android 与 JVM 在 Linux 上就能完成，JS 只需要 Node。矩阵按 target 切，每个 job 只做自己平台的事，输出制品供聚合 job 使用。这样做的收益是失败可定位、缓存可复用、并行度可调；如果所有平台塞进一个 job，任何一步失败都要全部重跑，时间会线性膨胀。注意 iOS 的模拟器测试也在 macOS 上，但可以拆成独立 job 以便失败时只重跑测试。",
        level: "高频",
      },
      {
        q: "KMP 构建慢，缓存应该怎么设计？",
        a: "分三层：依赖缓存、构建缓存、工具链缓存。依赖缓存按构建脚本与版本目录的哈希；构建缓存按任务输入与插件版本；工具链缓存也就是 konan 目录，键必须包含 Kotlin 版本、target 列表与宿主系统。三层分开的好处是失效互不牵连。不要缓存 build 目录，产物应由构建产生。远程缓存要设信任边界，不可信分支的写入不应影响主分支的读取。命中率可以用构建日志里的缓存命中行来量化，再决定扩哪一层。",
        level: "高频",
      },
      {
        q: "commonTest 与 nativeTest 各自该覆盖什么？",
        a: "commonTest 跑在 JVM 上，速度快，适合纯逻辑、序列化、状态机与协程调度这类与平台无关的代码，日常提交都跑它。nativeTest 跑在模拟器或设备上，覆盖平台相关的行为：Kotlin/Native 的内存与线程约束、与 ObjC 的边界、文件与网络的实际实现。两者的测试代码可以共享，但断言要区分：涉及并发与生命周期的用例只在 native 上跑才有意义。宿主 UI 测试不应该塞进共享模块，它需要真实的宿主工程与界面框架。",
        level: "进阶",
      },
      {
        q: "发布 KMP 产物时，怎样保证版本一致且可重入？",
        a: "版本号只在一处计算，例如从 tag 或版本文件读取，然后作为参数传给所有发布任务与 podspec 生成逻辑。发布前先检查目标仓库是否已存在该版本，存在就跳过，避免重跑时报冲突或覆盖别人的产物。签名与凭据放 secret，只在受保护分支可用。发布顺序是先发布不可变的二进制，再更新可变的索引或 spec 仓库，任何一步失败都能安全重跑。最后记录产物哈希与提交号，方便事后对齐。",
        level: "进阶",
      },
      {
        q: "一次提交要同时产出 Android、iOS 与桌面产物，任务图怎么设计？",
        a: "用扇出再聚合的图：一个准备 job 计算版本与参数，扇出到各平台构建 job，各自上传制品，最后一个聚合 job 下载全部制品、做一致性校验并发布。平台 job 之间不互相依赖，聚合 job 不重新构建。制品用带版本与平台的命名，校验和随制品一起传递。失败时只有失败的分支与聚合 job 需要重跑，其他平台的产物可以直接复用。这套结构也让灰度发布变得简单：聚合 job 可以只发布部分平台。",
        level: "系统",
      },
      {
        q: "怎样衡量并持续改善 KMP 流水线的总时长？",
        a: "先把时长拆成排队、拉代码、依赖解析、编译、测试、打包、发布七段，每段单独打点，找出占比最大的两段再优化。常见收益点：提高缓存命中率、并行化独立任务、把非关键测试移出主链路、用更小的 runner 镜像。不要只看平均值，要看 P90，因为长尾往往来自缓存未命中或网络抖动。改善要有基线：记录每次改动前后的分平台耗时，避免优化了一个平台却拖慢另一个。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "KMP 的 iOS 产物为什么不能在 Linux runner 上构建？",
        options: [
          "Linux 不支持 Kotlin",
          "缺少 Xcode 与 Apple 工具链",
          "Gradle 无法在 Linux 运行",
          "konan 只能在 Windows 编译",
        ],
        answer: 1,
        explanation: "iOS 产物依赖 Xcode 的链接器与 SDK，只能在 macOS 上构建；Linux 上相关 target 会被禁用或跳过。",
      },
      {
        q: "升级 Kotlin 版本后构建在链接期失败，最可能的原因是？",
        options: [
          "缓存键没有包含 Kotlin 版本，命中了旧的 konan 目录",
          "target 列表被清空",
          "Gradle 没有开启并行",
          "缺少 Android SDK",
        ],
        answer: 0,
        explanation: "konan 缓存按版本分目录，键里缺版本就会复用旧编译器与平台库，导致符号或版本不匹配。",
      },
      {
        q: "发布任务重跑时最稳妥的处理是？",
        options: [
          "覆盖已有版本",
          "先检查目标仓库是否已有该版本，存在则跳过",
          "删除仓库后重发",
          "改一个随机版本号",
        ],
        answer: 1,
        explanation: "制品仓库的版本通常不可变，重跑应当幂等：检查后跳过，而不是覆盖或随机改号，否则下游解析会混乱。",
      },
    ],
  },
];

export const KOTLIN_PLUS2_D_CHECKS = {
  // ===== kmp-ios-framework =====
  "kmp-ios-framework": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把 iosArm64 与 iosSimulatorArm64 合成一个 fat framework 后直接归档，最可能的结果是？",
      options: [
        "正常上架，只是体积变大",
        "被拒，因为产物包含模拟器架构",
        "只能在越狱设备上运行",
        "Xcode 无法识别该 framework",
      ],
      answer: 1,
      explanation: "上架只接受真机架构，含模拟器切片的 fat binary 会被判为不支持的架构；XCFramework 才是多架构交付的标准形态。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "isStatic 为 true 的 framework 被主 App 与扩展同时链接，包体增大的直接原因是？",
      options: [
        "dyld 缓存为每个 target 各存一份",
        "dSYM 被复制进了安装包",
        "代码在每个宿主 target 中各复制一份",
        "Swift 运行时被重复打包",
      ],
      answer: 2,
      explanation: "静态库在链接期并入可执行文件，每个宿主 target 各带一份代码；它不产生 dyld 加载，也不复制 dSYM。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把共享模块里一批实现从 public 改成 internal，对 Swift 侧的直接影响是？",
      options: [
        "Swift 无法再 import 整个模块",
        "对应符号从 Objective-C 头文件中消失",
        "framework 自动变成动态链接",
        "必须重新生成 dSYM",
      ],
      answer: 1,
      explanation: "导出面由 public 声明构成，改 internal 后这些符号不再进入头文件，Swift 侧自然看不到；import 与链接方式不受影响。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "dSYM 已经上传，但符号化出来的函数名明显对不上，优先怀疑？",
      options: [
        "Kotlin 版本太旧",
        "混淆规则没有关闭",
        "dSYM 与线上二进制的 UUID 不一致",
        "target 列表缺了模拟器",
      ],
      answer: 2,
      explanation: "符号化以 UUID 对齐二进制，UUID 不一致时工具会用错误的偏移解析，结果看似有名字实则全错。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "同一提交连续两次构建，产物哈希不同，最可能的原因是？",
      options: [
        "Kotlin 代码里用了随机数",
        "Gradle 没有开启并行",
        "Xcode 版本或链接参数发生漂移",
        "dSYM 没有剥离",
      ],
      answer: 2,
      explanation: "可复现取决于工具链固定：Xcode 版本、链接参数、target 列表任何一项变化都会改变产物，与并行开关无关。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "共享模块要同时服务主 App 与通知扩展，且要求启动路径尽量短，最合理的组合是？",
      options: [
        "动态 framework 加 Embed and Sign，两个 target 共享一份",
        "静态 framework，两个 target 各自链接一份",
        "fat framework 直接上架",
        "把 Kotlin 源码分别编译进两个 target",
      ],
      answer: 1,
      explanation: "静态链接把代码并入可执行文件，启动没有额外 dyld 加载；代价是包体在每个 target 各一份，这与「启动优先」的目标一致。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要证明一个 XCFramework 可以安全发布，最有效的一组检查是？",
      options: [
        "确认文件存在、体积没有异常",
        "只跑一遍模拟器 UI 测试",
        "检查架构列表、dSYM 与最小系统版本，并用宿主工程跑一次归档",
        "统计导出的 Kotlin 类数量",
      ],
      answer: 2,
      explanation: "架构决定能否安装，dSYM 决定能否定位崩溃，最小系统版本决定能否启动；只有真实归档能同时验证链接与符号。",
    },
  ],
  // ===== kmp-swift-interop =====
  "kmp-swift-interop": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Kotlin 的顶层函数导出到 Swift 后，调用形式最可能是？",
      options: [
        "同名的全局函数",
        "Swift 协议上的扩展方法",
        "无法导出，只能包进类",
        "以文件名命名的类上的静态方法",
      ],
      answer: 3,
      explanation: "顶层声明没有宿主类，Kotlin/Native 会用文件名生成一个类来承载它们，Swift 侧看到的是这个类上的静态方法。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "sealed class 在 Kotlin 侧新增一个子类，未重新编译的 Swift 代码会？",
      options: [
        "编译失败，提示 switch 不穷尽",
        "静默走默认分支，新状态被忽略",
        "运行期抛出 Kotlin 异常",
        "自动把子类转成 Swift 枚举",
      ],
      answer: 1,
      explanation: "Swift 对类层级的 switch 不做穷尽检查，旧代码落入 else 或默认分支，新状态被吞掉，因此需要 Kotlin 侧求值或显式记录未知分支。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "Swift 编译器为导出的挂起函数生成 async 版本，依据是？",
      options: [
        "函数名以 Async 结尾",
        "函数被 @Throws 标注",
        "最后一个参数是 completionHandler 且返回 Void",
        "framework 以动态方式链接",
      ],
      answer: 2,
      explanation: "clang importer 按签名识别回调式异步方法，与命名无关；@Throws 只决定错误如何映射。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "把 Flow 直接导出给 Swift，最根本的障碍是？",
      options: [
        "Flow 只能创建冷流",
        "Flow 不支持取消",
        "collect 是挂起函数，ObjC 协议无法声明也无法实现",
        "Swift 没有泛型",
      ],
      answer: 2,
      explanation: "Objective-C 协议不能声明挂起方法，Swift 也无法提供挂起实现，所以必须降级成回调加句柄的形态。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "已经发布的导出接口要增加一个可选参数，最安全的做法是？",
      options: [
        "直接修改原方法签名，Swift 侧跟着改",
        "新增一个重载并保留原方法",
        "改方法名并删除旧的",
        "把参数类型改成 Any",
      ],
      answer: 1,
      explanation: "只增不改才能让旧调用点继续编译；新增重载需要稳定的 ObjC 名字，删除旧方法等同 ABI 破坏。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "Swift 页面退出后请求仍在跑，回调写进了已释放的界面，完整的修复是？",
      options: [
        "把回调切到主线程再写界面",
        "在取消回调里 dispose 句柄，Kotlin 侧 cancel 对应 Job，并保证 dispose 后不再回调",
        "把 suspend 函数改成普通同步函数",
        "把超时时间调长",
      ],
      answer: 1,
      explanation: "切线程不解决生命周期问题；必须把取消从 Swift 传到 Kotlin，并约定释放后回调不再触发，才同时解决泄漏与崩溃。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要让 Swift 团队安全消费 sealed 状态，并支持后续新增分支，最稳的是？",
      options: [
        "让 Swift 直接 switch 具体子类并写 else",
        "由 Kotlin 提供 visitor 或求值方法，Swift 只处理结果",
        "把 sealed 改成可变 data class",
        "给每个子类都加 @ObjCName",
      ],
      answer: 1,
      explanation: "把分支判断留在 Kotlin，穷尽性由 Kotlin 编译器保证；Swift 侧只消费结果，新增分支不会静默丢失。",
    },
  ],
  // ===== kmp-cocoapods =====
  "kmp-cocoapods": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "cocoapods 插件生成的 podspec 里，script phase 的作用是？",
      options: [
        "为 framework 签名",
        "在宿主构建阶段调用 Gradle 同步产物",
        "压缩资源文件",
        "生成 dSYM",
      ],
      answer: 1,
      explanation: "插件把 Gradle 同步脚本写进 podspec，pod install 之后每次 Xcode 构建都会执行它，这也是构建时间不可控的来源。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "Swift 侧 import 的名字由 podspec 的哪个字段决定？",
      options: ["pod 名", "module_name", "framework 文件名", "Git tag"],
      answer: 1,
      explanation: "import 对应模块名，也就是 module_name；pod 名只是 CocoaPods 的解析标识，两者可以不同但极易混淆。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "podspec 的版本没有跟着 Git tag 更新，最可能的后果是？",
      options: [
        "签名校验失败",
        "dSYM 丢失",
        "宿主解析到旧产物",
        "模块名被自动改写",
      ],
      answer: 2,
      explanation: "pod 解析以 podspec 的版本为准，版本不更新时宿主拿到的仍是旧产物，源码改了却像没生效。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "用 SPM 的 binaryTarget 分发 XCFramework 时，必须提供的是？",
      options: ["Podfile", "校验和", "dSYM 文件", "konan 目录"],
      answer: 1,
      explanation: "binaryTarget 通过校验和确认下载内容与声明一致，缺失或不匹配时包解析直接失败。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "团队在本地用 path 指向 pod 迭代，但 CI 不能这么做，主要原因是？",
      options: [
        "path pod 无法通过 lint",
        "流水线会依赖某台机器的目录结构",
        "path pod 不支持静态链接",
        "path pod 会绕过代码签名",
      ],
      answer: 1,
      explanation: "path 是绝对或相对本地路径，CI 的 runner 上没有那套目录，构建会随机失败；发布必须走版本化 spec 或制品地址。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "CI 上 pod install 偶尔超时，最不该采取的处理是？",
      options: [
        "查看 verbose 日志定位卡在索引还是构建",
        "锁定 Podfile.lock 并禁止自动更新",
        "无限重试直到通过",
        "把 Gradle 构建从 pod install 中移出",
      ],
      answer: 2,
      explanation: "无限重试掩盖根因，还会放大构建时间；应先定位是索引、解析还是脚本执行，再分别治理。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "发布共享模块的新版本，最稳的顺序是？",
      options: [
        "先推 spec 仓库，再上传产物",
        "构建并校验产物，上传制品，最后推 spec 仓库与 tag",
        "所有仓库同时推送",
        "只推 tag，让宿主自行构建",
      ],
      answer: 1,
      explanation: "先有不可变的产物，再有指向它的索引；顺序反了会出现宿主解析到版本却下载失败的空窗。",
    },
  ],
  // ===== compose-multiplatform-ios =====
  "compose-multiplatform-ios": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "CMP 页面在 iOS 上渲染时，UIKit 能看到什么？",
      options: [
        "每个 Composable 对应的 UIView",
        "一个承载画布的控制器与一层视图",
        "一棵原生 UITableView",
        "一个 WKWebView",
      ],
      answer: 1,
      explanation: "Compose 把整棵界面画进一层 Metal 画布，UIKit 只看到容器控制器与这层视图，界面元素不在原生视图树里。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "iPad 多场景下，界面状态应该放在哪里？",
      options: [
        "共享层的一个全局单例",
        "宿主每个场景各自的控制器，共享层只保存可序列化状态",
        "Compose 顶层的一个可变变量",
        "Application 对象的静态字段",
      ],
      answer: 1,
      explanation: "场景是宿主的概念，每个场景有自己的控制器与生命周期；共享层只存可序列化状态，才能在恢复时重建。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "Compose 内部导航与 UIKit 导航栈同时生效，最典型的症状是？",
      options: [
        "首帧白屏",
        "右滑返回后 Compose 仍停在二级页",
        "字体不跟随系统",
        "图片资源加载失败",
      ],
      answer: 1,
      explanation: "系统手势 pop 了控制器，Compose 的返回栈没有变化；再次进入时状态复用，看起来像返回失效。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "VoiceOver 读不出 CMP 页面里的文本，最可能的原因是？",
      options: [
        "Metal 画布没有初始化",
        "语义树没有桥接或自绘文本缺少可访问标签",
        "dSYM 没有上传",
        "资源包没有打包",
      ],
      answer: 1,
      explanation: "画布里的内容不会自动变成无障碍元素，需要语义桥接与标签；帧率与符号化都与此无关。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "下列哪一项不适合作为 CMP iOS 页面的性能基线？",
      options: [
        "冷启动到首帧的时间",
        "滚动掉帧率",
        "Kotlin 代码的行数",
        "内存峰值",
      ],
      answer: 2,
      explanation: "代码行数不反映用户体验；首帧、掉帧与内存才分别对应启动、流畅与稳定性。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "宿主用 SwiftUI 包住 CMP 控制器，状态同步最稳的做法是？",
      options: [
        "Compose 内部直接修改 SwiftUI 的 State",
        "通过闭包回传事件，由 SwiftUI 决定是否重建视图",
        "两端共享一个可变单例",
        "关闭 SwiftUI 的状态更新",
      ],
      answer: 1,
      explanation: "两套状态机互相写入会形成循环触发；单向回传事件，让 SwiftUI 保持唯一的状态所有者。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "CMP 页面上架前，最应该做的一组验收是？",
      options: [
        "只在模拟器里看一遍界面",
        "真机跑 VoiceOver、输入法与多窗口，并核对隐私清单",
        "只看崩溃率是否为零",
        "只跑共享模块的单元测试",
      ],
      answer: 1,
      explanation: "无障碍、输入法与多窗口只有在真机上才暴露问题；隐私清单缺失会直接导致审核被拒。",
    },
  ],
  // ===== compose-multiplatform-desktop =====
  "compose-multiplatform-desktop": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "托盘驻留的桌面应用，用户点击窗口关闭按钮后最合理的行为是？",
      options: [
        "立即退出进程",
        "隐藏窗口并保留进程，退出由菜单显式触发",
        "重启应用",
        "清理本地缓存后退出",
      ],
      answer: 1,
      explanation: "托盘驻留意味着关窗不等于退出，隐藏窗口符合预期；直接退出会让用户以为程序崩溃。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "只用文件锁实现单实例，缺少的关键能力是？",
      options: [
        "阻止第二个进程启动",
        "把第二次启动的参数转交给已有实例",
        "在 Linux 上生效",
        "释放不再使用的内存",
      ],
      answer: 1,
      explanation: "锁只负责选主，传参要靠本地端口或 socket；否则用户双击文件时新进程只能直接退出。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "桌面端读取用户选择的文件时，不需要额外处理的是？",
      options: [
        "路径中包含空格或中文",
        "文件编码不是 UTF-8",
        "路径经过符号链接",
        "对象的垃圾回收时机",
      ],
      answer: 3,
      explanation: "GC 由运行时管理，与文件访问的边界条件无关；空格、编码与符号链接都可能导致读取失败或读错文件。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "jpackage 的一条硬性限制是？",
      options: [
        "只能生成 dmg",
        "不能在非目标系统上交叉打包",
        "必须使用动态链接",
        "不支持代码签名",
      ],
      answer: 1,
      explanation: "jpackage 依赖目标平台的工具链，Windows 包要在 Windows 上打，因此流水线按平台拆 job。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "桌面应用启动慢，排查的第一步应该是？",
      options: [
        "先压缩所有图片资源",
        "分段打点，区分 JVM 启动、应用初始化与首帧",
        "先把堆内存加倍",
        "先升级 JDK 版本",
      ],
      answer: 1,
      explanation: "不分段就不知道时间花在哪一段；先定位再优化，否则容易在错误的方向上投入。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用异常退出后再次启动失败，单实例实现最可能缺的是？",
      options: [
        "端口号写死导致冲突",
        "没有判断锁持有者是否存活，也没有清理残留状态",
        "锁文件没有加密",
        "没有使用随机文件名",
      ],
      answer: 1,
      explanation: "进程崩溃不会自动释放锁文件；实现要能判断持有者是否存活，并在启动时清理残留，否则应用再也起不来。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "自动更新的实现里，最不能省的一环是？",
      options: [
        "更新日志的排版",
        "下载校验与失败回滚",
        "灰度发布的百分比",
        "安装包的图标",
      ],
      answer: 1,
      explanation: "没有校验就无法确认包完整，没有回滚就可能把用户锁死在起不来的版本上；其余是体验优化而非正确性前提。",
    },
  ],
  // ===== kmp-ci =====
  "kmp-ci": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "KMP 的 iOS 产物为什么必须在 macOS runner 上构建？",
      options: [
        "Kotlin 编译器不支持 Linux",
        "缺少 Xcode 与 Apple 工具链",
        "Gradle 只能在 macOS 上运行",
        "konan 只支持 Windows",
      ],
      answer: 1,
      explanation: "iOS 产物依赖 Xcode 的链接器与 SDK；Linux 上相关 target 会被禁用，任务即使显示成功也没有产物。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "konan 缓存的键至少应包含哪些信息？",
      options: [
        "分支名与提交作者",
        "Kotlin 版本、target 列表与宿主系统",
        "测试覆盖率与代码行数",
        "构建时长与队列编号",
      ],
      answer: 1,
      explanation: "缓存按编译器与平台库存放，版本、target 与系统任一不同都必须换目录，否则会链接到旧的平台库。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "下面哪类测试最适合放在 commonTest 里、并在 JVM 上跑？",
      options: [
        "界面滚动流畅度",
        "纯逻辑与序列化",
        "与 ObjC 的边界调用",
        "文件权限被拒绝时的表现",
      ],
      answer: 1,
      explanation: "commonTest 追求快，适合与平台无关的逻辑；界面、互操作与文件权限都属于平台相关行为。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "发布任务重跑时提示版本已存在，正确的处理是？",
      options: [
        "直接覆盖已有版本",
        "检查后跳过，保持幂等",
        "改一个随机版本号重发",
        "删除仓库后重新发布",
      ],
      answer: 1,
      explanation: "制品仓库的版本通常不可变，覆盖会破坏下游缓存与校验；幂等的做法是检测到已存在就跳过。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "PR 流水线不接触发布凭据，主要原因是？",
      options: [
        "带凭据的构建更慢",
        "来自不可信分支的代码可能泄漏凭据",
        "签名与 PR 构建不兼容",
        "凭据会污染缓存",
      ],
      answer: 1,
      explanation: "PR 代码未经审查，能执行任意脚本；把发布凭据隔离到受保护分支是供应链安全的基本要求。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "把构建矩阵拆得过细，最先出现的代价是？",
      options: [
        "失败更难定位",
        "排队与制品传输成本超过并行收益",
        "缓存命中率必然上升",
        "产物变得不可复现",
      ],
      answer: 1,
      explanation: "每个 job 都有调度与制品传输开销，拆得太细时这些固定成本会吃掉并行收益；粒度要按总时长权衡。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "升级 Kotlin 版本后构建在链接期失败，最可能的原因是？",
      options: [
        "Xcode 版本过高",
        "konan 缓存命中了旧目录",
        "没有开启 Gradle 并行",
        "缺少 dSYM",
      ],
      answer: 1,
      explanation: "旧缓存里的编译器与平台库版本不匹配，会报符号缺失或版本冲突；把 Kotlin 版本放进缓存键即可避免。",
    },
  ],
};

export const KOTLIN_PLUS2_D_CAPSTONES = {
  "kmp-ios-framework": {
    title: "场景：共享模块首次交付 iOS，三个宿主同时接入",
    scenario:
      "共享模块要同时服务主 App、通知扩展与手表 App。首版交付用了 fat framework，归档时被 App Store 拒绝；换成 XCFramework 后主 App 正常，扩展链接时报 duplicate symbol；线上崩溃只有地址，找到 dSYM 后符号化结果又对不上；手表团队发现产物里根本没有 watchOS 切片。发布流程只有一句「跑 assembleXCFramework 然后上传」，没有任何架构或符号校验。",
    questions: [
      {
        q: "定位：扩展链接时报 duplicate symbol，最可能的原因是？",
        options: [
          "XCFramework 里混入了模拟器切片",
          "静态 framework 被主 App 与扩展同时链接，或两个动态库链接了同一份静态库",
          "dSYM 与二进制 UUID 不一致",
          "watchOS target 没有声明",
        ],
        answer: 1,
        explanation: "静态库的符号会在每个链接单元各存在一份，重复链接必然重复定义；应先改依赖图，而不是删代码或关掉检查。",
      },
      {
        q: "取舍：要让三个宿主都拿到正确切片并通过上架，最合理的方案是？",
        options: [
          "继续用 fat framework，归档前手工 lipo 裁剪",
          "按平台声明全部 target，统一产出 XCFramework，静态链接按宿主选择，并把产物校验写进流水线",
          "只产出真机切片，模拟器开发时用源码编译",
          "每个宿主各自编译一份源码",
        ],
        answer: 1,
        explanation: "XCFramework 覆盖多平台与多架构，静态链接满足启动要求，产物校验把人工经验固化成门禁；手工裁剪不可持续。",
      },
      {
        q: "验证：怎样确认这套产物可以安全发布？",
        options: [
          "检查架构列表、符号冲突、dSYM 的 UUID，并用三个宿主各跑一次归档与启动",
          "只看主 App 能安装",
          "只跑共享模块的单元测试",
          "对比产物文件大小",
        ],
        answer: 0,
        explanation: "架构决定能否安装，符号决定能否链接，UUID 决定能否定位崩溃，真实宿主归档才能覆盖这三条链路。",
      },
    ],
  },
  "kmp-swift-interop": {
    title: "场景：Swift 团队接入 KMP SDK 的第一周",
    scenario:
      "Swift 团队接入共享 SDK 后连续报了四个问题：页面退出后请求仍在跑，回调写进已释放的界面导致崩溃；列表页首帧空白，要等下一次状态发射才有内容；新增一种支付状态后，Swift 侧界面毫无反应；某个接口增加参数后，宿主里所有旧调用点都编译失败。SDK 的导出层直接把领域模型暴露给 Swift，没有适配层。",
    questions: [
      {
        q: "定位：回调写进已释放界面，根因是什么？",
        options: [
          "回调没有切到主线程",
          "取消没有跨语言传递，Swift 没有 dispose 句柄，Kotlin 的 Job 仍在跑",
          "AsyncStream 缓冲了事件",
          "Kotlin 协程不支持取消",
        ],
        answer: 1,
        explanation: "Task 取消不会传到 Kotlin，必须由导出层提供句柄并在取消时 dispose；切线程只改变回调所在队列，不解决生命周期。",
      },
      {
        q: "取舍：要同时解决首帧空白与后续更新，最合理的导出形态是？",
        options: [
          "只导出 collect，让 Swift 自己实现挂起",
          "导出当前 value 加 observe 句柄，Swift 用 AsyncStream 包装",
          "每次状态变化都重新创建控制器",
          "把状态改成全局可变单例",
        ],
        answer: 1,
        explanation: "value 提供首帧的同步快照，observe 提供后续更新，句柄负责取消；三者配合才能既非空又可终止。",
      },
      {
        q: "验证：怎样证明 SDK 的语义在 Swift 侧确实成立？",
        options: [
          "只跑 Kotlin 侧的单元测试",
          "用一个 Swift 示例工程覆盖取消、超时、错误码与状态扩展，断言界面不崩且状态正确",
          "在模拟器里点一遍主流程",
          "检查头文件是否能编译",
        ],
        answer: 1,
        explanation: "跨语言语义只有在消费方语言里才能验证；取消、超时与扩展状态恰好是最容易失真的四类场景。",
      },
    ],
  },
  "kmp-cocoapods": {
    title: "场景：从 CocoaPods 迁到 SPM 的中间态",
    scenario:
      "三个宿主 App 都通过 CocoaPods 集成共享模块。最近 pod install 每次要十分钟；某个宿主升级后一直报 module not found；两个宿主解析到的共享模块版本不同；有人把静态 pod 和动态 framework 混在一个 target 里，归档时报符号冲突。团队决定半年内逐步迁到 SPM，但迁移期间两套体系必须共存。",
    questions: [
      {
        q: "定位：pod install 变慢，最可能的原因是？",
        options: [
          "Podfile.lock 太大",
          "script phase 每次执行 Gradle 构建，缓存不命中时耗时剧增",
          "CocoaPods 版本太新",
          "Xcode 索引没有关闭",
        ],
        answer: 1,
        explanation: "插件把 Gradle 同步挂进构建阶段，缓存失效时会重新编译平台库；这是 pod install 慢的常见来源。",
      },
      {
        q: "取舍：迁移期两套体系共存，最稳的路径是？",
        options: [
          "立刻删掉 CocoaPods，全部改成 binaryTarget",
          "先预构建 XCFramework 并让 podspec 只引用产物，再逐步把宿主切到 binaryTarget，module_name 全程保持一致",
          "让每个宿主自己编译 Kotlin 源码",
          "保留两套各自独立的模块名",
        ],
        answer: 1,
        explanation: "先把构建与分发解耦，再换解析方式，风险最小；module_name 保持一致可以避免 import 全线返工。",
      },
      {
        q: "验证：怎么确认迁移过程中版本没有分叉？",
        options: [
          "对比各宿主的 Podfile.lock 与 Package.resolved，并对两个体系各跑一次端到端编译",
          "只看 podspec 的版本号",
          "统计 Pods 目录大小",
          "只跑 lint",
        ],
        answer: 0,
        explanation: "锁文件记录了解析结果，能直接暴露版本差异；端到端编译验证的是解析之后的链接与符号。",
      },
    ],
  },
  "compose-multiplatform-ios": {
    title: "场景：商品详情页迁移到 CMP 之后",
    scenario:
      "团队把商品详情页迁到 Compose Multiplatform，作为整屏页面嵌进 UIKit 宿主。灰度反馈：右滑返回后再次进入，页面直接停在二级页；切到其他 Tab 再回来，价格动画卡住不动；点击搜索框时键盘把内容顶了两次；VoiceOver 读不出规格文本；提审时因为缺少隐私清单被拒。页面里还有横向滚动的推荐位，与外层 Tab 的滑动经常打架。",
    questions: [
      {
        q: "定位：右滑返回后仍停在二级页，根因是什么？",
        options: [
          "Compose 的重组被跳过",
          "导航所有权被两端同时持有，系统 pop 与 Compose 栈没有同步",
          "Metal 画布没有刷新",
          "dSYM 缺失导致状态丢失",
        ],
        answer: 1,
        explanation: "系统手势操作 UIKit 栈，Compose 栈独立存在；两侧都持有导航权时状态必然分叉，应改成单一所有者。",
      },
      {
        q: "取舍：要同时解决键盘双重偏移与横向手势冲突，最合理的做法是？",
        options: [
          "键盘避让只由一侧负责，横向手势显式设置失败优先级或禁用外层手势",
          "把页面改成局部模块，避免所有冲突",
          "关闭系统键盘",
          "让 Compose 与宿主各自监听并同时处理",
        ],
        answer: 0,
        explanation: "两类问题都是职责重叠：避让只留一处，手势冲突用优先级解决；同时处理只会放大偏移与冲突。",
      },
      {
        q: "验证：怎样确认这个页面可以提审？",
        options: [
          "只在模拟器检查布局",
          "在真机上跑 VoiceOver、输入法与多窗口，补隐私清单，并记录首帧、掉帧与内存基线",
          "只看崩溃率",
          "只验证返回手势",
        ],
        answer: 1,
        explanation: "无障碍、输入法与多窗口只有真机才能覆盖，隐私清单决定能否过审，性能基线防止渐进退化。",
      },
    ],
  },
  "compose-multiplatform-desktop": {
    title: "场景：桌面版第一次正式发布",
    scenario:
      "桌面版进入内测，五个问题集中出现：点关闭后进程还在任务管理器里；双击关联文件会开出两个窗口；升级后 macOS 直接提示应用已损坏；冷启动黑屏四秒；窗口位置每次启动都重置。打包脚本在 macOS 上同时产出 dmg 与 msi，签名步骤偶尔被跳过。",
    questions: [
      {
        q: "定位：关闭窗口后进程残留，最可能的原因是？",
        options: [
          "托盘图标未创建",
          "退出策略没有显式实现，窗口销毁后应用级作用域仍在运行",
          "JVM 无法退出",
          "更新进程没有结束",
        ],
        answer: 1,
        explanation: "桌面没有系统兜底的退出语义，onCloseRequest 与退出路径必须显式定义，否则后台协程会让进程继续存活。",
      },
      {
        q: "取舍：要同时解决多开与升级后无法启动，最合理的组合是？",
        options: [
          "锁文件选主加本地端口转发，更新做签名校验与失败回滚",
          "禁止用户双击文件，更新时要求重装",
          "每次启动前删除锁文件",
          "把应用改成单窗口并关闭自动更新",
        ],
        answer: 0,
        explanation: "单实例要同时解决选主与传参；更新必须校验签名并保留可回退版本，否则一次失败就把用户锁死。",
      },
      {
        q: "验证：发布前最应该做的一组检查是？",
        options: [
          "在开发机上运行一次安装包",
          "在干净虚拟机里验证安装、首次启动、升级与卸载，并记录启动分段耗时",
          "只检查安装包体积",
          "只跑单元测试",
        ],
        answer: 1,
        explanation: "签名、沙箱与升级路径只有在干净环境里才接近真实；启动耗时要分段记录，才能定位黑屏来自哪一段。",
      },
    ],
  },
  "kmp-ci": {
    title: "场景：一次提交要发五个产物",
    scenario:
      "共享模块一次提交要产出 Android AAR、iOS XCFramework、JVM jar、JS 包与桌面安装包。最近出现四个问题：iOS job 被调度到 Linux，任务显示成功却没有产物；升级 Kotlin 后链接期报符号缺失；发布重跑时报版本已存在；整条流水线总时长从二十五分钟涨到五十分钟。缓存配置还是一年前写的，键里只有分支名。",
    questions: [
      {
        q: "定位：iOS job 在 Linux 上显示成功却没有产物，根因是？",
        options: [
          "Xcode 授权过期",
          "target 在非 macOS 平台被禁用，流水线没有校验产物存在与架构",
          "Gradle 缓存污染",
          "konan 版本不匹配",
        ],
        answer: 1,
        explanation: "不支持的 target 会被跳过而不是失败，必须用产物断言兜底，否则绿色构建会掩盖缺失。",
      },
      {
        q: "取舍：要压回总时长并保证可复现，优先做哪一组事？",
        options: [
          "把五个平台塞进一个 job 顺序执行",
          "按平台拆 runner，缓存键加入 Kotlin 版本与 target 列表，发布做成幂等",
          "关闭所有测试，只保留编译",
          "每次构建前清空缓存",
        ],
        answer: 1,
        explanation: "并行与正确的缓存键直接压缩时间，幂等发布避免重跑失败；塞进一个 job 或清空缓存都会让时间更长。",
      },
      {
        q: "验证：怎样证明这条流水线可信？",
        options: [
          "看构建日志是否全绿",
          "断言产物架构与 dSYM，确认同一提交两次构建哈希一致，并验证重跑不产生重复版本",
          "统计 job 数量",
          "只检查总时长",
        ],
        answer: 1,
        explanation: "绿色只代表命令返回零；产物断言、哈希一致与幂等重跑才分别对应正确性、可复现与可运维。",
      },
    ],
  },
};
