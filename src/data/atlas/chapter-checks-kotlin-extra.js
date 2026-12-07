// Native Atlas · Kotlin / KMP 领域 · 章节集成检查扩展
// 为原有 16 个 Kotlin / KMP 专题各补 2 道集成题，共 32 题。
// chapter 取该专题非 sub h 标题的 0 基下标；keyPoint 固定为 5、6，与原有 0..4 的知识点检查区分。
// 集成题强调跨知识点组合：机制、时序、边界与失败模式，不复用原有检查的提问角度。

export const KOTLIN_CHAPTER_CHECKS_EXTRA = {
  // ===== kotlin-cross: kotlin-language =====
  "kotlin-language": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "一个公开库把校验逻辑写成 public inline fun valid(text: String)，并在函数体里直接读取所在类的 private val patterns。下游模块编译时报错。最准确的原因与合规做法是？",
      options: [
        "public inline 的函数体会被复制进下游模块，不能引用 private 成员；应把共享成员改成 @PublishedApi internal，并接受它进入 ABI",
        "inline 函数不允许有返回值，改成 Unit 就能访问 private 成员",
        "private 属性不是 val，所以无法被内联函数捕获，改成 var 即可",
        "只要给函数加 @JvmInline 就能让下游看到 private 成员",
      ],
      answer: 0,
      explanation:
        "inline 的可见性规则由复制语义决定：下游必须能编译这段函数体，因此只能引用 public 或 @PublishedApi internal 成员。@PublishedApi 一旦被下游引用就进入二进制承诺，改签名同样要下游重编；加 @JvmInline 只会改变 value class 的表示，与成员可见性无关。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "同一个类里声明 fun count(ids: List<UserId>) 与 fun count(ids: List<Long>)，其中 UserId 是 @JvmInline value class。编译结果最可能是？",
      options: [
        "正常编译：value class 在泛型里仍然是 long，编译器能区分两个重载",
        "平台声明冲突：泛型实参被擦除后两个方法的 JVM 签名都是 List，而 value class 在泛型位置本来就会装箱",
        "正常编译：mangling 会给两个方法不同的 JVM 名字，所以不冲突",
        "只有 Java 调用时冲突，Kotlin 内部调用不受影响",
      ],
      answer: 1,
      explanation:
        "泛型实参不参与 JVM 方法签名，两个重载都退化成 count(List)，因此触发平台声明冲突。value class 作为泛型实参必然装箱成包装对象；mangling 只作用于 value class 直接出现在签名里的位置，这里签名是 List，帮不上忙。",
    },
  ],

  // ===== kotlin-cross: coroutines-internals =====
  "coroutines-internals": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "suspend fun load() 在 try 块里挂起等待网络，finally 里写日志。外层 viewModelScope.cancel() 之后，日志一定会执行吗？",
      options: [
        "不会：取消会直接销毁状态机，finally 与 catch 都不会执行",
        "会，而且 finally 里的挂起调用依然可以正常完成",
        "会：取消在挂起点以 CancellationException 恢复，finally 走正常异常路径；但 finally 里若要再挂起必须包 withContext(NonCancellable)",
        "不会：只有 Dispatchers.IO 上的协程才会执行 finally",
      ],
      answer: 2,
      explanation:
        "取消不是杀死线程，而是在挂起点让状态机以 CancellationException 恢复，因此 finally 会像普通异常一样执行。但此时 Job 已取消，finally 里再调用挂起函数会立刻再次失败，必须用 withContext(NonCancellable) 才能完成清理。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "根协程用 launch(handler) 启动，内部用 try/catch 包住 withContext(Dispatchers.IO) 里抛出的 IOException 并上报。CoroutineExceptionHandler 会收到这个异常吗？",
      options: [
        "会：withContext 切换线程时先把异常交给 handler，再抛回调用者",
        "会：launch 启动的协程里任何异常都会走 handler，与 catch 无关",
        "不会：handler 只对 async 生效，launch 的异常总是被吞掉",
        "不会：withContext 把异常抛回调用者，协程内 catch 消费后就不再上报；handler 只处理根协程未捕获的异常",
      ],
      answer: 3,
      explanation:
        "withContext 只是切换上下文，异常会原样抛回调用它的协程；catch 接住并处理之后，异常不再向上传播，根 handler 自然不会触发。CoroutineExceptionHandler 的职责仅是兜住根协程未捕获的异常，对 async 也只在 await 处暴露。",
    },
  ],

  // ===== kotlin-cross: kmp-architecture =====
  "kmp-architecture": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "共享层想用 inline fun <reified T> inject(): T 在运行时按类型取出实现，Android 上正常，iOS 上找不到注册实现。最准确的原因是？",
      options: [
        "iOS 不支持 inline 函数，reified 在 Native 上无法编译",
        "reified 只是把类型实参固化成调用点常量，Native 没有运行期反射可查表；DI 必须靠编译期生成注册表或手写容器",
        "reified 的类型令牌必须先 freeze 才能跨线程使用，否则查表失败",
        "把 inject 改成 suspend 就能在 Native 上获得反射能力",
      ],
      answer: 1,
      explanation:
        "reified 的实现是把调用点的类型实参写成常量再复制进函数体，它能省掉类型令牌，但不会凭空提供反射。Native 上没有运行期反射，容器只能由编译器插件生成注册表或手写映射；inline 与 freeze 都与这条失效路径无关。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "commonMain 里直接用了只有 JVM 才有的并发工具类，Android 编译与测试都通过，iOS 链接阶段失败。最可维护的修法组合是？",
      options: [
        "在 commonMain 给该工具类加 @JvmName，让 iOS 编译器跳过它",
        "把依赖改放到 iosMain 的 implementation 里，commonMain 继续直接引用",
        "把并发需求抽成 expect/actual 或换成 kotlinx-coroutines 的共享 API，并用 version catalog 与 convention plugin 锁住各 target 的依赖矩阵",
        "关闭 iOS target 的链接检查，运行时再按平台判断",
      ],
      answer: 2,
      explanation:
        "JVM 专属 API 出现在 commonMain，Android target 能解析，Native target 必然在链接期缺符号。正确做法是把平台能力收到 expect/actual 或共享库后面，让每个 target 只依赖自己可用的实现；版本矩阵统一管理才能避免升级时再次错配。",
    },
  ],

  // ===== kotlin-cross: kmp-memory-interop =====
  "kmp-memory-interop": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "旧内存模型下，把主线程正在修改的 MutableList 放进 AtomicReference 交给 Worker 读取。最可能发生什么？",
      options: [
        "AtomicReference 会保存快照，主线程继续修改不受影响，Worker 读到旧值",
        "编译期就报错，因为 MutableList 不能放进 AtomicReference",
        "运行正常，但 Worker 读到顺序未定义的脏数据",
        "AtomicReference 只接受冻结对象，而 freeze 是传递性的；列表被冻结后主线程再修改会抛 InvalidMutabilityException，Worker 也只能看到冻结时的内容",
      ],
      answer: 3,
      explanation:
        "旧模型用冻结代替数据竞争检查：AtomicReference 的共享要求对象已冻结，freeze 又会递归冻结整个对象图。冻结后任何一侧的写都会抛 InvalidMutabilityException，因此跨 Worker 通信要么传不可变数据，要么走所有权转移。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "共享层的 suspend 函数导出给 Swift，Swift 在 completionHandler 里强引用 self，共享层又把该闭包存进单例；页面退出后内存不降，某次网络异常还让 App 直接退出。原因组合最准确的是？",
      options: [
        "Kotlin 单例强引用 Swift 闭包、闭包又强引用 self，形成跨语言循环，两边都不会回收；未捕获的 Kotlin 异常跨语言会终止进程，需在边界转成 Result",
        "Swift 的 ARC 会自动打破跨语言循环；退出是 Swift 抛出的错误没人 catch",
        "泄漏来自 Kotlin 回调在主线程执行；退出是 completionHandler 被调用了两次",
        "泄漏是 ObjC 头文件丢失泛型导致；退出是冻结对象被跨线程修改",
      ],
      answer: 0,
      explanation:
        "跨语言边界有两套内存管理，闭包被 Kotlin 持有、闭包又持有 Swift 对象时，ARC 与 Kotlin GC 都看不到完整环，谁也不会回收。异常方向同样受限：Kotlin 异常不能跨 ObjC 边界抛出，未捕获会直接终止进程，所以边界必须返回 Result 或错误码并显式释放回调。",
    },
  ],

  // ===== kotlin-cross: kmp-network-storage =====
  "kmp-network-storage": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Ktor 客户端把 Logging 装在 ContentNegotiation 之前，并开启 expectSuccess。一次 4xx 响应后，日志里只有原始字节，catch 里也拿不到反序列化后的错误体。原因组合最准确的是？",
      options: [
        "ContentNegotiation 只处理 2xx；4xx 的响应体被引擎丢弃，所以只能看字节",
        "Logging 必须最后安装才能记录状态码；错误体只能通过 MockEngine 获取",
        "插件按安装顺序串成管线，Logging 在反序列化之前只能看到原始字节；expectSuccess 让非 2xx 直接抛异常，错误体要从未消费的 response 读，或关掉它自行判断",
        "expectSuccess 只改变日志级别，不影响异常；错误体缺失是序列化器默认值导致",
      ],
      answer: 2,
      explanation:
        "插件顺序就是管线顺序：Logging 在 ContentNegotiation 之前，拿到的还是字节流，自然没有反序列化后的结构。expectSuccess 把非 2xx 转成异常提前抛出，错误体留在 Response 里，需要在 catch 中读取 response 或关闭该开关自行判断状态码。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "两次写入被分成两个事务执行，界面用 asFlow 观察同一张表；Android 上偶尔看到只写了一半的列表，iOS 上主线程写入时卡顿。最准确的解释与修法是？",
      options: [
        "asFlow 每次发射都会绕过事务；改回一次性查询就能消除中间态",
        "观察式查询在每次事务提交后失效重发，两次写分属不同事务就会暴露中间态；驱动是阻塞的，读写都要显式切到 IO 并把两次写合并进一个事务",
        "iOS 驱动是异步的，卡顿来自 Flow 背压；加 buffer 即可",
        "transaction 只在 Android 生效，iOS 需要手动 commit",
      ],
      answer: 1,
      explanation:
        "SQLDelight 的观察流由事务提交触发的失效通知驱动，两个事务之间必然有一次重发，于是界面读到了中间状态。驱动本身是阻塞的，跨线程写会撞连接与锁，因此事务边界、调度器和观察流要一起设计，把相关写合并并统一切到 IO。",
    },
  ],

  // ===== kotlin-cross: kmp-compose =====
  "kmp-compose": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "同一份 Compose Multiplatform 列表在 Android 上流畅，iOS 上掉帧；item 里嵌入的 UIKitView 圆角裁剪也失效。最准确的两项原因是？",
      options: [
        "iOS 复用 Android 的 RenderNode，掉帧来自重组范围；平台视图会被 Skia 直接绘制，所以裁剪失效",
        "iOS 上重组范围由 List 稳定性决定，Android 不受影响；裁剪失效是资源变体缺失",
        "iOS 缺少硬件加速，必须把 UIKitView 改写成 Compose Canvas",
        "iOS 与桌面走 Skia 自绘，绘制与合成的成本形状和 Android 原生管线不同；平台视图是独立原生视图，不在 Compose 图层里，裁剪与 z 序要单独处理",
      ],
      answer: 3,
      explanation:
        "Android 复用原生 Compose 管线，iOS 与桌面由 Skia 自绘，两端的绘制与合成成本并不相同，同一份代码不能假设同样的性能形状。平台视图是独立的原生视图，不参与 Compose 的绘制层级，圆角、裁剪与 z 序必须在平台视图一侧单独设置。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "共享 UI 用 CMP 的资源访问器与某导航库承载页面；Android 返回键正常，iOS 上进入二级页后返回手势无效、页面状态偶尔丢失。核心问题最可能是？",
      options: [
        "CMP 在 iOS 上不生成资源访问器，导致页面重建时状态丢失",
        "iOS 的 Skia 渲染不保留组合状态，必须把状态放进平台 ViewController",
        "导航选型要先定返回栈与状态恢复由谁负责；iOS 没有系统返回栈，需导航库显式维护并与状态保存绑定",
        "Android 返回键由 Activity 处理，共享层本来就无法感知，所以 iOS 不必实现返回",
      ],
      answer: 2,
      explanation:
        "CMP 的导航难点不在 API 写法，而在返回栈与状态恢复的归属：Android 有系统返回栈可借力，iOS 没有，必须由导航库自己维护并和状态保存机制绑定。资源访问器与 Skia 渲染都不负责导航状态，平台 ViewController 也不是共享层状态的自然归属。",
    },
  ],

  // ===== kotlin-cross: flutter-rn-hybrid =====
  "flutter-rn-hybrid": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Flutter 页面把原生地图放在一个会随 setState 切换 if/else 分支的位置；旋转屏幕后地图被重置，滚动时地图区域还出现黑块。最准确的解释是？",
      options: [
        "setState 会重建整个 RenderView，所有平台视图必然重建，黑块是 GPU 线程阻塞",
        "Widget 重建不等于 Element 重建，但换分支会换掉 Element 与合成层，平台视图随之重建；平台视图独立合成，滚动时的位置与裁剪要单独同步",
        "平台视图由 Dart 直接绘制，黑块来自 Skia 缓存失效",
        "平台视图与 Flutter 共享图层，重置是 Element 复用导致的",
      ],
      answer: 1,
      explanation:
        "Widget 只是配置，Element 才决定是否复用；if 与 else 是两个不同的组件位置，切换会重建 Element 及对应的平台视图。平台视图通过独立合成层嵌入，不跟随 Flutter 的绘制层级，滚动时的位置、裁剪与可见性需要单独同步。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "RN 升级到新架构并切换到 Hermes 后启动变快，但一次大数组排序仍卡住界面；团队把它改成 JSI 同步调用后更卡。原因组合最准确的是？",
      options: [
        "Hermes 预编译字节码换启动与内存，没有 JIT 的峰值性能；JSI 同步调用在 JS 线程直接执行 C++，长任务会阻塞 JS 线程与渲染",
        "JSI 会把同步调用排回旧 Bridge，所以延迟更高；Hermes 的字节码让 JSI 无法调用 C++",
        "Fabric 只支持异步渲染，任何同步 JSI 调用都会导致崩溃",
        "Hermes 没有垃圾回收，大数组排序会触发内存暴涨",
      ],
      answer: 0,
      explanation:
        "Hermes 用预编译字节码换启动时间与内存占用，代价是没有 JIT，纯计算峰值不如 JSC。JSI 让 JS 能直接调用 C++，但同步调用仍发生在 JS 线程上，长任务照样阻塞 JS 与渲染，正确做法是拆分任务或走并发能力。",
    },
  ],

  // ===== kotlin-cross: cross-platform-engineering =====
  "cross-platform-engineering": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "团队按技术分层把网络、存储、埋点全部下沉到 commonMain，结果每次新增一个平台埋点字段都要改共享层，迭代反而变慢。最准确的判断与调整是？",
      options: [
        "共享层越大越好，问题在于没有给每个平台 API 都加 expect/actual",
        "应该把 UI 也一起共享，用更多共享代码摊薄成本",
        "埋点属于基础设施，必须全部下沉才能保证字段一致",
        "共享边界应按变更频率与团队归属切，不按技术分层；把高频变化的平台能力放在接口后由各端实现，共享层只保留契约与纯逻辑",
      ],
      answer: 3,
      explanation:
        "共享的是行为与契约，不是屏幕，也不是按 repository、network 这类技术分层整层搬迁。边界按变更频率与团队归属切分，高频变化的平台能力用接口加平台实现隔离，共享层只留稳定契约与纯逻辑，才能真正降低改动半径。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "共享层统一了崩溃上报，但 iOS 堆栈只剩 Kt 帧难以符号化，Android 的 mapping 也常和共享库版本对不上，线上无法归因。最可维护的做法是？",
      options: [
        "让共享层直接依赖各平台的崩溃 SDK，用 expect/actual 暴露",
        "只保留 Android 上报，iOS 交给 Xcode Organizer 即可",
        "在 common 定义最小事件契约并携带共享库版本与 target 标识，各平台实现上报与符号化，版本统一由构建矩阵产出并注入",
        "关闭混淆就能恢复共享层的可读帧",
      ],
      answer: 2,
      explanation:
        "跨端归因的前提是事件里同时有共享层版本、target 与平台符号信息，否则堆栈与 mapping 无法对齐。可观测性契约应定义在 common 层，但上报与符号化必须由各平台实现；共享层直接依赖平台 SDK 会把平台差异重新带进共享代码。",
    },
  ],

  // ===== kotlin-cross: kotlin-inline-reified =====
  "kotlin-inline-reified": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "库原来提供 inline fun <reified T> parse(json: String): T，后来改成普通泛型函数并要求调用方传入 KSerializer。未修改的下游源码会怎样？",
      options: [
        "二进制兼容，运行期会退回反射补上类型",
        "编译通过，但只在 Native 上失效",
        "编译失败：reified 只能出现在 inline 函数上，新签名也不再接受只传 json 的调用；这是源码级破坏，下游必须显式提供序列化器",
        "只有 JVM 下游失败，Native 的 reified 由编译器插件自动补",
      ],
      answer: 2,
      explanation:
        "reified 依赖调用点注入类型常量，因此必须 inline；去掉 reified 并新增必填的 KSerializer 参数，既是源码级签名破坏，也让只传 json 的调用无法编译。这是用显式序列化器替代类型令牌的常规迁移，下游必须逐个改调用点。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "写一个 inline fun schedule(block: () -> Unit) 把 block 交给 Handler 延后执行，编译报错；改成 crossinline 仍然报错。原因是？",
      options: [
        "crossinline 会把 lambda 装箱成对象，因此不能存进队列",
        "内联 lambda 被复制进函数体，不能作为值逃逸；crossinline 只禁止非局部返回，不改变不能逃逸的规则，必须用 noinline",
        "应该把 block 改成 suspend 才能被延后调用",
        "需要给 block 加 reified 才能在队列里保留类型"
      ],
      answer: 1,
      explanation:
        "inline 的参数是代码块而不是对象，无法作为值传给 Handler 保存；crossinline 调整的只是非局部返回的允许范围，参数仍然会被内联，逃逸规则没有变化。要保存或传递这个 lambda，只能标 noinline 让它生成真正的函数对象。",
    },
  ],

  // ===== kotlin-cross: kotlin-value-class =====
  "kotlin-value-class": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "定义 interface Id { fun raw(): Long } 和 @JvmInline value class UserId(val raw: Long) : Id，把 UserId 放进 List<Id> 再遍历调用 raw()。运行时会怎样？",
      options: [
        "会装箱：接口引用与泛型实参位置必须用包装对象才能实现接口，底层 long 无法直接承载接口方法",
        "不会装箱：value class 实现了接口仍然按 long 擦除",
        "编译失败：value class 不能实现接口",
        "只在 JVM 上装箱，Native 上按 long 擦除",
      ],
      answer: 0,
      explanation:
        "value class 只在底层类型足以表达语义的位置被擦除；一旦装进 List 或赋给接口引用，就必须有真正的对象来承载接口方法，装箱随之发生。value class 可以实现接口，但接口位置属于稳定装箱点，热路径要按装箱后的成本评估。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "接口下发的 id 是 long，客户端把它直接映射成 value class UserId 存库并展示；某天服务端下发了 0，界面出现非法用户。根因与修法是？",
      options: [
        "init 校验会拦截所有反序列化路径，问题在于 0 被当成了 null",
        "value class 存库会自动装箱，导致 0 被丢弃",
        "应该把 UserId 改成 data class，JVM 才能校验",
        "value class 的 init 校验只在构造时执行，序列化、数据库列与跨语言 ABI 都只认底层值；必须在边界映射层重新校验并拒绝非法值",
      ],
      answer: 3,
      explanation:
        "init 块能保证通过构造器创建的值合法，但序列化器、数据库列与跨语言 ABI 都可能直接读写底层值，绕过构造器。真正的防线是在每个边界映射层重新做校验与归一化，而不是假设 value class 的类型本身能兜住所有入口。",
    },
  ],

  // ===== kotlin-cross: kotlin-flow-operators =====
  "kotlin-flow-operators": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "搜索框用 MutableStateFlow 保存输入，debounce 后接 collectLatest 调 search；快速输入两个词后，界面偶尔先显示新结果又被旧结果覆盖。最可能的原因是？",
      options: [
        "StateFlow 会合并相等值，导致旧结果被重新发射",
        "search 内部有不可取消的阻塞调用，或把写回放在 NonCancellable 里，collectLatest 的取消没有真正生效",
        "debounce 只对第一个值生效，后续值直接下发",
        "collectLatest 只取消下游收集，不取消上游发射",
      ],
      answer: 1,
      explanation:
        "collectLatest 的做法是取消上一次的处理块，再启动新的处理块；取消是协作式的，只有挂起点或显式检查才会响应。如果 search 里有不可取消的阻塞调用，或把结果写回包在 NonCancellable 中，旧请求仍会完成并覆盖新结果。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "页面用 replay=1 的 SharedFlow 发一次性事件，返回再进入时收到上一次的旧事件；改成 StateFlow 后反而出现重复消费。最准确的判断是？",
      options: [
        "StateFlow 有初值所以必然重复，只能改回 SharedFlow",
        "replay=1 会把事件写进 SavedState，返回时恢复",
        "热流没有完成语义，问题在作用域与订阅时机；一次性事件要用 Channel 或 replay=0 加消费确认，并在正确生命周期收集",
        "给 SharedFlow 加 buffer 就能去掉旧事件",
      ],
      answer: 2,
      explanation:
        "热流不会完成，也没有天然的消费确认；replay 只是把历史值留给新订阅者，StateFlow 还会用当前值作为初值，因此两者都不适合一次性事件。泄漏与重复消费的根因是作用域和订阅时机，应改用 Channel 或显式消费确认，并让收集跟随正确的生命周期。",
    },
  ],

  // ===== kotlin-cross: kmp-ios-interop =====
  "kmp-ios-interop": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "Swift 调用共享层的 suspend 函数，在 completionHandler 里直接更新 UILabel 偶发崩溃；另一处 Kotlin 抛出的 IOException 让 App 直接退出。原因组合最准确的是？",
      options: [
        "completionHandler 一定在主线程，崩溃是 UILabel 未初始化",
        "回调总在 Kotlin 主调度器，异常会变成 Swift Error 可 catch",
        "ObjC 头文件丢失 suspend 标记，导致回调执行两次",
        "回调线程由调度器与调用方共同决定，不保证主线程；Kotlin 异常不能跨语言抛出，未捕获会终止进程，需在边界转成 Result 或错误码",
      ],
      answer: 3,
      explanation:
        "suspend 函数导出后变成带 completionHandler 的异步方法，回调落在哪个线程由调度器与调用方式共同决定，UI 更新必须自己切回主线程。Kotlin 异常无法跨 ObjC 边界抛出，未捕获会直接终止进程，因此边界要转成 Result 或错误码再交给 Swift。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "共享层把 Flow<UiState> 用闭包桥给 Swift，页面退出后回调仍在触发；Swift 侧对 sealed 状态只能 if-else，新增分支后漏判。解释与修法最准确的是？",
      options: [
        "回调没有随生命周期取消，要返回取消句柄并在 Swift 侧释放；sealed 导出到 ObjC 头文件后退化成类层级，需显式映射或代码生成保证穷尽",
        "Flow 是冷流，订阅一次就会自动结束，退出后触发属于背压",
        "Swift 不支持闭包，必须改成 delegate 才能取消",
        "只要把 sealed 改成 enum 就能被 ObjC 识别",
      ],
      answer: 0,
      explanation:
        "Flow 是冷流，但一旦被桥接成回调，订阅生命周期就掌握在调用方手里，不返回并释放取消句柄就会在页面退出后继续收事件。sealed 的穷尽性只存在于 Kotlin 编译器，导出到 ObjC 后变成普通类层级，Swift 无法穷尽 switch，需要显式映射或代码生成补上分支检查。",
    },
  ],

  // ===== kotlin-cross: kmp-ktor =====
  "kmp-ktor": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "弱网下对下单 POST 开启了自动重试，出现重复订单；同时日志里看不到 Authorization 头。原因组合最准确的是？",
      options: [
        "重试会复用已消费的响应体导致重复下单；日志缺头是 OkHttp 不记录 header",
        "POST 默认幂等，重复订单来自超时过长；日志缺失是日志级别",
        "重试只能用于幂等请求，POST 需要业务幂等键；Logging 装在 Auth 之前，管线里还没加上认证头，顺序决定日志看到的内容",
        "重试只在 5xx 生效，重复订单说明服务端没做幂等；日志缺失是序列化插件覆盖",
      ],
      answer: 2,
      explanation:
        "自动重试只对幂等请求安全，POST 想重试必须带业务幂等键，否则超时后的重放就是第二笔订单。插件按安装顺序执行，Logging 在 Auth 之前时请求还没被加上认证头，日志自然看不到；把它装在 Auth 之后才能记录最终请求。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "共享层用 MockEngine 写的协议测试全部通过，真机 iOS 上却出现字段默认值语义与超时行为不一致的失败。最准确的解释是？",
      options: [
        "MockEngine 会替换序列化器，所以测试结果不可信",
        "MockEngine 不模拟真实引擎的超时、代理与平台序列化差异；协议测试要显式覆盖字段缺失与显式 null，并保留针对引擎差异的契约测试",
        "iOS 上 Ktor 不支持 explicitNulls 配置",
        "真机失败基本都是证书问题，与序列化和超时无关",
      ],
      answer: 1,
      explanation:
        "MockEngine 只替换传输层，返回预设响应，不会复现真实引擎的超时、代理与连接行为，也不解决序列化默认值语义这类契约问题。因此协议测试要显式覆盖字段缺失与显式 null，同时对引擎差异保留少量真机契约测试，而不是把 Mock 全绿当成端到端正确。",
    },
  ],

  // ===== kotlin-cross: kmp-sqldelight =====
  "kmp-sqldelight": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "Android 上把一次事务放在 Dispatchers.Default，另一个协程同时在 Dispatchers.IO 读同一张表，偶发卡死与 ANR。原因组合最准确的是？",
      options: [
        "驱动是阻塞的，连接与锁资源有限；事务必须固定在同一调度语义下，跨线程读写会撞连接与锁，应统一切到 IO 并缩短事务",
        "事务会自动切换线程，问题是 asFlow 背压",
        "SupportSQLite 不支持事务，必须改用 Room",
        "加 buffer 就能消除锁竞争",
      ],
      answer: 0,
      explanation:
        "SQLDelight 的驱动是阻塞实现，连接数与锁都由底层 SQLite 控制；事务跨调度器执行时，读写会争同一把锁，主线程被牵连就表现为 ANR。正确做法是把事务与读写统一放到 IO，缩小事务范围，并避免在事务里做网络或耗时计算。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "下拉刷新先从网络取数据写库，再由 asFlow 驱动列表；实际刷新后列表会闪回旧数据。原因与修法最准确的是？",
      options: [
        "asFlow 自带 replay=1，旧数据来自缓存",
        "SQLDelight 的 Flow 不感知更新，必须手动刷新",
        "网络层缓存没清空，与数据库无关",
        "网络结果与本地写入不在同一事务与顺序里，观察流会先发出旧快照；应把写入包在事务中按单一真源顺序提交，UI 只认数据库版本",
      ],
      answer: 3,
      explanation:
        "以数据库为单一真源时，UI 只应反映已提交的库状态；网络结果分步写入会让观察流在中间提交点发出旧快照，看起来就是闪回。把相关写入合并进一个事务、按确定顺序提交，并让 UI 只消费数据库版本，才能避免中间态泄漏。",
    },
  ],

  // ===== kotlin-cross: cmp-resources =====
  "cmp-resources": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "把 composeResources 里的图片替换后重新发版，Android 正常，iOS 上部分用户仍看到旧图；同一次改动里新增的深色变体也没有生效。原因组合最准确的是？",
      options: [
        "资源访问器在运行期生成，缓存无法失效",
        "资源系统只负责定位与读取，解码与缓存由平台实现持有，路径不变时旧图会残留；变体靠目录限定符匹配，命名不符会静默回退默认资源",
        "iOS 不支持深色变体，只能运行时切换",
        "图片必须在每次发版时改名才能被打包",
      ],
      answer: 1,
      explanation:
        "CMP 的资源系统只做定位与读取，图片解码和缓存仍由平台实现负责，路径不变时旧解码结果可能继续命中。多语言、深色与密度变体靠目录限定符匹配，目录命名不符合约定时系统会回退到默认资源而不是报错，问题就拖到运行期才暴露。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "共享层用 when(count) 手写复数文案，阿拉伯语上线后出现语法错误；同一套占位符在德语下顺序也乱了。最准确的两项原因是？",
      options: [
        "阿拉伯语没有复数形式，所以分支永远不匹配；占位符顺序由参数传入顺序决定",
        "资源系统会自动翻译 when 分支；顺序问题来自图片变体",
        "复数规则要按 locale 的 plural categories 处理，不能手写 n 的分支；占位符必须带序号声明，才能支持不同语序的替换",
        "应在 commonMain 调用 Android 的 plurals API；顺序问题来自字体",
      ],
      answer: 2,
      explanation:
        "不同语言的复数类别数量与规则并不一致，用 n 大于 1 之类的硬编码分支必然在部分语言上出错，应按 locale 的 plural categories 交给资源系统处理。占位符带序号则是为了在翻译调整语序时仍能把参数放到正确位置，参数传入顺序不能替代它。",
    },
  ],

  // ===== kotlin-cross: hybrid-jsbridge-security =====
  "hybrid-jsbridge-security": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "外部深链接可以打开容器内任意 URL，容器对这些页面开放全部 bridge 能力并允许混合内容。最准确的攻击链与修法是？",
      options: [
        "深链接只影响启动速度，关闭 JS 即可",
        "混合内容只影响图片加载，能力白名单无法限制具体方法",
        "只要页面是 HTTPS 就安全，不需要校验 origin",
        "外部可控 URL 进入受信容器后直接拿到原生能力；入口要校验深链接目标与页面 origin、按页面收敛能力白名单，并关闭混合内容与文件访问",
      ],
      answer: 3,
      explanation:
        "危险不在深链接本身，而在于它把外部可控页面带进了拥有原生能力的受信容器，页面来源与能力边界同时失守。修复要同时收紧入口与容器：校验深链接目标与页面 origin 及 frame、按页面下发能力白名单，并关闭混合内容与文件访问这类高频攻击面。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "老容器用 addJavascriptInterface 暴露同步对象，页面直接拿返回值；迁移到消息通道后同步逻辑全部失效。最准确的判断与方案是？",
      options: [
        "消息通道天生异步，必须把同步 API 改成回调或 Promise 并保留协议版本与请求 id；这也是收敛能力、去掉反射逃逸面的代价",
        "消息通道只在旧版本 WebView 上异步，提高 minSdk 就能同步",
        "应继续用 addJavascriptInterface，它没有额外安全风险",
        "用 evaluateJavascript 轮询即可替代，且不会引入竞态",
      ],
      answer: 0,
      explanation:
        "addJavascriptInterface 能把对象方法直接挂到页面上，所以看起来是同步返回；消息通道基于消息投递，本质异步，页面侧必须改成回调或 Promise。迁移的收益是去掉反射逃逸面并按方法收敛能力，代价就是协议要带版本、请求 id、超时与错误码，调用方也要重写同步假设。",
    },
  ],
};
