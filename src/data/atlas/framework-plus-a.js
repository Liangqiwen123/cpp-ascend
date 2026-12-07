// Native Atlas · Android Framework 扩展（A 部分：启动与进程 / IPC 与组件 / WMS 与显示）
// 与 framework.js 共用同一套 schema：sections 只用 p / h / code / callout / table 六种块。
// 这 12 章只描述稳定机制、可观测信号与版本差异，不绑定具体行号，也不重复已有章节的论证。

export const FRAMEWORK_PLUS_A_TOPICS = [
  {
    id: "init-rc-service",
    domainId: "framework",
    module: "启动与进程",
    title: "init.rc 里的 service：一行声明背后的进程契约",
    subtitle: "class 与 trigger 的分工、socket 的长期持有者，以及 restart 风暴是怎么形成的。",
    minutes: 44,
    difficulty: 3,
    tags: ["init.rc", "service", "class_start", "restart", "init.svc"],
    keyPoints: [
      "service 声明只描述「怎么起」，什么时候起由 class 与 trigger 决定；class_start 是批量的，属性 trigger 是精确的。",
      "socket 由 init 建好并长期持有，服务重启后继承同一个监听 fd，端口与 backlog 不会随进程消失。",
      "非 oneshot 服务退出后 init 会尽快重启，且不看退出码；只有 class 未启动或声明了 disabled 才保持停止。",
      "服务在存储或其 CE 子目录就绪前访问配置会失败退出，init 把它当普通退出处理，于是形成重启循环。",
      "init.svc.<name> 的四态加上成对的 Service exited 与 restarting 日志，是定位这类问题的起点。",
    ],
    sections: [
      {
        type: "p",
        text: "init.rc 里的一行 service 声明，看起来只是「可执行文件加参数」，实际是一份三方契约：init 负责在正确的时机 fork 并 exec，服务负责在拿到 fd 后把活干完，系统其余部分则通过 init.svc.<name> 这个属性判断它是否就绪。契约里最容易被忽略的是「时机」——声明本身不携带启动时间，启动时间由 class 与 trigger 决定。class_start 是批量动作，属性 trigger 是精确动作，两者混用就会出现「服务起来了但依赖还没准备好」，或者「服务根本没被启动」。要读懂这条链，得把声明、触发、身份切换、socket 继承与失败重启分开看；任何一段含糊，最后都会以开机时间或稳定性问题的形式还回来。实际排查里，最贵的不是「服务没起来」，而是「服务起来了但状态不对」：进程在、socket 在、属性是 running，业务却因为依赖未就绪而失败。把声明、启动、就绪这三层分开取证，才不会在错误的一层上改配置；改 rc 之前，先确认问题到底在哪一层。",
      },
      {
        type: "h",
        text: "声明、触发与状态机",
      },
      {
        type: "p",
        text: "service 的语法把「怎么起」和「谁让它起」分得很清楚。名字、可执行路径、参数、class、user 与 group、seclabel、capabilities、rlimit、socket、oneshot、disabled、onrestart 属于前者；什么时候起则由 class_start、start、exec_start 这些动作决定，而动作挂在 on boot、on post-fs-data、on property 这类 trigger 上。disabled 表示不随 class_start 启动，只能被显式 start；oneshot 表示退出后不再拉起。常见的错误是给一个需要存储的服务声明了很早的 class，或者干脆在存储就绪前 start 它，于是服务每次都失败退出。写声明时先问三件事：它依赖哪些挂载点与目录、它要什么身份、它失败后应该重启还是保持停止。还有一个隐含约束：同一个服务名只能声明一次，重复声明会被拒绝或覆盖。system 与 vendor 的 rc 文件可能都写了同名服务，改配置前先确认最终生效的是哪一份，否则改了半天发现根本没加载。",
      },
      {
        type: "p",
        text: "状态机只有四个值，但含义要看 oneshot。init.svc.<name> 在启动过程中依次给出 starting、running；进程退出后，oneshot 服务回到 stopped，非 oneshot 服务进入 restarting，由 init 再次 fork。init 不看退出码，也不做指数退避，只要服务还该跑、class 还在，就会尽快重启。onrestart 里的命令在每次重启之前执行，可以用它拉起依赖方或写日志，但不能用它做「失败几次就放弃」的判断。stopping 只出现在 init 主动停止服务的窗口里。把 getprop 的返回值与 logcat 里成对出现的 Service exited 和 restarting 对上，就能区分「起不来」与「起来又挂」这两类问题。另外，init 的 restart 与属性服务是两套机制：属性只记录状态，不驱动恢复。指望改一个属性让服务重新启动通常不会生效，除非有对应的 property trigger 显式 start；把「状态」与「控制」混在一起，是 rc 调试里最常见的误解。",
      },
      {
        type: "code",
        title: "socket、disabled 与属性触发：一份最小的 init.rc 片段",
        language: "bash",
        code: "# socket 由 init 创建，属主与权限位在声明里固定\nservice sample_sync /system/bin/sample_sync --config /data/vendor/sample/sync.conf\n    class late_start\n    user system\n    group system inet\n    socket sample_sync stream 660 system system\n    disabled\n    onrestart restart sample_worker\n\n# 依赖方通过属性精确触发，而不是赌 class 的先后\non property:sys.sample.storage_ready=1\n    start sample_sync",
      },
      {
        type: "h",
        text: "socket 与 fd：init 才是长期持有者",
      },
      {
        type: "p",
        text: "socket 选项让 init 在 fork 之前就把监听 fd 建好，属主、属组与权限位由声明决定，服务进程只负责继承并 accept。这个设计的意义在于：服务崩溃重启时，监听 socket 仍然活着，新进程继承同一个 fd 继续 accept，端口与 backlog 不会丢。反过来，如果 socket 由服务自己创建，重启窗口里客户端会直接 connection refused。init 不解析协议，accept 之后的一切都在服务里；也正因为如此，服务在 accept 之前挂掉，连接会堆在 backlog 里直到队列满。SELinux 的 label 决定谁能 connect，label 配错时客户端看到的是 permission denied，而不是连接超时。socket 的权限位只约束文件系统层面的访问，连接方还要过 SELinux 的 unix_stream_socket connect 检查；两层都过，客户端才能连上。调试时先看 ls -Z 的上下文，再看 avc 日志，比反复改 rc 有效得多。",
      },
      {
        type: "table",
        headers: ["现象", "init 侧原因", "确认方式"],
        rows: [
          ["init.svc.x 一直是 restarting", "非 oneshot 服务启动后立刻退出", "getprop 与 logcat 里的 Service exited"],
          ["init.svc.x 是 stopped", "声明了 disabled，或所属 class 未 start", "看 class_start 与 start 的 trigger"],
          ["socket 连不上", "socket 名、权限位或 SELinux label 不匹配", "ls -Z /dev/socket 与 dmesg 里的 avc"],
          ["服务起来了但没有权限", "user、group、seclabel 与实际访问不符", "ps -Z 与 /proc 里的 status"],
          ["开机停在同一段", "服务在存储就绪前同步执行", "logcat -b events 的 boot_progress 时间轴"],
          ["stop 之后又活了", "onrestart 或属性 trigger 再次 start", "grep 该服务名出现的所有 trigger"],
        ],
      },
      {
        type: "p",
        text: "身份切换发生在 exec 之前：init 按 user、group 调 setuid 与 setgid，按附加组调 setgroups，再按 seclabel 做域转换，capabilities 决定二进制还能保留哪些能力，rlimit 限制 fd 数与内存。顺序不能颠倒，因为一旦降权就再也回不去。这也解释了为什么「服务以 root 跑就行」是坏建议：root 只是绕过了权限检查，SELinux 域仍然会拒绝大部分路径。另一个细节是存储时序：用户解锁之前 CE 目录不可读，服务去读配置会得到 ENOENT 或 EACCES，而 init 只会把它当成普通退出处理，于是进入重启循环。服务若要访问 HAL 或驱动节点，还要在 sepolicy 里声明对应的 allow 规则。域转换成功但访问被拒时，表现是服务起来后在某个 ioctl 上立刻失败退出，日志里只有 errno，没有权限提示，很容易被当成代码 bug。",
      },
      {
        type: "h",
        text: "restart 风暴与取证",
      },
      {
        type: "p",
        text: "restart 风暴的典型形态是：服务在存储就绪前读配置失败，退出；init 立刻重启；再次失败。每一次重启都会拉起依赖它的服务，开机动画因此被拖长几十秒，而 logcat 里只有成对的 exited 与 restarting，看不出「为什么退出」。取证顺序应当是：先看 getprop init.svc.<name> 确认它在循环，再用 logcat -b events 的 boot_progress 时间轴确认卡在哪个阶段，然后用 logcat -b all 找该服务退出前的最后一行日志，最后用 dmesg 排除 SELinux 与挂载错误。若服务是被信号杀死，还要看 tombstone。不要一上来就改 init.rc 的 class，那只会把问题挪到另一个阶段。要确认「是不是这个服务拖慢了开机」，可以在测试机上把它临时改成 oneshot，或用属性开关延后启动，对比 boot_progress 的差值；生产环境不要直接删服务，那会把真正的依赖问题一起藏起来。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "init 服务不该承担业务初始化",
        text: "它没有重试预算、没有退避、没有依赖注入，失败就是重启循环。业务初始化放在 Application、App Startup 或 JobScheduler 里，才能被观测、被降级、被重试。init 只适合守护那些「进程活着就该干活」的原生服务。判断标准很简单：这个进程失败时，用户能不能感知、系统能不能重试；两个答案都是否，就不该放在 init 里。",
      },
    ],
    interview: [
      {
        q: "init 如何决定一个 service 什么时候启动？",
        level: "高频",
        a: "两个维度：class 决定它属于哪一批，trigger 决定这一批什么时候被 class_start；需要精确控制的用 start 或 exec_start 挂在属性与阶段 trigger 上。disabled 的服务不参与 class_start，只能被显式启动。启动顺序由 trigger 在 rc 文件中的先后与依赖关系保证，不是声明顺序，也不是 init 自动推导出来的。",
      },
      {
        q: "为什么 socket 要由 init 创建，而不是服务自己 bind？",
        level: "高频",
        a: "监听 fd 常驻在 init 手里，服务崩溃重启后继承同一个 fd 继续 accept，端口不会在重启窗口里被别的进程抢走，backlog 也不会丢。权限位、属主与 SELinux label 由 init 统一设定，服务不需要 root 就能拿到一个受控的入口。代价是协议与并发模型全在服务里，init 只负责建 socket。",
      },
      {
        q: "getprop init.svc.x 显示 restarting，你的排查步骤是什么？",
        level: "进阶",
        a: "先确认它是 oneshot 还是常驻服务、是否 disabled，排除声明问题；再看 logcat 里该服务退出前最后一行，确认是读文件失败、被信号杀死还是主动 exit；然后核对它依赖的存储路径与 SELinux 域；最后用 boot_progress 判断它对开机的影响。若每次重启的间隔几乎相同，说明失败点是确定性的，不是偶发竞争。",
      },
      {
        q: "oneshot 服务退出后 init.svc 变成 stopped，能说明它成功了吗？",
        level: "进阶",
        a: "不能。oneshot 只看进程是否退出，不看退出码，退出即 stopped。要判断成功，服务必须自己留下证据：写一个结果文件、置一个属性、或者通过 socket 回一个确认。把 oneshot 当「一次性任务且必然成功」是很多开机脚本静默失败的根源。",
      },
      {
        q: "开机被某个循环重启的 native 服务拖慢 30 秒，你怎么量化它的影响？",
        level: "系统",
        a: "用 boot_progress 的时间戳差看各阶段耗时，用 logcat 统计该服务在开机窗口内的 exited 次数与间隔，用 perfetto 的 sched 数据源看它每次重启占用的 CPU 与唤醒次数。要证明因果，可以在测试机上临时把它改成 oneshot 或延后启动，对比开机时间；生产环境则用属性开关做灰度，而不是直接改 rc。",
      },
      {
        q: "如果让你设计开机阶段的服务依赖方案，你会怎么做？",
        level: "系统",
        a: "不靠 sleep，也不靠 class 的偶然顺序。让被依赖方在真正就绪后写一个属性，依赖方用 on property 触发；失败要有显式标记，而不是无限重启；业务初始化不放进 init，交给能重试的框架。再加上可观测性：每个服务启动与就绪各打一条带耗时的事件日志，出问题时能直接排出时间轴。",
      },
    ],
    quiz: [
      {
        q: "一个服务声明了 class main 且没有写 disabled，它在什么时候被启动？",
        options: [
          "init 解析完声明就立即启动",
          "class_start main 被某个 trigger 触发时",
          "第一次有 binder 调用它时",
          "sys.boot_completed 置 1 之后",
        ],
        answer: 1,
        explanation:
          "声明只定义怎么起，class_start 才是启动动作；它通常挂在 boot 阶段的 trigger 上，所以服务不会在解析完就运行。",
      },
      {
        q: "非 oneshot 服务进程退出后，init 的行为是？",
        options: [
          "保持 stopped，直到下次开机",
          "等属性 trigger 再次出现才启动",
          "尽快重启，且不看退出码",
          "只重启一次，失败后放弃",
        ],
        answer: 2,
        explanation:
          "init 把非 oneshot 服务的退出视为需要恢复的状态，会尽快重新 fork；没有指数退避，所以确定性失败会变成重启循环。",
      },
      {
        q: "service 声明里的 socket 选项，真正的作用是？",
        options: [
          "让服务自己 bind 并监听",
          "由 init 建好监听 fd，服务继承后 accept",
          "为连接提供 TLS 加密",
          "限制同时连接的数量",
        ],
        answer: 1,
        explanation:
          "socket 由 init 创建并长期持有，服务只继承 fd；这样服务重启时端口与 backlog 都还在，客户端不会看到 connection refused。",
      },
    ],
  },

  {
    id: "systemserver-watchdog",
    domainId: "framework",
    module: "启动与进程",
    title: "system_server 的三批服务、boot phase 与 Watchdog 的判据",
    subtitle: "为什么某个 systemReady 里的同步调用会让整机停在开机动画，以及 Watchdog 到底在等什么。",
    minutes: 50,
    difficulty: 3,
    tags: ["system_server", "Watchdog", "boot phase", "systemReady", "dropbox"],
    keyPoints: [
      "三批服务按依赖划分，boot phase 把「构造完成」与「可以对外服务」拆成两件事。",
      "onBootPhase 的回调在 system_server 主线程串行执行，任何同步阻塞都会推迟后续阶段与桌面出现。",
      "Watchdog 只等注册过的 monitor，超时后 dump 全系统栈并杀掉 system_server；它不监控普通 binder 线程。",
      "超时根因通常是主线程长任务、锁竞争与同步回调，而不是 Watchdog 太敏感。",
      "取证顺序是 boot_progress 时间轴、dropbox 的 watchdog 记录、ANR trace，最后才是 perfetto。",
    ],
    sections: [
      {
        type: "p",
        text: "system_server 的启动不是「服务构造完就能用」。它先按依赖把上百个服务分三批创建，再按 boot phase 逐个通知「你可以开始对外提供服务了」，最后才允许桌面出现。把「构造完成」与「就绪」拆成两件事，是这套设计的核心：构造阶段只建立对象与注册 binder，就绪阶段才去碰别的服务。代价是任何一个 onBootPhase 或 systemReady 里的同步调用，都会把后续服务与开机完成时间一起推后。Watchdog 则站在另一侧，用一组注册过的 monitor 判断 system_server 的主线程是否还转得动；它给出的结论很粗暴，但取证信息足够定位到具体锁与调用栈。批次顺序只保证「构造」的先后，不保证「就绪」的先后。某个服务在 bootstrap 批构造，却要等 other 批的服务才能工作，这种跨批依赖只能靠 boot phase 或显式回调对齐，靠调用顺序是排不出来的。另一个细节是：phase 回调里抛出的异常不会中断整个启动流程，但会让该服务停在半初始化状态；日志里只有一条异常栈，后续功能缺失却可能在几分钟后才暴露。",
      },
      {
        type: "h",
        text: "三批服务与 boot phase",
      },
      {
        type: "p",
        text: "三批的划分依据是依赖，不是重要性。bootstrap 放那些「没有它连包都装不了」的服务：Installer、AMS、PMS、PowerManager、UserManager；core 放系统级但可以稍后初始化的服务，例如电池、使用统计、WebView 更新；other 放窗口、输入、网络、蓝牙、媒体这些面向具体功能的服务。WMS 在 other 批，因为它依赖包扫描结果与显示信息，又必须早于第一个 Activity 启动。批次之间没有自动依赖注入，顺序由 SystemServer 里显式的调用顺序保证；这也意味着调整一行调用位置，可能改变一整段开机行为。批次之间还有隐式资源依赖：PMS 的包扫描会拉起 dexopt，吃掉 IO 与 CPU；AMS 的构造会创建进程管理所需的目录与 socket。理解这些副作用，才能解释为什么只是调整一行调用顺序，开机时间就会变化几百毫秒。",
      },
      {
        type: "p",
        text: "boot phase 是第二阶段。SystemServiceManager 按固定顺序分发 onBootPhase：100 表示等待默认显示，500 表示核心服务已就绪，550 表示 ActivityManager 就绪，600 表示三方应用可以启动，1000 表示开机完成。回调运行在 system_server 的主线程上，串行执行；某个服务在 550 的回调里同步 binder 调用另一个还没就绪的服务，就会把 600 与 1000 一起推后。sys.boot_completed 只在最后的阶段才被置 1，所以「开机动画不停」经常等价于「某个 phase 的回调没回来」。phase 的编号也有语义：数值越大越晚，服务用它表达「我在这个时间点之后才可用」。但编号不是排序工具，不能自定义一个中间值把自己的服务插进去；真要插队，只能改 SystemServer 的调用顺序。",
      },
      {
        type: "code",
        title: "把开机阶段摊到时间轴上",
        language: "bash",
        code: "# 各阶段完成时间：缺哪一段，问题就在它之前\nadb shell logcat -b events -v time | grep -E \"boot_progress\"\n\n# 开机是否真的完成，zygote 是否稳定\nadb shell getprop sys.boot_completed\nadb shell getprop init.svc.zygote",
      },
      {
        type: "h",
        text: "Watchdog：一个只认 monitor 的裁判",
      },
      {
        type: "p",
        text: "Watchdog 在 bootstrap 阶段启动，是一个独立线程。各服务在构造时调用 addMonitor 把自己登记进去，Watchdog 周期性要求这些 monitor 在主线程上完成一次空转；超时时间默认 60 秒，实现上把超时切成两段，前半段用于观察，后半段仍未完成才判定卡死。判定之后它会 dump Java 线程栈、native 栈与锁信息，写进 dropbox 与 /data/anr，然后杀掉 system_server。它不监控普通 binder 线程，也不监控应用进程，所以「binder 线程池打满」不会直接触发 Watchdog，只会表现为所有调用一起变慢。Watchdog 的 dump 里，最有用的是主线程栈与它持有的锁，其次是各 monitor 的完成时间，能看出是某一个服务慢，还是整体被拖住。看 dump 时先找 Blocked in handler 与 Waiting on，再对照 system_server 的锁表。",
      },
      {
        type: "table",
        headers: ["boot phase", "典型职责", "卡住的后果"],
        rows: [
          ["WAIT_FOR_DEFAULT_DISPLAY", "等待主屏就绪", "WMS 不建 DisplayContent，窗口无处挂"],
          ["SYSTEM_SERVICES_READY", "核心服务互相绑定", "输入、电源、存储不可用"],
          ["ACTIVITY_MANAGER_READY", "AMS 完成 systemReady", "桌面无法启动，开机动画不停"],
          ["THIRD_PARTY_APPS_CAN_START", "放开三方应用与广播", "应用收不到 BOOT_COMPLETED"],
          ["BOOT_COMPLETED", "置 sys.boot_completed", "开机统计与自动化测试全部超时"],
          ["任一 phase 内", "同步 binder 调用未就绪服务", "后续 phase 全部顺延"],
        ],
      },
      {
        type: "p",
        text: "超时的根因通常不在 Watchdog 本身。常见的有三类：主线程长任务，例如包扫描、设置初始化、dexopt 抢 IO；锁竞争，AMS 的锁与 WMS 的锁被反向持有，主线程在等一个永远拿不到的锁；同步回调，某个服务在 systemReady 里回调应用或 HAL，而对方又在等 system_server。低内存设备上还多一类：主线程的代码页被换出，一次调度就要几十毫秒，累积起来同样会超时。判断方法不是看「谁最后被打印」，而是看主线程栈停在哪个锁或哪个 binder 调用上。还有一类容易被误判的问题：system_server 没死，只是某个 binder 线程被长事务占住，主线程仍在跑。此时没有 watchdog 记录，用户却已经觉得卡；要靠 binder 事务统计与线程栈区分，而不是等 dropbox。",
      },
      {
        type: "h",
        text: "开机卡住时的取证顺序",
      },
      {
        type: "p",
        text: "取证按时间轴走，而不是按直觉走。先确认 sys.boot_completed 与 init.svc.zygote，排除 zygote 循环重启；再用 boot_progress 找最后一个完成的阶段，缺口就是嫌疑段；然后 dumpsys dropbox --print 看是否有 system_server_watchdog 记录，有就顺着 trace 找主线程栈；没有记录说明 system_server 没被杀，问题更可能是某个 phase 的回调在等 binder，此时用 perfetto 抓 sched 与 binder 两个数据源，看主线程是在 Running、Runnable 还是 Blocked。最后才去怀疑具体服务，顺序反过来会浪费大量时间。如果 dropbox 里有多条 watchdog 记录，先看时间间隔：间隔稳定说明是确定性的启动路径问题，间隔随机更像锁竞争或内存压力。再看每次 trace 是否指向同一个栈，指向同一处才有稳定的修复目标。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "调大 Watchdog 超时不是修复",
        text: "它只是把一次可诊断的崩溃换成更长的黑屏。超时值反映的是「主线程被占用多久算异常」，不是性能预算；真正要改的是 systemReady 里的同步调用与锁的持有范围。判断标准是：这次超时能不能用「主线程被谁占住」解释；能解释就修占用，不能解释才去考虑超时值与 dump 开销。",
      },
    ],
    interview: [
      {
        q: "system_server 启动分哪三批，依据是什么？",
        level: "高频",
        a: "bootstrap 放 Installer、AMS、PMS、PowerManager 这类地基服务；core 放电池、使用统计、WebView 更新等系统级服务；other 放窗口、输入、网络、媒体等面向功能的服务。依据是依赖关系与「谁先能对外服务」，不是代码规模或重要性排序。批次之间没有自动注入，顺序由显式调用保证。",
      },
      {
        q: "boot phase 与 systemReady 有什么区别？",
        level: "高频",
        a: "boot phase 是 SystemServiceManager 按固定阶段号分发的全局回调，所有注册的服务都会收到；systemReady 是某个服务自己实现的「可以开始工作」入口，由 SystemServer 在合适的时机显式调用。前者负责广播节奏，后者负责具体绑定；两者的共同点是都跑在主线程，所以都不能做长同步调用。",
      },
      {
        q: "Watchdog 超时后做了什么，为什么用户看到的是重启？",
        level: "进阶",
        a: "它先记录 Java 与 native 栈、锁信息与部分服务状态，写入 dropbox 与 /data/anr，然后 kill system_server。system_server 是整机大多数系统服务的宿主，它一死，zygote 与框架层失去核心，系统只能走软重启或整机重启流程。所以用户看到的是开机动画重来，而不是某个应用崩溃。",
      },
      {
        q: "哪些阻塞不会触发 Watchdog？",
        level: "进阶",
        a: "普通 binder 线程池被占满、应用进程主线程 ANR、SurfaceFlinger 卡顿都不会直接触发它，因为 Watchdog 只要求注册过的 monitor 在主线程完成空转。system_server 的某个 binder 线程死锁也不一定触发，除非它恰好持有 monitor 需要的锁。这也是为什么很多「系统卡死」现场没有 watchdog 记录，需要自己抓 trace。",
      },
      {
        q: "开机停在动画，给你一台机器，你怎么在十分钟内定位？",
        level: "系统",
        a: "先取三个事实：sys.boot_completed、init.svc.zygote、boot_progress 的最后一条。这三者能区分 zygote 循环、system_server 卡住、某个 phase 卡住。然后看 dropbox 有没有 watchdog 记录，有就看 trace 的主线程栈；没有就 perfetto 抓五秒 sched 与 binder，看 system_server 主线程状态与最长的 binder 事务。最后才去对应服务的日志里找证据。",
      },
      {
        q: "如果某个 systemReady 必须等一个远端服务，你会怎么改？",
        level: "系统",
        a: "把「等」从主线程拿掉：注册一个回调或监听，systemReady 立即返回，等对方就绪后再推进依赖它的功能；同时给这个等待加超时与降级路径，超时就标记能力不可用而不是卡住开机。如果确实必须同步，至少把它放到 PHASE_BOOT_COMPLETED 之后，并用异步任务补状态，避免挡住桌面。",
      },
    ],
    quiz: [
      {
        q: "三批服务的划分依据是？",
        options: ["启动耗时", "代码规模", "依赖关系与就绪顺序", "是否为系统应用"],
        answer: 2,
        explanation:
          "bootstrap、core、other 是按「谁依赖谁、谁必须先能服务」排的；耗时与规模只是结果，不是划分标准。",
      },
      {
        q: "Watchdog 默认 60 秒超时，它是怎么用这段时间的？",
        options: [
          "一次性等满 60 秒再判定",
          "先等一半检查一次，再等一半仍未完成才判定",
          "每秒检查一次 monitor",
          "由被监控服务自己上报心跳",
        ],
        answer: 1,
        explanation:
          "实现上把超时切成两段：前半段观察，后半段仍未完成才 dump 并杀进程。这样既能容忍短暂抖动，又不会无限等待。",
      },
      {
        q: "以下哪种情况最可能直接触发 Watchdog？",
        options: [
          "应用主线程发生 ANR",
          "binder 线程池达到上限",
          "system_server 主线程在 systemReady 里同步等待",
          "SurfaceFlinger 掉帧",
        ],
        answer: 2,
        explanation:
          "Watchdog 只关心注册过的 monitor 能否在主线程完成空转。主线程被同步调用占住，monitor 就完不成；线程池满与应用 ANR 都不在它的判据里。",
      },
    ],
  },

  {
    id: "process-fork-exec",
    domainId: "framework",
    module: "启动与进程",
    title: "fork 与 exec：一次进程创建到底复制了什么",
    subtitle: "页表、fd 表、线程与 SELinux 域，以及 Zygote 为什么只 fork 不 exec。",
    minutes: 46,
    difficulty: 3,
    tags: ["fork", "exec", "COW", "CLOEXEC", "Zygote"],
    keyPoints: [
      "fork 复制页表与 fd 表，正文以写时复制共享；exec 换掉地址空间，保留 pid、未设 CLOEXEC 的 fd 与凭据。",
      "fork 只复制调用线程，其他线程持有的锁在子进程里永远不会释放，所以 fork 与 exec 之间只能做 async-signal-safe 的事。",
      "应用进程由 Zygote fork 后 specialize，不 exec，因此继承预加载类与 ART 运行时。",
      "fd 泄漏几乎都出在 exec 路径：漏设 CLOEXEC 会让子进程把父进程的 socket、日志与管道带进新程序。",
      "exec 之后 binder 的 mmap 已随旧地址空间消失，继承来的 fd 不能直接发事务。",
    ],
    sections: [
      {
        type: "p",
        text: "fork 与 exec 常被当成一个动作，其实是两个语义完全不同的系统调用。fork 复制出一个几乎一样的进程：页表、fd 表、凭据、信号处理都继承，正文以写时复制共享；exec 则把当前进程的地址空间整个换掉，只留下 pid、fd、凭据这些「进程外壳」。Android 的两条进程创建路径正好各用一半：应用进程只 fork 不 exec，继承 Zygote 预加载的类与运行时；init 的服务 fork 之后 exec，换上一个干净的原生程序。理解这两条路径的差别，才能解释「为什么应用进程起得快但 fork 很危险」，以及「为什么 exec 之后 binder 不能直接用」。更细的差别在「谁分配 pid」：fork 由父进程创建子进程，exec 只是让子进程换程序。所以 init 的服务在 exec 之前就已经是一个独立进程，exec 失败时留下的是一个立刻退出的空壳，而不是「没启动」。",
      },
      {
        type: "h",
        text: "fork 的复制语义与 COW",
      },
      {
        type: "p",
        text: "fork 返回时父子进程共享同一份物理页，页表被复制、页框被标记为只读，任何一方写入才触发缺页并复制。这套 COW 让 fork 的成本主要落在页表复制与后续缺页上，堆越大、映射越多，成本越高。fd 表是复制的，父子共享同一个打开文件描述，offset 也共享；凭据、工作目录、umask、rlimit、信号处理函数都继承。返回值有三态：父进程得到子进程 pid，子进程得到 0，失败得到 -1 并设置 errno。EAGAIN 通常意味着 pid 或内存耗尽，ENOMEM 意味着页表复制失败，两者在低内存设备上都不罕见。COW 还有一个副作用：子进程如果立刻 exec，父进程的页几乎不会被写，复制成本接近零；如果子进程留在原地跑 Java 代码，随着堆被写，COW 缺页会持续发生，内存逐步分裂。这解释了为什么 fork 完就 exec 更省内存。",
      },
      {
        type: "p",
        text: "更危险的是线程。fork 只复制调用线程，父进程里其他线程持有的 malloc 锁、ART 的堆锁、文件锁，在子进程里都处于「被持有」状态，却永远不会有线程来释放。因此 POSIX 规定 fork 之后、exec 之前只能调用 async-signal-safe 的函数；malloc、printf、甚至某些日志封装都可能让子进程死锁。glibc 与 bionic 都提供 pthread_atfork 钩子，但钩子只能覆盖自己知道的锁。Zygote 的规避方式是从结构上保证 fork 时只有一个线程在跑：事件循环单线程 accept，fork 前后由运行时做暂停与重置，这也解释了为什么 Zygote 不能用 binder 线程池来接收请求。bionic 与 glibc 的 atfork 实现不同，但语义一致：prefork 钩子按注册逆序执行，postfork 在父与子里分别执行；钩子里同样不能调用非 async-signal-safe 的函数，否则只是把死锁换了个位置。",
      },
      {
        type: "code",
        title: "看线程数、凭据与 fd 表",
        language: "bash",
        code: "# 线程数与安全上下文\nadb shell cat /proc/$(pidof system_server)/status | grep -E \"Threads|Uid|Seccomp\"\n\n# fd 表里是否有本该 CLOEXEC 的东西\nadb shell ls -l /proc/$(pidof system_server)/fd | head -20",
      },
      {
        type: "h",
        text: "exec 换掉了什么",
      },
      {
        type: "p",
        text: "execve 成功后，进程还是同一个 pid，但地址空间、堆栈、代码段全部换成新程序；线程只剩调用线程，其他线程直接消失；信号处理器重置为默认，被显式设为忽略的信号保持忽略；fd 表保留，除非该 fd 带 FD_CLOEXEC；uid、gid、工作目录、umask、环境变量都保留。对 Android 来说最关键的推论是：binder 的 mmap 随旧地址空间一起消失，继承来的 /dev/binder fd 即使还在，也不能再用于事务，新程序必须重新 open、重新 mmap、重新注册线程池。同理，ART 的运行时、预加载类、JIT 代码在 exec 之后一个都不剩。exec 之后环境变量仍然保留，这对 native 服务是隐患：父进程导出的 LD_PRELOAD、调试开关会被新程序继承，行为与单独启动不一致。init 启动的服务环境干净，Runtime.exec 继承的却是调用方的环境。",
      },
      {
        type: "table",
        headers: ["资源", "fork 之后", "exec 之后"],
        rows: [
          ["地址空间", "COW 共享", "整体替换"],
          ["fd 表", "复制，共享 offset", "保留，CLOEXEC 的除外"],
          ["线程", "只剩调用线程", "只剩调用线程（新程序）"],
          ["信号处理", "继承", "重置为默认，忽略保持"],
          ["凭据", "继承", "继承，除非程序自己改"],
          ["binder 映射", "继承，可继续用", "失效，必须重新打开"],
          ["预加载类与 ART", "继承", "全部消失"],
        ],
      },
      {
        type: "p",
        text: "fd 泄漏几乎都出在 exec 路径上。父进程打开 socket、日志文件、eventfd、管道时如果没有设 CLOEXEC，子进程 exec 之后仍然持有这些 fd：端口无法释放、日志被两个进程同时写、epoll 收到不该收的事件、管道读端永远不关闭导致对端读不到 EOF。Android 的 Java 层打开文件时通常带 O_CLOEXEC，native 代码则要自己显式设置，或者用带 e 标志的 fopen 模式。排查时看目标进程 /proc 目录下的 fd 与 fdinfo，再对照代码里 open 的 flag。另一个方向是反向泄漏：父进程该保留的 fd 被误设 CLOEXEC，exec 之后服务拿不到继承的 socket。另一个常被忽略的点是 offset 共享：fork 之后父子共用打开文件描述，父进程读了一半，子进程从一半之后继续读；如果子进程 exec 后把这个 fd 当配置文件读，就会从中间开始。需要独立 offset 时，应重新 open。",
      },
      {
        type: "h",
        text: "两条进程创建路径的取舍",
      },
      {
        type: "p",
        text: "Zygote 路径只 fork 不 exec，因此子进程直接继承预加载类、ART 堆与 JIT profile，冷启动省掉一次运行时初始化；代价是 fork 必须由单线程的 Zygote 发起，且 specialize 阶段要做 setresuid、setresgid、setgroups、setcon、rlimit、nice 与 oom_score_adj 这一整套身份切换，任何一步失败都要放弃这个进程。init 路径 fork 之后 exec，地址空间干净、可以跑任意二进制，但要付动态链接与运行时初始化的成本。Runtime.exec 与 posix_spawn 属于后者；posix_spawn 的返回值约定与 fork 不同，失败时返回错误码而不是设置 errno，封装时容易漏判。选进程创建路径还要考虑调试与安全：exec 出来的进程有独立的 maps 与符号，崩溃栈好读；Zygote 出来的进程共享大量映射，tombstone 里会出现许多与业务无关的帧。安全上，exec 后的进程可以更干净地降权并收紧 seccomp。用 perfetto 的 sched 数据源看 sched_process_fork 与 sched_process_exec 两个事件，能直接量出 fork 与 exec 之间隔了多久。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "fork 与 exec 之间只做一件事：exec",
        text: "这段窗口里唯一安全的是直接 exec 或 _exit。任何 malloc、printf、加锁、JNI 调用都可能因为继承了别人的锁而永久阻塞；需要日志就在 exec 之前写好，或者用 write 直接写 fd。一个实用检查：如果子进程在 exec 之前打了日志却永远没输出，先怀疑它卡在锁上，而不是怀疑日志级别。",
      },
    ],
    interview: [
      {
        q: "fork 之后哪些资源是共享的，哪些是复制的？",
        level: "高频",
        a: "物理页共享、页表复制，写入时才复制页；fd 表复制，父子共享同一个打开文件描述与 offset；凭据、工作目录、umask、rlimit、信号处理都继承。线程只复制调用线程。理解「打开文件描述共享、fd 表独立」很关键，它解释了为什么父子会互相影响 offset，但关闭 fd 不会影响对方。",
      },
      {
        q: "为什么多线程进程 fork 之后容易死锁？",
        level: "高频",
        a: "fork 只复制调用线程，其他线程手里的锁在子进程里仍是「已持有」，却没有线程会释放。子进程一旦调用 malloc 或 printf，就可能撞上这把锁并永久等待。POSIX 因此规定这段窗口只能调用 async-signal-safe 的函数；真正的解法是避免在多线程进程里 fork，或者 fork 后立刻 exec。",
      },
      {
        q: "exec 之后 binder 还能用吗？",
        level: "进阶",
        a: "不能直接用。binder 依赖 open 之后的 mmap，exec 会替换整个地址空间，映射随之消失；继承来的 fd 即使还在，也缺少映射与线程池注册。新程序必须重新打开驱动、重新 mmap、重新 joinThreadPool。很多 native 进程「明明继承了 binder fd 却调不通」就是这个原因。",
      },
      {
        q: "CLOEXEC 解决什么问题，漏设会怎样？",
        level: "进阶",
        a: "它让 fd 在 exec 时自动关闭，避免子进程继承不该拥有的句柄。漏设会造成端口无法释放、日志被两个进程写、管道 EOF 不到、epoll 收到不属于自己的事件。反向的坑是给该继承的 fd 设了 CLOEXEC，exec 后服务拿不到父进程准备好的 socket。",
      },
      {
        q: "Zygote 为什么选择 fork 而不是 fork 加 exec？",
        level: "系统",
        a: "因为应用进程需要 Zygote 已经预加载的类、资源与 ART 运行时。exec 会把这些全部丢掉，冷启动就要重新做一遍类加载与运行时初始化。只 fork 的代价是必须保持 Zygote 单线程、fork 后 specialize 要小心处理身份与锁，所以 Zygote 的结构比普通守护进程严格得多。",
      },
      {
        q: "如果让你排查一个 native 服务的 fd 泄漏，你会怎么做？",
        level: "系统",
        a: "先确认泄漏形态：是 fd 总数持续上涨，还是某类 fd 上涨。用 /proc 下的 fd 与 fdinfo 按类型聚合，结合 ls -l 看指向；再看代码里 open、socket、pipe 是否带 CLOEXEC，以及 fork/exec 的位置。如果只在 exec 之后出现，重点查继承；如果在进程内部增长，重点查错误路径是否漏 close。最后加一个周期性 fd 计数上报，避免下次靠猜。",
      },
    ],
    quiz: [
      {
        q: "fork 之后，父子进程的 fd 关系是？",
        options: [
          "完全独立，互不影响",
          "复制 fd 表，共享同一个打开文件描述与 offset",
          "子进程得到副本，offset 相互独立",
          "只有标准输入输出被继承",
        ],
        answer: 1,
        explanation:
          "fd 表是复制的，但表项指向同一个打开文件描述，所以 offset 与文件状态共享；这也意味着父子会互相推进读写位置。",
      },
      {
        q: "execve 成功之后，下面哪项不会保留？",
        options: ["pid", "未设 CLOEXEC 的 fd", "其他线程", "工作目录"],
        answer: 2,
        explanation:
          "exec 会替换地址空间并只保留调用线程，其他线程直接消失；pid、fd 与工作目录都保留到新程序里。",
      },
      {
        q: "fork 与 exec 之间调用 malloc 的风险是？",
        options: [
          "一定返回 NULL",
          "可能因继承的堆锁永久阻塞",
          "会触发 SIGSEGV",
          "会自动触发 exec",
        ],
        answer: 1,
        explanation:
          "子进程只复制了调用线程，堆锁可能仍处于被其他线程持有的状态，malloc 会一直等下去。这段窗口只应调用 async-signal-safe 的函数。",
      },
    ],
  },

  {
    id: "app-zygote-usap",
    domainId: "framework",
    module: "启动与进程",
    title: "USAP 池：把 fork 从关键路径上挪走",
    subtitle: "未 specialize 进程的复用、池大小的取舍，以及 specialize 失败后的回退。",
    minutes: 45,
    difficulty: 3,
    tags: ["USAP", "Zygote", "specialize", "进程池", "冷启动"],
    keyPoints: [
      "USAP 是 Zygote 预先 fork 好但未 specialize 的进程，启动应用时直接接手参数完成身份切换，省掉 fork 的页表与 fd 复制。",
      "未 specialize 意味着它不能加载应用代码、不能 attach、没有 binder 服务，只能在池里等参数。",
      "池大小是内存与命中率的权衡，低内存设备上池子被压小，冷启动退化为普通 fork。",
      "specialize 失败时进程直接退出，应用侧表现为起不来，系统可能回退到普通 fork 重试。",
      "观测点是 ps 里的 usap32 与 usap64、Zygote 的池日志，以及 perfetto 里 fork 与 specialize 的先后。",
    ],
    sections: [
      {
        type: "p",
        text: "冷启动里有一段与业务无关的固定成本：fork。Zygote 的堆越大，复制页表与 fd 表就越贵，而这段时间用户只能看着启动画面。Android 10 引入的 USAP（Unspecialized App Process）把这笔成本挪出关键路径：Zygote 在空闲时先 fork 出若干进程，让它们停在 socket 上等参数；真正启动应用时，直接把 fork 参数交给其中一个，由它自己完成身份切换。USAP 不是缓存，也不是进程复用——它是一次性的、未 specialize 的进程，用完即弃，池子再补。理解它，等于理解「fork 贵在哪、身份切换贵在哪」。它也不是进程复用：一个 USAP 只服务一次启动请求，specialize 之后就是普通应用进程，不会再回到池子。池子是单向消耗的，补充由 Zygote 在合适时机触发，所以池子永远是「消耗—补充」的循环，而不是缓存的命中与淘汰。",
      },
      {
        type: "h",
        text: "USAP 是什么：一个还没有身份的进程",
      },
      {
        type: "p",
        text: "USAP 只完成了 fork，没有完成 specialize。它仍然带着 zygote 的 uid 与域，没有加载任何应用代码，没有 attach 到 AMS，也没有可用的 binder 服务；它唯一做的事是阻塞在一条本地 socket 上，等 Zygote 把启动参数写过来。参数包括 uid、gid、附加组、runtime flags、targetSdk、seinfo、nice name、rlimit 与挂载命名空间相关配置。收到参数后，它在自己的进程里执行 setresuid、setresgid、setgroups、setcon，再进入 RuntimeInit，最后调用应用的入口。整个 specialize 过程不涉及 exec，因此预加载的类与 ART 堆仍然有效。派生的细节还有：USAP 与 Zygote 之间是一条私有 socket，参数以固定格式写入，读端在 specialize 之前只做最小解析。参数格式属于系统内部接口，两端必须一起改；应用侧看到的仍然是普通的启动请求。",
      },
      {
        type: "p",
        text: "为什么值得提前 fork：fork 要复制页表、fd 表、信号结构与各种内核对象，Zygote 的堆里装着预加载类和资源，页表规模不小。把这步放在开机后或启动间隙做，用户感知到的启动时间就少一段。为什么不能提前 specialize：应用的身份、包名、seinfo、targetSdk、rlimit 在启动请求到达时才知道；提前 specialize 等于把一个进程绑定到某个应用，池子就失去复用价值。USAP 的设计正好卡在两者之间：fork 可以提前，身份必须延后。还有一个容易被忽视的收益：fork 提前之后，页表复制与后续缺页被挪到空闲时段，启动时的长尾抖动变小；对首帧敏感的场景，这比平均启动时间更有价值。代价是池子占着内存，会挤占页缓存。还有一点：USAP 池的收益在热启动与冷启动上不同，热启动不需要 fork，池子帮不上忙；把优化目标定在冷启动，才值得调池。池子的存在也让进程创建耗时这个指标难以解释，统计时要按路径分组。",
      },
      {
        type: "code",
        title: "USAP 在进程表与日志里的样子",
        language: "bash",
        code: "# USAP 在 ps 里的名字是 usap32 / usap64\nadb shell ps -A -o PID,PPID,NAME | grep -E \"usap32|usap64\"\n\n# Zygote 的池日志：补充、收缩与超时\nadb shell logcat -d -s Zygote | grep -iE \"usap|pool\"",
      },
      {
        type: "h",
        text: "池化带来的取舍",
      },
      {
        type: "p",
        text: "池子大小是内存与命中率的权衡。池越大，启动请求到达时越可能直接命中，但每个 USAP 都占一份 COW 页、一份 fd 表与一份内核结构，内存紧张时它们会先被 lmkd 回收。池子的上下限与补充阈值由 DeviceConfig 的 runtime_native 命名空间控制，补充还有延迟，避免短时间内反复 refill 造成抖动。低内存设备上池子可能被压到很小甚至为 0，此时冷启动退化为普通 fork，行为正确但慢。判断一台设备是否真的用上了 USAP，不能看配置，要看 ps 里是否有 usap 进程以及 Zygote 的池日志。补充策略通常是「按需补到下限、超过上限就停」，补充本身也要 fork，所以 refill 期间会有短暂的 CPU 峰值。如果补充太频繁，启动路径与补充路径会互相抢 CPU，这也是引入延迟的原因。",
      },
      {
        type: "table",
        headers: ["维度", "普通 fork 路径", "USAP 接手"],
        rows: [
          ["启动延迟", "含 fork 的页表与 fd 复制", "省掉 fork，只剩 specialize"],
          ["内存", "只有子进程的 COW 页", "池中每个进程各占一份"],
          ["失败可见性", "fork 失败立即返回错误", "specialize 失败进程直接消失"],
          ["低内存", "不受池影响", "池被回收，退化为普通 fork"],
          ["身份", "fork 后立即 specialize", "参数到达后才 specialize"],
        ],
      },
      {
        type: "p",
        text: "specialize 失败是这条路径上最容易被忽略的分支。setresuid 失败、SELinux setcon 失败、rlimit 设置失败、挂载命名空间配置失败，USAP 都会直接退出，Zygote 侧只看到 socket 关闭。AMS 侧表现为目标进程没有起来，可能回退到普通 fork 重试一次；如果每次都失败，用户看到的是「点应用没反应」。另一种情况是 USAP 在 specialize 之前被 lmkd 杀掉，池子少一个，但 Zygote 不一定会立刻补满，要等下一次 refill 时机，于是接下来几次冷启动都退化。specialize 失败还有一类不明显来源：USAP 在池里待得太久，状态与 zygote 的假设不一致（被冻结过、被 ptrace 过），specialize 时检查失败。池里的进程不是「永远新鲜」的，超时清理就是为这种情况准备的。",
      },
      {
        type: "h",
        text: "失败模式与观测",
      },
      {
        type: "p",
        text: "观测分三层。进程层看 ps 里的 usap32 与 usap64 数量，以及它们是否长期停在可中断睡眠；日志层看 Zygote 的 pool size、refill 与 specialize 失败；时间层用 perfetto 的 sched 数据源配合 ftrace 的 sched_process_fork 事件，确认一次启动里 fork 与 specialize 的先后。如果冷启动慢但 fork 很快，瓶颈就不在进程创建，而在 specialize 之后的 Application 初始化；反过来，如果 fork 本身占了十几毫秒，说明堆太大或池子没命中，应该先看池配置与内存压力。要量化收益，可以对比同一应用在池命中与未命中时的启动耗时，并扣除 Application 初始化的方差；更严谨的做法是用 perfetto 的启动切片，把 fork、specialize、bindApplication 与首帧分成四段，分别看分位数。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "USAP 数量不是进程泄漏指标",
        text: "它们是池里的空进程，没有应用身份，也不对应任何包。用 dumpsys meminfo 或 ps 判断泄漏时，要先把 usap32 与 usap64 排除，否则会把正常的池子当成异常增长。看到 usap 进程占着内存，先看池配置与内存压力，而不是直接杀进程；杀了也会被补回来。",
      },
    ],
    interview: [
      {
        q: "USAP 是什么，它和普通应用进程有什么区别？",
        level: "高频",
        a: "它是 Zygote 预先 fork 但尚未 specialize 的进程，带着 zygote 的身份，没有应用代码、没有 attach、没有 binder 服务。普通应用进程已经完成 specialize 与 attach，能跑应用逻辑。USAP 的价值在于把 fork 的成本提前付掉，收到启动参数后再花很短的时间完成身份切换。",
      },
      {
        q: "为什么 USAP 不能在池里就完成 specialize？",
        level: "高频",
        a: "因为 specialize 需要 uid、gid、包名、seinfo、targetSdk、rlimit 这些启动请求到达时才知道的参数。提前 specialize 等于把一个进程绑定到某个具体应用，池子里的其他进程就不能复用于别的应用，命中率与内存占用都会变差。所以 fork 提前、身份延后是唯一可行的折中。",
      },
      {
        q: "USAP 池大小如何影响冷启动与内存？",
        level: "进阶",
        a: "池越大命中率越高，冷启动越少付 fork 成本；但每个空进程都占 COW 页、fd 表与内核结构，内存紧张时会被回收。池的上下限与补充阈值由 DeviceConfig 控制，补充有延迟以避免抖动。低内存设备上池子被压小，冷启动退化为普通 fork，这正是低端机启动慢的一个结构性原因。",
      },
      {
        q: "specialize 失败时系统会怎样？",
        level: "进阶",
        a: "USAP 在 setuid、setcon、rlimit 或命名空间配置失败时直接退出，Zygote 只看到 socket 断开。AMS 侧表现为进程没有起来，通常回退到普通 fork 再试一次；若根因是权限或策略配置，重试也会失败，用户看到的是启动中断。日志里要同时看 Zygote 的 specialize 失败与 AMS 的启动超时。",
      },
      {
        q: "如何验证一台设备上的 USAP 是否真的生效？",
        level: "系统",
        a: "不要看配置，看行为。连续冷启动几个应用，同时抓 ps 与 logcat：ps 里应有 usap32 或 usap64，日志里应有池的补充与命中；再用 perfetto 对比启动线程的时间线，确认 fork 与 specialize 是否分离。如果池一直是 0，先看内存压力与 DeviceConfig，再看设备是否在低内存档位。",
      },
      {
        q: "如果让你设计进程预热方案，你会把哪些工作提前？",
        level: "系统",
        a: "只提前那些「与具体应用无关、且失败也无副作用」的工作：fork、运行时初始化、常用类与资源加载。身份绑定、权限切换、包相关配置必须延后，因为它们依赖请求参数，提前做会把错误固化。还要有回收策略与上限，否则预热会变成内存负债；最后用命中率与冷启动分位数验证收益。",
      },
    ],
    quiz: [
      {
        q: "USAP 进程在 ps 里的名字通常是？",
        options: ["app_process", "usap32 或 usap64", "zygote64", "system_server"],
        answer: 1,
        explanation:
          "USAP 以 usap32 与 usap64 出现在进程表里，没有应用包名；看到它们不要当成异常进程。",
      },
      {
        q: "USAP 不能在池里提前 specialize 的主要原因是？",
        options: [
          "内存不够",
          "身份与参数要到启动请求到达时才知道",
          "内核不允许提前 setuid",
          "会被 Watchdog 杀掉",
        ],
        answer: 1,
        explanation:
          "uid、seinfo、targetSdk 等参数来自具体启动请求；提前 specialize 会把进程绑定到某个应用，池子就失去复用意义。",
      },
      {
        q: "池子被 lmkd 回收后，冷启动会怎样？",
        options: [
          "直接失败",
          "退化为普通 fork，变慢但结果正确",
          "自动重建池并立即命中",
          "改用缓存进程",
        ],
        answer: 1,
        explanation:
          "池子只是加速手段，不是正确性依赖。池空时 Zygote 走普通 fork，启动仍然成功，只是多付一次 fork 成本。",
      },
    ],
  },
  {
    id: "binder-thread-pool",
    domainId: "framework",
    module: "IPC 与组件",
    title: "binder 线程池：谁在等，谁在堵",
    subtitle: "按需扩容的上限、同步调用如何吃掉线程，以及 oneway 也会阻塞的原因。",
    minutes: 48,
    difficulty: 3,
    tags: ["binder", "线程池", "BR_SPAWN_LOOPER", "oneway", "阻塞"],
    keyPoints: [
      "每个进程的 binder 线程由驱动按需扩容，上限是 max_threads，默认 15；到顶后新事务排队而不是失败。",
      "同步调用在返回前一直占着调用线程与服务端线程，长链路会把两端线程池同时耗尽。",
      "oneway 不等待 reply，但仍要占目标进程的异步缓冲区，缓冲区满时发送方同样阻塞。",
      "线程池耗尽的表现是所有调用一起变慢，而不是某一个接口变慢。",
      "取证要看 binder 线程数、/proc 状态、ANR native 栈与 perfetto 的事务时序，Watchdog 看不到这一类阻塞。",
    ],
    sections: [
      {
        type: "p",
        text: "binder 的线程池是「按需扩容、有上限、用完不回收」的。很多「系统卡了」的现场，最后都能落到一句话：线程都在等，没有线程能接新活。理解这件事要分清三个池：调用方进程的线程池、服务端进程的线程池，以及每个进程那块约 1MB 的 binder 缓冲区。同步调用会同时占住调用方与服务端的各一个线程；oneway 不占调用方的等待时间，但仍要占目标进程的缓冲区。把线程与缓冲区分开算，才能解释为什么「线程数没满也会超时」，以及为什么「调大线程池」经常没有效果。还有一个常见误判：把 binder 线程数当成并发能力。真正决定吞吐的是每个事务的持有时长，线程只是上限；事务里做一次磁盘 IO 或等一把锁，15 个线程也会瞬间打满。优先级继承会让高优先级调用把服务端线程拉起来，但它只改变调度顺序，不改变池子的容量，别把及时调度误当成线程够用。",
      },
      {
        type: "h",
        text: "扩容与上限",
      },
      {
        type: "p",
        text: "每个进程第一次碰 binder 时会打开驱动并 mmap 一块缓冲区，随后成为 binder 线程。服务端收到事务时如果没有空闲线程，驱动发 BR_SPAWN_LOOPER 要求扩容；IPCThreadState 在循环里收到这条命令就新起一个线程，新线程同样 join 到驱动。上限由驱动的 max_threads 参数决定，默认 15；到顶之后新事务只能在队列里排队，不会失败，也不会告警。因此线程池打满的第一表现是「延迟整体抬升」，而不是某个接口报错。线程池还有一个隐式成本：每个线程都有自己的栈与线程局部存储，15 个线程不算多，但如果每个线程都在等锁，内存与调度开销会白白增加。池子只在需要时扩容，空闲线程不会退出，所以一个曾经打满的进程会长期保留高峰时的线程数，内存曲线也随之抬高。",
      },
      {
        type: "p",
        text: "线程池的分工取决于服务实现。默认情况下服务方法在池线程执行，主线程继续跑 Looper，所以一个耗时方法只会占住一个池线程；如果实现把工作 post 回主线程，池线程很快空出来，但主线程成为新的瓶颈，队列变长、延迟上升。AMS 的很多方法直接在 binder 线程执行并持有 AMS 锁，这意味着「池线程」与「全局锁」会叠加：线程够，但都在等锁，效果与线程不够一样。链式调用里，超时设置很关键：下游没有超时，上游的线程就一直被占着；一层层叠加，最终把最上游的线程池耗尽。给每个跨进程调用设超时，是防止线程池被慢下游拖垮的最便宜手段。反过来，超时太短会让正常的慢调用被误杀，重试又进一步放大流量，所以超时要和重试策略一起定。",
      },
      {
        type: "code",
        title: "线程数、状态与驱动统计",
        language: "bash",
        code: "# 看 system_server 的 binder 线程数量与状态\nadb shell ps -T -p $(pidof system_server) | grep binder | wc -l\nadb shell ps -T -p $(pidof system_server) | grep binder | head\n\n# 驱动的统计信息需要 root，失败时忽略即可\nadb shell cat /sys/kernel/debug/binder/stats 2>/dev/null | head -20",
      },
      {
        type: "h",
        text: "同步调用链如何吃线程",
      },
      {
        type: "p",
        text: "同步事务的占用是成对的：调用方线程阻塞在 ioctl 等 reply，服务端线程执行方法。如果服务端方法又同步调用第三个进程，就再占一对线程；链路越长，占用越久。A 调 B、B 调 C、C 又回调 A 时形成环，三端的线程都在等对方，谁也不会先释放。oneway 省掉了等 reply 的时间，但如果目标进程的异步缓冲区满了，发送方仍会阻塞在入队上，所以「改成 oneway 就不会卡」是个幻觉。还有一个与线程无关的瓶颈：binder 驱动里的锁。大量小事务会把锁竞争放大，极端情况下加线程只会增加争抢。遇到线程不满但吞吐上不去，要看事务大小与并发度；把多个小调用合并成一次批量调用，往往比调大池子更有效。",
      },
      {
        type: "table",
        headers: ["现象", "机制", "确认方式"],
        rows: [
          ["所有 binder 调用一起变慢", "服务端池线程耗尽或在等锁", "ps -T 看 binder 线程数与状态"],
          ["单个接口慢，其余正常", "该方法自身耗时或持有锁", "perfetto 看该方法的事务时长"],
          ["主线程栈停在 transact", "同步调用等 reply", "ANR trace 的 native 栈"],
          ["TransactionTooLargeException", "Parcel 超过缓冲区容量", "看事务大小与传递的对象"],
          ["oneway 也卡", "目标进程异步缓冲区满", "看目标进程事务量与内存"],
          ["重启后短时恢复", "重启清空了队列与锁状态", "对比重启前后的线程状态"],
          ["线程数长期贴着上限", "并发需求超过池容量", "ps -T 统计与队列长度"],
          ["CPU 不高但延迟高", "线程在等锁或等 reply", "栈采样与 perfetto 切片"],
        ],
      },
      {
        type: "p",
        text: "缓冲区与线程是两条独立的约束。每个进程 mmap 的 binder 空间大约 1MB，同步事务的请求与回复、oneway 的异步事务都从这里分配；单个 Parcel 超过剩余空间会直接失败并抛 TransactionTooLargeException，而不是排队等待。异步事务堆积会占满空间，让新的同步事务也分配不到缓冲区，于是出现「线程有空、事务却发不出去」。传输大对象应该走 ashmem 或文件描述符，而不是把 Bitmap 塞进 Bundle。取证时不要只看 system_server：调用方进程的线程状态同样重要。很多系统卡其实是某个应用的主线程在同步调用 system_server，而 system_server 又在等这个应用的另一条链路，两头都在等，单独看任何一侧都像是对方的问题。",
      },
      {
        type: "h",
        text: "取证：线程、buffer 与 trace",
      },
      {
        type: "p",
        text: "取证先分层。进程层用 ps -T 看 binder 线程数量、状态与 CPU 时间，判断是「线程不够」还是「线程都在等」；内核层用驱动的 stats 看活跃事务与等待队列；应用层看 ANR trace 里主线程是否停在 native 的 transact；时序层用 perfetto 的 binder 数据源看事务从进入到回复的耗时与调用链。较新的系统还提供按接口聚合的调用统计，能直接看出是哪个 AIDL 接口在拖慢整体。如果怀疑是某个接口的问题，可以按接口维度统计事务数量与耗时，找出调用次数不多但每次都很慢的接口。这类接口往往在持锁做重活，或者同步回调进了应用；优化它们比扩容更有效，也更容易用 trace 验证。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "调大线程池治不了死锁",
        text: "线程上限只是并发度，不是吞吐承诺。双向等待、锁顺序反转、同步回调成环，都不是加线程能解决的；加线程只会让更多线程一起卡在同一个锁上，并把内存与调度开销一起推高。一个经验法则：线程池满时先找「谁在等谁」，而不是「谁最忙」；忙的线程通常只是表象，真正的阻塞点在它等待的对象上。",
      },
    ],
    interview: [
      {
        q: "binder 线程池是怎么扩容的，上限是多少？",
        level: "高频",
        a: "服务端收到事务时若没有空闲线程，驱动发 BR_SPAWN_LOOPER，IPCThreadState 在循环里新起线程并 join 驱动。上限由驱动的 max_threads 参数决定，默认 15。到顶后新事务排队而不是失败，所以表现是延迟升高而不是报错。扩容是按需的，线程不会因为空闲而被回收。",
      },
      {
        q: "一次同步 binder 调用会占用几个线程？",
        level: "高频",
        a: "调用方一个、服务端一个，各占一个直到调用返回。如果服务端继续同步调用下游，就再占一对。链式调用的总占用随链路长度线性增长，这也是为什么「加一层封装」会显著改变并发能力；oneway 只省掉调用方的等待，不省服务端的执行线程。",
      },
      {
        q: "oneway 为什么也会阻塞？",
        level: "进阶",
        a: "因为 oneway 只是不等待 reply，事务仍要写进目标进程的异步缓冲区。缓冲区满时，发送方会阻塞在入队上，直到目标进程消化掉一部分。线程池满、目标进程被冻结、目标主线程被占住都会让缓冲区消化变慢，最终反馈到发送方。",
      },
      {
        q: "线程池没满但调用超时，可能是什么原因？",
        level: "进阶",
        a: "常见三类：服务端线程都在等同一把锁，线程数够但没有进展；目标进程的缓冲区满，事务发不出去；调用链中间某个进程被冻结或调度不到 CPU。判断要看线程状态而不是只看数量：大量线程处于可中断睡眠且栈停在 futex 或 binder，基本可以确定是锁或链式等待。",
      },
      {
        q: "如何判断 system_server 的 binder 线程是不是瓶颈？",
        level: "系统",
        a: "先看线程数与状态分布，再看是否有大量线程停在同一个锁或同一个下游调用上；然后用 perfetto 统计事务耗时分布，确认长尾是集中在少数接口还是普遍变慢；最后对照 system_server 的 CPU 使用率，区分「等锁」与「算不动」。如果线程数长期贴着上限且队列在涨，才是真正的容量问题。",
      },
      {
        q: "设计一个跨进程调用链，怎么避免双向等待？",
        level: "系统",
        a: "规定调用方向，禁止反向同步回调：回调一律 oneway 或投递到自己的线程池；必须双向时用请求 ID 与超时，不要在持有锁时发起跨进程调用；把长链路拆成状态机，用事件推进而不是层层等待。最后给每层加超时与降级，让环在形成之前就被超时打断。",
      },
    ],
    quiz: [
      {
        q: "binder 线程池的上限由什么决定？",
        options: [
          "应用 Manifest 里的配置",
          "驱动参数 max_threads，默认 15",
          "CPU 核数",
          "进程的内存大小",
        ],
        answer: 1,
        explanation:
          "上限在 binder 驱动侧，默认 15，按进程生效；应用侧只能决定自己起多少线程去 join，不能突破驱动上限。",
      },
      {
        q: "一次同步 binder 调用会占用几个线程？",
        options: ["只有调用方", "只有服务端", "调用方与服务端各一个", "三个"],
        answer: 2,
        explanation:
          "调用方阻塞等 reply，服务端执行方法，各占一个；链式调用会继续叠加，直到最末端返回。",
      },
      {
        q: "oneway 调用在什么情况下仍会阻塞？",
        options: [
          "永远不会",
          "目标进程的异步缓冲区满",
          "服务端没有 binder 线程",
          "调用方没有权限",
        ],
        answer: 1,
        explanation:
          "oneway 省掉的是等待 reply，不是入队；目标缓冲区满时发送方会阻塞在入队上，直到对方消化。",
      },
    ],
  },

  {
    id: "aidl-oneway",
    domainId: "framework",
    module: "IPC 与组件",
    title: "oneway 的承诺与不承诺：异步调用的边界",
    subtitle: "FLAG_ONEWAY 的真实语义、顺序保证的边界、异步 buffer 与丢失的失败。",
    minutes: 42,
    difficulty: 3,
    tags: ["AIDL", "oneway", "FLAG_ONEWAY", "异步", "顺序"],
    keyPoints: [
      "oneway 只改变是否等待 reply，不改变编码、权限检查与目标进程的缓冲区占用。",
      "同一节点同一发送线程的 oneway 保序，但与同步调用混用时没有全局顺序。",
      "oneway 无法把远端异常带回，服务端崩溃与权限拒绝都表现为「没发生」。",
      "异步缓冲区是目标进程共享的，oneway 洪水会拖慢该进程的所有调用。",
      "oneway 适合通知与事件，不适合必须送达的命令；关键路径要加确认或幂等重试。",
    ],
    sections: [
      {
        type: "p",
        text: "oneway 是 AIDL 里最容易被当成「异步方法」的修饰符。它只承诺一件事：调用方不等待回复。它不承诺送达、不承诺顺序、不承诺异常能被感知，也不减少序列化成本。很多线上问题来自把 oneway 当成消息队列：以为发出去就一定到、以为先发后发的顺序一定对、以为服务端崩了会收到通知。把 oneway 放回 binder 的语义里看——它只是把事务放进目标进程的异步队列——这些误解就会消失，设计边界也随之清楚。另一个误解是 oneway 可以绕过权限：权限校验与 SELinux 检查照旧，被拒时调用方通常也看不到，因为返回值被忽略了。这让权限问题在 oneway 接口上更难发现，只能靠服务端日志或后续的同步调用来暴露。",
      },
      {
        type: "h",
        text: "FLAG_ONEWAY 到底省掉了什么",
      },
      {
        type: "p",
        text: "编译产物里，oneway 方法的代理仍然要写 Parcel、仍然要调 transact，只是多带一个 FLAG_ONEWAY。内核把事务放进目标节点的异步队列，调用方立即返回；服务端在自己的线程池里取出执行，执行时机由它决定。省掉的是等待 reply 的时间与 reply 的缓冲区，不是参数编码，也不是权限检查——每次事务仍然要过 SELinux 与权限校验。因此 oneway 适合「通知」，不适合「省成本的批量传输」。代理层还会做一次线程本地状态切换，确保 oneway 不等待 reply。读生成代码时要注意每个方法前面的修饰符，而不是凭方法名猜；同名方法在接口升级时从同步改成 oneway，调用方的行为会悄悄变化，编译期却不会报错。",
      },
      {
        type: "p",
        text: "约束来自语义本身。oneway 方法必须返回 void，参数只能是输入，因为没有 reply 就没有地方回填；远端抛出的异常无法回传，调用方看到的只是「方法返回了」。如果服务端进程已经死亡，调用方可能在下一次调用时才收到 DeadObjectException，而不是在发出 oneway 的那一刻。这些约束不是实现缺陷，而是「不等待」的必然结果。序列化成本也不能忽略：大对象仍然要写进 Parcel、仍然要占目标缓冲区。把异步当成免费，会在高频率调用时迅速把目标进程的缓冲区打满；真正省成本的做法是减小消息、合并消息，而不是换个修饰符。",
      },
      {
        type: "code",
        title: "事件走 oneway，命令走同步",
        language: "java",
        code: "// 事件通道：允许丢、允许晚到，绝不阻塞发送方\noneway void onProgress(int percent);\n\n// 关键命令：同步调用，失败会抛 RemoteException\nint commit(String token);",
      },
      {
        type: "h",
        text: "顺序与失败：两个被误解的承诺",
      },
      {
        type: "p",
        text: "顺序保证比想象中窄。同一个 binder 节点、同一个发送线程发出的 oneway 事务，会按入队顺序被取出；换一个线程并发发送，就没有全局顺序。更关键的是同步事务可以越过已排队的 oneway 先执行——驱动对同步与异步队列的处理不同——所以「先 oneway 通知，再同步查询」不保证服务端先看到通知。要顺序，就在同一个方法里表达，或者用带序号的消息并自己排序。顺序问题在状态同步场景里最致命：先 oneway 通知开始，再同步查询是否开始，服务端可能先处理查询并返回未开始，调用方据此做出错误判断。这类 bug 在低负载时几乎不出现，高负载时才暴露，所以压测比单测更容易发现它。需要顺序时，应该把通知与查询合并成一个同步方法。如果接口同时暴露同步与 oneway 两个版本，升级时要确认调用方拿到的代理是哪一版；跨进程传 binder 时，接口版本由服务端实现决定，客户端无法强制降级。",
      },
      {
        type: "table",
        headers: ["场景", "同步调用", "oneway 调用"],
        rows: [
          ["调用方返回", "等 reply 才返回", "入队即返回"],
          ["远端异常", "以 RemoteException 回传", "无法回传"],
          ["顺序", "与调用顺序一致", "同节点同线程才保序"],
          ["缓冲区", "占用同步事务空间", "占用目标进程异步空间"],
          ["失败感知", "立即", "可能延迟到下一次调用"],
          ["适用场景", "查询、提交、需要结果", "事件、进度、可丢通知"],
          ["权限被拒", "调用方收到异常", "调用方通常无感"],
          ["大对象", "受请求与 reply 双向限制", "只受目标缓冲区限制"],
        ],
      },
      {
        type: "p",
        text: "失败语义是 oneway 最贵的地方。远端抛异常、权限被拒、服务端崩溃、事务被丢，调用方都不会当场知道；它只能通过后续的同步调用、回调或者定时对账发现「没生效」。所以 oneway 接口要么设计成幂等且可重放，要么配一个同步的确认方法；关键命令不要用 oneway，哪怕它「大多数时候都能到」。把「必达」寄托在 oneway 上，等于把可靠性交给了运气。还有一种失败是部分成功：服务端处理到一半崩溃，调用方既没收到异常，也没有重试，状态停在中间。oneway 接口必须假设可能只执行了一半，并让每一步都可重入；否则补偿逻辑会比正常逻辑还复杂，而且很难测。",
      },
      {
        type: "h",
        text: "buffer 与洪水",
      },
      {
        type: "p",
        text: "oneway 事务占用目标进程的 binder 缓冲区，堆积会挤掉同步事务的分配，让对方的其他调用也失败或变慢。较新的内核在检测到 oneway 过密时会返回 BR_ONEWAY_SPAM_SUSPECT，并在 logcat 里打印 oneway spam，这是保护机制而不是错误码。洪水还会让目标进程的池线程长期占用，形成「只是通知」却拖垮整个服务端的局面。限流、合并、丢弃旧事件，是使用 oneway 时必须一起设计的三件事。限流可以从发送侧做：合并同一 key 的事件、只保留最新值、按时间窗丢弃旧事件；接收侧则要有队列上限与背压信号，避免缓冲区成为内存黑洞。洪水治理的核心是让发送侧知道接收侧有多慢，而不是接收侧被动丢弃。用 perfetto 的 binder 数据源对比同步与 oneway 事务的时长，能直观看到 oneway 的短与堆积时的长。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "oneway 不是消息队列",
        text: "它不保证送达，不保证与同步调用的顺序，也不提供重试。要可靠，就自己做序号、确认与对账；要顺序，就把顺序写进同一个同步方法里。设计时先问一句：这条消息丢了，业务会不会错？会错就别用 oneway，或者必须配确认与对账。",
      },
    ],
    interview: [
      {
        q: "oneway 到底省掉了什么？",
        level: "高频",
        a: "省掉等待 reply 的时间与 reply 所需的缓冲区，调用方在事务入队后立即返回。参数序列化、权限检查、SELinux 校验、目标进程的缓冲区占用都还在。所以它不是「零成本异步」，只是「不来回等」；对发送方延迟有帮助，对目标进程压力没有帮助。",
      },
      {
        q: "oneway 方法有什么语法约束，为什么？",
        level: "高频",
        a: "必须返回 void，参数只能是输入，因为没有任何 reply 通道可以回填 out 参数或返回值。远端异常也无法回传，调用方只能看到方法返回。编译器强制这些约束，是为了让「不等待」的语义在接口层面就成立，而不是靠实现方自觉。",
      },
      {
        q: "oneway 的顺序保证到什么程度？",
        level: "进阶",
        a: "同一节点、同一发送线程内的 oneway 事务按入队顺序执行；跨线程并发发送没有全局顺序；同步事务还可能越过已排队的 oneway 先执行。因此不能用「先 oneway 再同步」来表达时序依赖。需要顺序时，把多个动作合并进一个同步方法，或者给消息编号并在服务端排序。",
      },
      {
        q: "oneway 调用失败时调用方怎么知道？",
        level: "进阶",
        a: "当场通常不知道。远端异常无法回传，服务端崩溃也只表现为后续调用失败。调用方只能通过三种方式发现：下一次同步调用抛 DeadObjectException、业务侧的回调或心跳缺失、定时对账发现状态不一致。因此 oneway 接口必须可重放，且要有补偿路径。",
      },
      {
        q: "什么场景适合 oneway，什么场景绝对不适合？",
        level: "系统",
        a: "适合进度、日志、传感器事件、UI 刷新通知这类「丢了也能自愈」的场景；不适合提交订单、写配置、状态机迁移这类必须确认的命令。判断标准不是「快不快」，而是「丢了会不会错」：会错就不能 oneway，或者必须配一个同步确认与幂等重试。",
      },
      {
        q: "如果必须用 oneway 传关键事件，你会怎么设计可靠性？",
        level: "系统",
        a: "给事件编号并持久化在发送侧，服务端按编号去重与排序；发送侧维护未确认队列，定时用同步方法查询水位；超过阈值就降级为同步调用或落盘补发。接收侧要有幂等处理与死信记录。这样 oneway 只承担「快路径」，可靠性由编号、确认与对账兜底。",
      },
    ],
    quiz: [
      {
        q: "oneway 方法必须满足？",
        options: [
          "有返回值",
          "返回 void，且参数只能是输入",
          "只能传基本类型",
          "必须在主线程调用",
        ],
        answer: 1,
        explanation:
          "没有 reply 就没有回填通道，所以 oneway 必须是 void 且不能有 out 或 inout 参数；远端异常也无法回传。",
      },
      {
        q: "同一节点、不同线程并发发出的 oneway 事务？",
        options: [
          "严格按全局时间排序",
          "没有全局顺序保证",
          "一定被丢弃",
          "会被自动合并",
        ],
        answer: 1,
        explanation:
          "保序只在同一发送线程内成立；跨线程并发入队的顺序不确定，不能用来表达业务时序。",
      },
      {
        q: "oneway 洪水最先影响的是？",
        options: [
          "调用方 CPU",
          "目标进程的 binder 缓冲区与池线程",
          "磁盘写入",
          "网络连接",
        ],
        answer: 1,
        explanation:
          "异步事务堆在目标进程的缓冲区里，并占用它的池线程执行；缓冲区满后连同步事务都分配不到空间。",
      },
    ],
  },

  {
    id: "atms-result",
    domainId: "framework",
    module: "IPC 与组件",
    title: "Activity result：一条跨进程回传链的断点",
    subtitle: "resultTo 的绑定、投递时机、丢失的几种情形，以及 ActivityResultRegistry 补上了什么。",
    minutes: 44,
    difficulty: 3,
    tags: ["ATMS", "startActivityForResult", "resultTo", "ActivityResultRegistry", "跨进程"],
    keyPoints: [
      "result 的归属在 startActivity 时确定，ATMS 把调用者的 ActivityRecord 记为 resultTo。",
      "setResult 必须在 finish 之前；没设置就是 RESULT_CANCELED，系统不会保留上一次的结果。",
      "调用者进程死亡、实例被清理或 resultTo 链断裂时 result 无处投递，ATMS 只清理不重试。",
      "ActivityResultRegistry 在应用内维护 key 与 pending result，进程重建后仍能恢复。",
      "带 NEW_TASK 的 forResult 调用没有确定的返回栈，行为是立即 CANCELED。",
    ],
    sections: [
      {
        type: "p",
        text: "startActivityForResult 的「返回」不是一次消息回传，而是一条在 ATMS 里登记过的所有权链。调用发生时，ATMS 把调用者的 ActivityRecord 写进目标记录的 resultTo 字段，requestCode 只是透传的标签；目标 finish 时，ATMS 沿着这条链找到调用者，再通过它的应用线程把结果投回去。链上的任何一环消失——调用者进程死了、记录被清理、目标没来得及 setResult——结果就无处可投。理解这条链的所有权，才能解释为什么「明明 setResult 了却收不到」，以及为什么 NEW_TASK 会让结果立刻变成 CANCELED。还有一层容易忽略：result 的投递是一次性的，但 requestCode 可以复用。同一个 Activity 先后发起两次相同 requestCode 的请求，ATMS 不会替你去重，回调时只能靠业务自己区分；如果两次请求的返回语义不同，就会互相覆盖。另一个细节是 result 的 Intent 也会被序列化，太大的 Bitmap 或 Bundle 会在回传时失败，调用方看到的是空结果或异常；跨进程传大对象应该用 URI 或临时文件。另一个实践是给每次请求一个业务 id，回调时先核对 id 再处理，避免旧请求的结果覆盖新状态。",
      },
      {
        type: "h",
        text: "resultTo：一次性的回传地址",
      },
      {
        type: "p",
        text: "resultTo 在 startActivity 的那一刻确定。ATMS 为新 ActivityRecord 记下调用者的引用，并把 requestCode 一并存进目标记录；这个关系是单向的、一次性的，目标只能回传给登记过的那一个调用者。目标调用 setResult 时只是把 resultCode 与 Intent 存进自己的记录，真正触发回传的是 finish；ATMS 在 finish 流程里读 resultTo，找到调用者，调用它的 scheduleSendResult。因此「setResult 之后不 finish」等于什么都没发生，而「finish 之前没 setResult」等价于 RESULT_CANCELED。resultTo 还有一个隐含约束：调用者必须在目标启动时就存在，且不能被清理；如果调用者自己先 finish，链就断了。所以先启动目标再 finish 自己这种写法，结果一定收不到；需要选完再关的流程，应该让调用者保持存活，或者改用独立的回调通道。",
      },
      {
        type: "p",
        text: "requestCode 由调用方分配，ATMS 只做透传与去重标记。同一个 Activity 可以有多个并发的 forResult 请求，靠 requestCode 区分；Activity 因为配置变化被重建时，requestCode 仍然有效，因为记录在 ATMS 的 ActivityRecord 里，不在进程内存里。这也解释了为什么在 onSaveInstanceState 里手动保存 requestCode 通常没有意义——真正会丢的是调用者记录本身，而不是这个整数。requestCode 的取值也有实际约束：太大或为负可能被框架拒绝或截断，具体上限随版本不同；用 ActivityResultRegistry 时由它生成，不必自己算。更重要的是，不要在多个调用点复用同一个 requestCode，否则回调里无法区分来源。",
      },
      {
        type: "code",
        title: "结果的接收端：先判 requestCode，再判 resultCode",
        language: "java",
        code: "Intent intent = new Intent(this, PickerActivity.class);\nstartActivityForResult(intent, REQUEST_PICK);\n\n@Override\nprotected void onActivityResult(int requestCode, int resultCode, Intent data) {\n    if (requestCode == REQUEST_PICK && resultCode == RESULT_OK && data != null) {\n        // 读取结果，不要假设 data 一定非空\n    }\n}",
      },
      {
        type: "h",
        text: "投递与丢失",
      },
      {
        type: "p",
        text: "投递不是即时的。ATMS 把结果交给调用者的应用线程后，ActivityThread 会等调用者回到前台并 resume 之后再回调，避免在 onResume 之前触发；调用者在后台时结果会暂存，直到它再次 resume。如果调用者在暂存期间被销毁，暂存的结果随之丢弃。这个设计让「结果到达」与「界面可见」对齐，但也意味着结果可能在你以为已经结束之后才来。这也是为什么在 onResume 里补一次状态对账，比把全部业务塞进 onActivityResult 更稳；registry 的持久化只能保证回调不丢，不能保证界面状态自动正确。",
      },
      {
        type: "table",
        headers: ["情形", "ATMS 行为", "应用侧表现"],
        rows: [
          ["目标 setResult 后 finish", "沿 resultTo 投递", "回到前台后收到回调"],
          ["目标被杀，没有 setResult", "无结果可投", "永远等不到，只能兜底"],
          ["调用者进程死亡", "记录被清理", "无回调"],
          ["NEW_TASK 加 forResult", "没有确定的返回栈", "立即收到 CANCELED"],
          ["目标 launchMode 复用实例", "走 onNewIntent，不产生 result", "结果丢失"],
          ["调用者被 CLEAR_TOP 清理", "resultTo 链断裂", "无回调"],
          ["调用者先 finish 自己", "resultTo 链断开", "结果无处投递"],
          ["目标进程被系统回收", "没有 setResult 的机会", "调用者一直等待"],
        ],
      },
      {
        type: "p",
        text: "丢失的几种典型情形值得单独记：调用者进程死亡，记录被 ATMS 清理；调用者被 CLEAR_TOP 或 launchMode 清掉，resultTo 指向一个不再存在的记录；目标被系统杀死，来不及 setResult；目标声明了 singleTask 或 singleInstance，复用了已有实例，走 onNewIntent 而不是产生结果；带 FLAG_ACTIVITY_NEW_TASK 调 forResult，系统无法确定返回栈，直接按 CANCELED 处理。最后一种最容易被误判成「回调没写对」。超时兜底是必须的：ATMS 不会替被杀的目标补一个取消结果，调用者只能自己决定等多久、超时后是重试还是提示。如果业务必须拿到结果，最好把等待状态显式建模，而不是让界面悬在加载态。",
      },
      {
        type: "h",
        text: "registry 与版本差异",
      },
      {
        type: "p",
        text: "ActivityResultRegistry 在应用内补上了「暂存与恢复」这一层：每个契约注册时生成一个 key，回调按 key 分发；结果在 onSaveInstanceState 里保存，进程被回收重建后仍能恢复；底层仍然映射到 requestCode 与 ATMS 的记录。它要求 registerForActivityResult 在 STARTED 之前调用，否则抛 IllegalStateException。版本上，包可见性会影响隐式 Intent 的解析，android:exported 从 Android 12 起必须显式声明，隐式 Intent 的限制在后续版本继续收紧——这些都会让「以前能收到结果」的调用突然变成 CANCELED。版本差异还有一个方向：照片选择器、文件选择器这类系统组件在不同版本上的返回契约不同，有的返回 content URI 权限，有的返回临时路径；这类授权往往只在当次会话有效，进程重建后要重新申请，否则读取会失败。升级目标版本后，先用真机跑一遍完整的选图与取消流程，比只看编译结果可靠。取证时用 dumpsys activity 看目标记录的 resultTo 是否还在、调用者是否仍在栈里，再用 logcat 确认结果是否真的投递过。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "result 不重试、不持久化",
        text: "它只在调用者记录还存在时沿链投递一次。跨进程的「必达」要么用回调服务加确认，要么自己落盘对账；把业务状态寄托在 onActivityResult 上，进程一死就没了。把 result 当成一次通知，业务状态另存一份，是避免这类问题最省事的做法。",
      },
    ],
    interview: [
      {
        q: "resultTo 是什么，什么时候确定？",
        level: "高频",
        a: "它是目标 ActivityRecord 里指向调用者的引用，在 startActivity 的那一刻由 ATMS 写入。之后目标 finish 时，ATMS 沿这个引用找到调用者并投递结果。它是一次性的：投递一次之后关系结束，调用者记录消失则结果无处可投。",
      },
      {
        q: "setResult 之后为什么必须 finish？",
        level: "高频",
        a: "setResult 只把结果写进当前记录，真正的回传动作由 finish 触发。不 finish 就没有回传时机，调用者会一直等；反过来，finish 之前没有 setResult，ATMS 按默认值处理，调用者收到 RESULT_CANCELED。",
      },
      {
        q: "哪些情况会导致 result 收不到？",
        level: "进阶",
        a: "调用者进程死亡或记录被清理；调用者被 CLEAR_TOP 或 launchMode 清掉；目标被系统杀死且没来得及 setResult；目标复用实例走 onNewIntent；带 NEW_TASK 调 forResult 被立即判为 CANCELED。排查时先看 dumpsys activity 里目标记录的 resultTo 是否还在，再看调用者是否还活着。",
      },
      {
        q: "ActivityResultRegistry 解决了什么问题？",
        level: "进阶",
        a: "它在应用内用 key 管理请求与回调，把 pending result 存进 saved state，进程被回收重建后仍能恢复；同时把回调分发与生命周期绑定，避免在错误的状态触发。它没有改变系统侧的模型，底层仍是 requestCode 与 resultTo，所以链断裂时它也无能为力。",
      },
      {
        q: "startActivityForResult 加 NEW_TASK 为什么会立刻 CANCELED？",
        level: "系统",
        a: "因为 NEW_TASK 意味着目标可能落在另一个 task，调用者与目标不再共享确定的返回栈；系统无法保证「返回时回到调用者」，于是拒绝这次 forResult 语义，直接按取消处理并立即回调。需要跨 task 拿结果，应该用回调服务、共享 ViewModel 或专门的返回通道。",
      },
      {
        q: "设计一个跨应用的选图流程，怎么保证结果不丢？",
        level: "系统",
        a: "不要让业务状态依赖一次性的 result。选中后先把结果写进自己的持久化存储或上传，再用 result 只做「通知刷新」；对返回做超时兜底，超时就查存储。跨进程时优先用系统 Photo Picker 这类契约明确的入口，并在 onResume 里做状态对账，避免进程被杀后界面停在等待态。",
      },
    ],
    quiz: [
      {
        q: "result 能回传的前提是？",
        options: [
          "requestCode 唯一",
          "调用者的 ActivityRecord 仍存在且 resultTo 链完整",
          "目标进程存活",
          "Intent 可序列化",
        ],
        answer: 1,
        explanation:
          "ATMS 沿 resultTo 投递，链上的记录缺一不可；requestCode 只是标签，目标进程存活也不够，调用者记录没了照样收不到。",
      },
      {
        q: "带 FLAG_ACTIVITY_NEW_TASK 调 startActivityForResult，通常会？",
        options: ["正常回传", "立即收到 CANCELED", "抛异常", "卡住直到返回"],
        answer: 1,
        explanation:
          "NEW_TASK 让目标可能落在另一个 task，返回栈不确定，系统直接按取消处理并立即回调，不会等待目标结束。",
      },
      {
        q: "ActivityResultRegistry 的 key 与系统 requestCode 的关系是？",
        options: [
          "key 完全替代 requestCode",
          "应用内 key 映射到底层 requestCode",
          "两者无关",
          "key 只用于调试",
        ],
        answer: 1,
        explanation:
          "registry 在应用内用 key 管理回调与暂存，底层仍要映射到 requestCode 交给 ATMS；系统侧并不知道 key 的存在。",
      },
    ],
  },

  {
    id: "activity-embedding",
    domainId: "framework",
    module: "IPC 与组件",
    title: "Activity Embedding：把两个 Activity 放进一个 task",
    subtitle: "SplitPairRule 的匹配、TaskFragment 的结构、额外的生命周期与兼容性约束。",
    minutes: 52,
    difficulty: 3,
    tags: ["ActivityEmbedding", "TaskFragment", "SplitPairRule", "12L", "多窗口"],
    keyPoints: [
      "Embedding 改变的是容器：两个 Activity 各占一个 TaskFragment，共享一个 task。",
      "规则在启动时匹配，匹配失败就退回全屏，不会出现「半嵌入」。",
      "被嵌入的 Activity 可能同时 RESUMED，onStop 不再等于不可见。",
      "Android 13 起目标版本对应的应用需要在 manifest 声明 embedding property，否则规则不生效。",
      "与 launchMode、resizeableActivity、configChanges 的交互是主要坑。",
    ],
    sections: [
      {
        type: "p",
        text: "Activity Embedding 不新增组件类型，它改的是容器。过去一个 task 里一个 Activity 独占一层；embedding 之后，一个 task 可以有两个并排或堆叠的容器，各自装一个 Activity，由系统按规则配对。对应用来说，启动方式、生命周期回调、Intent 都没有变，变的是「谁和谁一起显示」以及「可见性与 onStop 的关系」。这套机制的目标是大屏与折叠屏：与其让应用自己写两栏布局，不如让系统把两个 Activity 放进同一个 task，转场、返回、分割条都由系统接管。它也不是把 Activity 变成 View：Activity 仍然是独立组件，有自己的生命周期与返回栈位置，只是被放进了不同的容器。理解这一点很重要，因为很多问题来自把 embedding 当成布局技巧，结果在生命周期与返回顺序上踩坑，而不是在像素上。它也不负责自动变成两栏：什么时候分、分多大、占位显示什么，都要应用用规则表达。系统只提供容器与动画，业务语义仍在应用侧，这也是规则写错时表现是没分栏而不是分错的原因。",
      },
      {
        type: "h",
        text: "容器与规则",
      },
      {
        type: "p",
        text: "规则决定配对。SplitPairRule 声明「主 Activity 与次 Activity 同时出现时怎么分」，SplitPlaceholderRule 声明「只有主 Activity 时用什么占位」，SplitAttributes 决定比例、分割条与堆叠方向。规则注册在 Application 的早期，由 RuleController 持有；系统侧由 ActivityEmbeddingController 在启动时匹配，匹配成功就把新 Activity 放进配对的 TaskFragment，失败就退回全屏。规则不匹配不会「半嵌」，要么完整嵌入，要么完整全屏。注册晚于首次启动，第一次就不会嵌入；因此规则应该在 Application 创建阶段完成，而不是等首页初始化。规则匹配的输入是包名、类名与 Intent 过滤器，命中之后系统才决定把新 Activity 放进哪个 TaskFragment；匹配不上就整段跳过，不会退化成一半。",
      },
      {
        type: "p",
        text: "TaskFragment 是这套机制的骨架。Android 12L 之后，task 不再是一串 Activity 的线性栈，而是可以包含多个 TaskFragment，每个 Fragment 有自己的边界与可见性。embedding 把两个 Activity 分别放进两个 Fragment，转场时系统对 Fragment 做动画，而不是对单个窗口。这也是为什么 getParent 返回的不再是 null、isTaskRoot 的语义也变了——容器层级真实存在，只是过去没有暴露给应用。TaskFragment 是这套机制的骨架。12L 之后，task 不再是一串 Activity 的线性栈，而是可以包含多个 TaskFragment，每个 Fragment 有自己的边界与可见性。embedding 把两个 Activity 分别放进两个 Fragment，转场时系统对 Fragment 做动画，而不是对单个窗口；这也是为什么 getParent 返回的不再是空、isTaskRoot 的语义也变了。",
      },
      {
        type: "code",
        title: "Android 13 起需要在 manifest 里显式开启",
        language: "xml",
        code: "<property\n    android:name=\"android.window.PROPERTY_ACTIVITY_EMBEDDING_SPLITS_ENABLED\"\n    android:value=\"true\" />",
      },
      {
        type: "h",
        text: "生命周期与可见性",
      },
      {
        type: "p",
        text: "被嵌入的两个 Activity 可能同时处于 RESUMED。多窗口语义下，resumed 不等于独占前台，onStop 也不再等价于不可见；一个 Activity 可能处于 STARTED 但仍然可见，只是没有焦点。把「onStop 时释放资源」当成铁律的代码，在 embedding 下会提前释放用户正在看的界面。判断可见性要用生命周期与窗口可见性结合，而不是只看 onStop 或 onPause。被嵌入的两个 Activity 可能同时处于 RESUMED。多窗口语义下，resumed 不等于独占前台，onStop 也不再等价于不可见；一个 Activity 可能处于 STARTED 但仍然可见，只是没有焦点。把 onStop 时释放资源当成铁律的代码，在 embedding 下会提前释放用户正在看的界面。判断可见性要结合生命周期与窗口可见性，而不是只看某个回调。另外，嵌入的 Activity 共享一个 task，返回栈也共享；按返回键时先关哪一侧由 task 的栈顺序决定，而不是由视觉位置决定。用户看到的是左右两栏，系统看到的是一个栈，这个差异是返回行为不符合直觉的根源。",
      },
      {
        type: "table",
        headers: ["规则或条件", "生效前提", "不生效时的表现"],
        rows: [
          ["SplitPairRule", "两个 Activity 都匹配过滤器", "退回全屏，后者覆盖前者"],
          ["SplitPlaceholderRule", "主 Activity 单独出现", "显示占位，而不是空白"],
          ["SplitAttributes", "比例与方向合法", "按默认比例显示"],
          ["resizeableActivity=false", "允许调整大小", "规则被忽略，保持全屏"],
          ["launchMode 复用实例", "能创建新实例", "走 onNewIntent，配对失败"],
          ["目标版本声明 property", "manifest 显式开启", "规则完全不生效"],
          ["规则注册过晚", "在首次启动前完成注册", "第一次不嵌入"],
          ["设备不支持分栏", "系统具备多窗口能力", "规则被忽略，保持全屏"],
        ],
      },
      {
        type: "p",
        text: "坑集中在三处。第一是 launchMode：singleTask 与 singleInstance 会复用实例，配对时拿不到新 Activity，结果走 onNewIntent，界面看起来「没分栏」。第二是 resizeableActivity=false，它直接禁止调整大小，规则被忽略。第三是 configChanges：分割条拖动与转屏会连续触发配置变化，如果每次都重建，界面会闪；如果声明了 configChanges 却不重新布局，尺寸又会对不上。坑集中在三处。第一是 launchMode：singleTask 与 singleInstance 会复用实例，配对时拿不到新 Activity，结果走 onNewIntent，界面看起来没分栏。第二是 resizeableActivity=false，它直接禁止调整大小，规则被忽略。第三是 configChanges：分割条拖动与转屏会连续触发配置变化，每次都重建会闪，声明了却不重新布局又会对不上。",
      },
      {
        type: "h",
        text: "兼容性与失败模式",
      },
      {
        type: "p",
        text: "版本差异要看三件事：Android 12 引入 embedding 与 androidx.window 的规则 API；12L 引入 TaskFragment，让大屏上的分栏真正可用；Android 13 起，目标版本为 13 的应用需要在 manifest 里声明 PROPERTY_ACTIVITY_EMBEDDING_SPLITS_ENABLED，否则系统不会应用规则。再往后，predictive back 与强制 edge-to-edge 会改变返回手势与 insets 的计算，分栏的边界与占位也要跟着调。升级目标版本时，先确认规则是否仍然生效，再谈布局细节。版本差异要看三件事：Android 12 引入 embedding 与 androidx.window 的规则 API；12L 引入 TaskFragment，让大屏分栏真正可用；Android 13 起，目标版本为 13 的应用需要在 manifest 里声明 PROPERTY_ACTIVITY_EMBEDDING_SPLITS_ENABLED，否则系统不会应用规则。再往后，predictive back 与强制 edge-to-edge 会改变返回手势与 insets 的计算。取证时看 dumpsys activity 里的 TaskFragment 结构与规则匹配日志，再用 perfetto 的 wm 切片确认分栏是否真的建立。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用 onStop 判断可见性",
        text: "embedding 与多窗口下，可见、有焦点、处于 resumed 是三件不同的事。资源释放应该跟着「确实不可见」走，而不是跟着某个回调的名字走。拿不准时，用 isVisible 与窗口是否获得焦点交叉判断，而不是靠回调名字猜。",
      },
    ],
    interview: [
      {
        q: "Activity Embedding 改变了什么，没改变什么？",
        level: "高频",
        a: "改变的是容器：两个 Activity 可以各占一个 TaskFragment，共享同一个 task，由系统配对与动画。没改变的是组件模型：仍然是 Activity、Intent、生命周期回调，应用不需要改启动方式。它适合大屏的「列表加详情」这类天然双栏场景，但不适合把同一套界面硬拆成两个 Activity。",
      },
      {
        q: "SplitPairRule 与 SplitPlaceholderRule 分别解决什么问题？",
        level: "高频",
        a: "PairRule 解决「两个 Activity 同时出现时怎么分」，定义主次、比例与分割条；PlaceholderRule 解决「只有主 Activity 时另一半放什么」，用占位界面避免空白，并在次 Activity 启动后替换占位。两者配合，才能让双栏在「还没选详情」与「已选详情」两种状态下都稳定。",
      },
      {
        q: "为什么 embedding 下 onStop 不再等于不可见？",
        level: "进阶",
        a: "因为两个被嵌入的 Activity 可能同时 RESUMED，可见性与前台状态被拆开了。一个 Activity 可以处于 STARTED 但依然可见，只是没有焦点。用 onStop 释放资源的代码会提前把用户正在看的界面拆掉，表现为切回来时白屏或重建。",
      },
      {
        q: "launchMode 为什么会破坏配对？",
        level: "进阶",
        a: "singleTask 与 singleInstance 复用了已有实例，启动时不会创建新的 Activity，系统拿不到可以放进第二个 TaskFragment 的对象，只能走 onNewIntent。于是规则匹配成功也没有新容器可用，界面保持全屏。需要 embedding 的 Activity 应该使用 standard 或 singleTop。",
      },
      {
        q: "Android 13 上规则不生效，你会先查什么？",
        level: "系统",
        a: "先查 manifest 是否声明了 embedding 的 property，目标版本是否达到要求；再查规则是否在 Application 早期注册、过滤器是否匹配实际的 ComponentName；然后看设备是否支持分栏、Activity 是否 resizeable；最后看 launchMode 与是否被系统策略禁用。按这个顺序查，能避免在布局代码里白费功夫。",
      },
      {
        q: "设计一个大屏应用，你会用 embedding 还是自己写两栏布局？",
        level: "系统",
        a: "看状态归属。如果两个区域各自有独立的返回栈、独立的生命周期与深链，embedding 更合适，系统会处理转场、返回与分割条；如果只是同一屏的两个区域、共享一份状态，自己用布局做两栏更简单，也少一层容器语义。混合方案通常最差：既承担了 Activity 的重建成本，又没有拿到系统的转场收益。",
      },
    ],
    quiz: [
      {
        q: "embedding 之后，两个 Activity 的容器关系是？",
        options: [
          "共用一个 TaskFragment",
          "各自一个 TaskFragment，共享一个 task",
          "各自一个独立 task",
          "一个 Activity 拥有两个窗口",
        ],
        answer: 1,
        explanation:
          "TaskFragment 是嵌入的容器单位，两个 Activity 分属两个 Fragment，但仍在同一个 task 内，返回与转场由系统统一处理。",
      },
      {
        q: "Android 13 起规则不生效，最可能漏了什么？",
        options: [
          "运行时权限",
          "manifest 里的 embedding property",
          "应用签名",
          "主题配置",
        ],
        answer: 1,
        explanation:
          "目标版本达到要求后，应用需要显式声明 PROPERTY_ACTIVITY_EMBEDDING_SPLITS_ENABLED，否则系统不会应用 embedding 规则。",
      },
      {
        q: "resizeableActivity=false 对 embedding 的影响是？",
        options: [
          "正常嵌入",
          "规则被忽略",
          "直接崩溃",
          "自动转全屏并保留配对",
        ],
        answer: 1,
        explanation:
          "不可调整大小的窗口无法被分栏，规则匹配也会被跳过；应用保持全屏，配对不会发生。",
      },
    ],
  },
  {
    id: "wms-relayout",
    domainId: "framework",
    module: "WMS 与显示",
    title: "relayout：一帧窗口尺寸的共识是怎么达成的",
    subtitle: "从 performTraversals 到 computeFrames 的同步往返、Surface 尺寸变化与锁竞争。",
    minutes: 47,
    difficulty: 3,
    tags: ["WMS", "relayout", "ViewRootImpl", "Surface", "锁竞争"],
    keyPoints: [
      "relayout 是同步 IPC：应用给出期望尺寸与 insets，WMS 算出 frame、contentInsets 与新 Surface 再返回。",
      "只有首帧、LayoutParams、insets 或尺寸变化时才走完整 relayout，普通动画帧只更新 buffer 或 transform。",
      "relayout 在调用方 binder 线程执行却要拿 WMS 的全局锁，system_server 一忙，应用主线程就卡在这里。",
      "返回值里的尺寸变化与 insets 变化标志决定是否重新测量，忽略会出现一帧拉伸或裁切。",
      "draw 完成后窗口状态才从 DRAW_PENDING 走向 HAS_DRAWN，白屏要沿这条状态机查。",
    ],
    sections: [
      {
        type: "p",
        text: "应用以为自己在「设置窗口大小」，其实是在向 WMS 提出一个期望。relayout 把这份期望、当前可见性、insets 与一帧的序号一起送进 system_server，WMS 结合显示区、父子约束与系统栏算出最终 frame，再把新的 Surface 与结果一起返回。应用拿到 Surface 才开始画，所以「布局完成」与「上屏」之间还隔着一次同步往返。理解 relayout，等于理解窗口尺寸的共识是怎么达成的，也解释了为什么动画里改 LayoutParams 会掉帧，以及为什么白屏经常停在「还没拿到 Surface」这一步。它也是应用与系统之间少数几个必须同步的交互：尺寸没谈拢，应用就没法分配绘图表，硬画只会画到错误的缓冲区。理解这一点，能解释为什么窗口优化总是绕不开减少 relayout 次数与缩短持锁时间，而不是单纯把绘制做快。",
      },
      {
        type: "h",
        text: "从 performTraversals 到 computeFrames",
      },
      {
        type: "p",
        text: "一次 traversal 的顺序是：scheduleTraversals 把任务投到 Choreographer，doTraversal 依次做 measure、layout，然后 relayoutWindow 发起同步 IPC；WMS 侧按 LayoutParams、gravity、fitInsetsTypes、cutout 模式、父窗口约束与 DisplayArea 边界算出 frame、contentFrame、visibleFrame 与 insets，必要时创建或更新 SurfaceControl；返回值带回 Surface、frame 与几个变化标志；应用据此决定是否重新测量，再进入 draw，把这一帧提交给 Surface。还有一层因果：computeFrames 的结果会写回 WindowState，成为下一次 relayout 的输入。如果应用每次都用自己算的尺寸去覆盖，WMS 会认为窗口在反复变化，于是每帧都重新计算，形成越测越抖的循环；正确做法是接受系统给的 frame，再在其内部布局。这也意味着窗口尺寸不是应用能单方面决定的状态，而是双方协商的结果；任何绕过 relayout 直接改 Surface 尺寸的做法，都会在下一次 traversal 被纠正。",
      },
      {
        type: "p",
        text: "computeFrames 不是简单地把 width 与 height 抄下来。match_parent 要参照父容器，wrap_content 要等测量结果，系统栏与输入法会通过 insets 挤压可用区域，cutout 模式决定是否允许延伸进挖孔区，display 的旋转与缩放又会改变坐标系。任何一个输入变化，最终 frame 都可能与期望不同。这也是为什么「在 onConfigurationChanged 里按旧尺寸算布局」会错位：尺寸的权威在 WMS，不在应用缓存。另外，relayout 的返回并不代表 Surface 已经可以显示：缓冲区还要经过 SurfaceFlinger 的合成与提交，真正上屏可能再晚一帧。所以 relayout 很快不等于首帧很快，两者之间还隔着绘制与合成两段，测量时要分开计时。",
      },
      {
        type: "code",
        title: "窗口 frame、Surface 与绘制状态",
        language: "bash",
        code: "adb shell dumpsys window windows | grep -E \"Window #|mFrame|mHasSurface|mDrawState\"\nadb shell dumpsys gfxinfo com.android.settings framestats | head -40",
      },
      {
        type: "h",
        text: "什么时候才 relayout",
      },
      {
        type: "p",
        text: "relayout 不是每帧都发生。首帧、LayoutParams 变化、窗口可见性变化、insets 变化、配置变化、Surface 尺寸可能变化时才会走完整流程；普通动画帧只更新 buffer 或 transform。这个区别很关键：如果在动画里反复改 LayoutParams，每一帧都会触发一次同步 binder，WMS 一忙，应用主线程就卡在 relayout 上，表现为掉帧但 CPU 不高。更隐蔽的是 relayout 与 SurfaceFlinger 的 transaction 竞争，提交被推迟时窗口内容会晚一帧。触发条件里最容易被忽略的是 insets：输入法弹出、系统栏变色、手势区域变化都会触发 relayout，即使窗口尺寸看起来没变。频繁弹收输入法的界面会因此产生大量同步调用，表现为输入卡顿；方向是减少 insets 变化频率，而不是优化布局本身。判断方法很简单：用 dumpsys 看 frame 是否在变，如果 frame 没变却反复 relayout，说明有东西在无效地请求布局。",
      },
      {
        type: "table",
        headers: ["mDrawState", "含义", "常见卡住原因"],
        rows: [
          ["NO_SURFACE", "还没有可用的 Surface", "relayout 未返回或失败"],
          ["DRAW_PENDING", "等应用提交首帧", "主线程卡住或首帧未画完"],
          ["COMMIT_DRAW_PENDING", "已提交，等系统确认", "与 WMS 的同步延迟"],
          ["READY_TO_SHOW", "可以显示", "正常的过渡态"],
          ["HAS_DRAWN", "已显示", "稳定状态"],
          ["relayout 返回失败", "WindowManager 抛异常", "token 失效或 display 不存在"],
          ["HAS_DRAWN 后又回到 DRAW_PENDING", "尺寸或可见性再次变化", "连续 relayout 抖动"],
          ["Surface 被释放", "窗口转为不可见", "切后台再回来会重建"],
          ["frame 与期望不符", "父容器或 insets 改写了尺寸", "读返回值而不是自算"],
        ],
      },
      {
        type: "p",
        text: "返回值里的几个标志决定下一帧怎么走。尺寸变化意味着 Surface 缓冲区要换，应用必须重新分配绘图表；insets 变化意味着内容区变了，需要重新布局；first layout 表示这是窗口第一次拿到 frame，很多初始化逻辑可以挂在这里。忽略这些标志，轻则出现一帧拉伸，重则在新尺寸上继续用旧缓冲区，画面被裁切。把返回值当成「成功或失败」而不读细节，是窗口适配问题的常见起点。还有一个与 Surface 生命周期相关的细节：窗口被设为不可见时，WMS 可能销毁 Surface，下一次可见要重新创建并等首帧；这解释了为什么切后台再回来会闪一下白，而不是简单恢复。应用侧能做的是减少可见性切换，或在恢复时避免重建整棵视图树。",
      },
      {
        type: "h",
        text: "锁竞争、状态机与取证",
      },
      {
        type: "p",
        text: "relayout 在调用方的 binder 线程执行，却要拿 WMS 的全局锁。system_server 主线程在做转场、配置更新、dumpsys 时可能持有相关锁，应用主线程就会停在 relayoutWindow 的 native 调用里。表现是掉帧、白屏或点击无响应，而 CPU 曲线很平。取证要看 ViewRootImpl 的 trace、dumpsys 里的 mDrawState 与 frame，以及 perfetto 里 relayoutWindow 切片的时长；如果切片长但 WMS 侧没有对应工作，问题在锁等待。取证时把三个时间点对齐：requestLayout 的时间、relayout 返回的时间、首帧提交的时间。三者之间的空隙分别对应测量、系统计算与绘制；空隙在中间就去找 WMS 的锁，空隙在最后就去找应用的绘制与主线程任务。如果三个时间点里只有 relayout 返回慢而首帧很快，问题就在系统侧；反过来则是应用侧绘制重。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要在动画里改 LayoutParams",
        text: "每一帧一次同步 IPC，会把 system_server 的锁竞争直接放大成应用掉帧。要动尺寸，就在动画开始前算好，或者用 transform 做视觉位移。把 relayout 当成一次谈判而不是一次赋值：应用给期望，系统给结果，双方都要为下一次留下稳定的输入。",
      },
    ],
    interview: [
      {
        q: "relayout 做了什么，为什么是同步的？",
        level: "高频",
        a: "它把应用的期望尺寸、可见性与 insets 交给 WMS，WMS 算出最终 frame、内容区与新 Surface 后同步返回；应用必须拿到 Surface 才能画下一帧，所以不能异步。同步也意味着一次失锁会直接阻塞主线程，因此调用频率要控制。",
      },
      {
        q: "哪些情况会触发 relayout？",
        level: "高频",
        a: "首帧、LayoutParams 变化、窗口可见性变化、insets 变化、配置变化、Surface 尺寸可能变化时。普通动画帧只更新缓冲区或 transform，不会重新算 frame。把「每帧都 relayout」当成常态，是卡顿与锁竞争的常见来源。",
      },
      {
        q: "computeFrames 会改写应用的期望尺寸吗？",
        level: "进阶",
        a: "会。应用给的 width 与 height 只是期望，WMS 还要叠加父容器约束、gravity、系统栏与输入法 insets、cutout 模式、显示边界与旋转。match_parent 与 wrap_content 的结果都可能与测量值不同。应用应该读返回的 frame 与新尺寸，而不是沿用自己算出来的值。",
      },
      {
        q: "白屏与 mDrawState 有什么关系？",
        level: "进阶",
        a: "白屏通常意味着窗口还没有可显示的内容：NO_SURFACE 是 Surface 都没拿到，DRAW_PENDING 是拿到了但应用还没提交首帧，COMMIT_DRAW_PENDING 是提交了但系统还没确认。沿这个状态机往下查，比在布局代码里找原因有效得多。",
      },
      {
        q: "应用主线程卡在 relayoutWindow，怎么定位是 WMS 锁竞争？",
        level: "系统",
        a: "先用 perfetto 看 relayoutWindow 切片时长与 WMS 侧对应工作的时长：切片长而 WMS 没有实际计算，说明在等锁。再看 system_server 主线程当时在做什么，是否有转场、配置更新或 dumpsys 持有锁。最后用 dumpsys window 的 frame 与 mDrawState 交叉验证，排除是 Surface 分配或输入通道的问题。",
      },
      {
        q: "设计一个窗口尺寸变化的动画，怎么避免每帧 relayout？",
        level: "系统",
        a: "把「尺寸变化」与「视觉变化」分开：尺寸在动画开始前一次性算好并 relayout，动画期间用 transform、scale 或裁剪做视觉过渡，结束后再 relayout 到最终值。如果必须连续改尺寸，至少把频率降到每次 vsync 一次，并避免在动画回调里读取会触发 requestLayout 的属性。",
      },
    ],
    quiz: [
      {
        q: "relayout 的返回值里不包含？",
        options: ["Surface", "frame", "insets", "应用自己的测量结果"],
        answer: 3,
        explanation:
          "测量结果由应用自己算，relayout 返回的是 WMS 侧的 frame、insets 与 Surface，以及若干变化标志。",
      },
      {
        q: "普通动画帧通常会触发 relayout 吗？",
        options: [
          "会，每帧一次",
          "不会，只更新 buffer 或 transform",
          "取决于主题",
          "每两帧一次",
        ],
        answer: 1,
        explanation:
          "只有首帧、参数或尺寸变化才走完整 relayout；普通动画帧改的是缓冲区内容或图层变换。",
      },
      {
        q: "mDrawState 停在 DRAW_PENDING 最可能说明？",
        options: [
          "窗口已经显示",
          "等应用提交首帧",
          "Surface 泄漏",
          "输入通道未创建",
        ],
        answer: 1,
        explanation:
          "DRAW_PENDING 表示 Surface 已经有了，但应用还没把第一帧画完并提交；白屏多半停在这里。",
      },
    ],
  },

  {
    id: "wms-token-permission",
    domainId: "framework",
    module: "WMS 与显示",
    title: "窗口准入：token、权限与 appop 的三道门",
    subtitle: "addWindow 的检查顺序、BadTokenException 的三种来源，以及 overlay 权限的版本收紧。",
    minutes: 45,
    difficulty: 3,
    tags: ["WindowToken", "SYSTEM_ALERT_WINDOW", "appop", "BadTokenException", "addWindow"],
    keyPoints: [
      "addWindow 先看 type 区间与权限，最后校验 token；不同错误码对应不同的门。",
      "应用窗口的 token 来自 ActivityRecord，token 失效与 Activity 生命周期强绑定。",
      "TYPE_APPLICATION_OVERLAY 走 SYSTEM_ALERT_WINDOW 的 appop，Android 8 起老类型对普通应用关闭。",
      "BadTokenException 可能是 token 为空、类型不匹配或已被移除，修复靠时序而不是 try-catch。",
      "后台与多用户场景还会叠加 appop 与显示归属，dumpsys 与 appops 是主要取证手段。",
    ],
    sections: [
      {
        type: "p",
        text: "addWindow 是一次准入审查，不是简单的「把 View 挂上去」。WMS 要确认这个窗口的类型是否允许被这个 uid 创建、调用方是否有对应权限或 appop、displayId 是否真实存在、token 是否属于它声称的宿主，最后才创建 WindowState 与输入通道。任何一道门失败，返回的错误码都不一样，应用侧看到的异常也不同。把「权限」与「token」混为一谈，是 BadTokenException 误判的主要来源：前者是「你不该加这种窗口」，后者是「你没有资格挂在这个宿主上」。它也解释了为什么权限都给了还是加不上：有些窗口类型根本不允许普通应用创建，有些需要签名权限，还有些需要用户在设置里单独授权。三种拒绝走不同的门，报错却可能都表现为加不上窗口，所以先分清类型，再谈权限。",
      },
      {
        type: "h",
        text: "检查顺序与错误码",
      },
      {
        type: "p",
        text: "顺序大致是：type 是否在允许区间，调用方 uid 与 type 是否匹配（普通应用不能加系统窗口），权限或 appop 是否通过，displayId 是否存在，token 是否有效且属于该应用，子窗口还要校验父窗口，然后才是 session 绑定、WindowState 创建与输入通道建立。每一步失败都会在返回前释放已分配的资源，不会留下「加了一半」的窗口。错误码因此有区分度：权限问题给 ADD_PERMISSION_DENIED，display 问题给 ADD_INVALID_DISPLAY，token 问题给 ADD_BAD_APP_TOKEN 或 ADD_BAD_SUBWINDOW_TOKEN。客户端则不同：它可能已经把 Surface 或输入通道准备好，需要在异常路径里自己清理，否则会留下看不见的资源。",
      },
      {
        type: "p",
        text: "权限判定分两类。应用窗口通常不需要额外权限，它靠 token 证明自己属于某个 Activity；系统窗口需要签名级权限，例如内部系统窗口权限；悬浮窗走 TYPE_APPLICATION_OVERLAY，对应 SYSTEM_ALERT_WINDOW 这个 appop，Settings.canDrawOverlays 查的就是它。appop 与权限是两套机制：权限在安装时授予，appop 可以在设置里被用户随时关掉，所以「权限有」不等于「现在能画」。appop 的判定还跟调用时的状态有关：同一个应用在前台和后台，appop 的结果可能不同；Android 10 之后后台启动与后台显示的限制，让以前能显示的悬浮窗在新系统上变成静默失败。排查时不能只看权限列表，要看调用发生时应用处于什么状态。",
      },
      {
        type: "code",
        title: "appop 状态与窗口的 token 归属",
        language: "bash",
        code: "adb shell appops get com.android.settings SYSTEM_ALERT_WINDOW\nadb shell dumpsys window windows | grep -E \"Window #|mToken|mAttrs\"",
      },
      {
        type: "h",
        text: "token 的来源与失效",
      },
      {
        type: "p",
        text: "token 是显示区域的经营权。Activity 窗口的 token 来自 ActivityRecord 的应用 token，Dialog 与 PopupWindow 必须挂到所属 Activity 的 token 上；系统窗口有自己的 WindowToken 类型，例如输入法、壁纸、显示覆盖层；子窗口必须挂父窗口的 token。token 被移除时，WMS 会把名下所有窗口一起摘掉，所以「Activity 退了但窗口还在」通常不是 token 泄漏，而是窗口压根没挂在这个 token 上。反过来，系统窗口的 token 由显示或服务持有，不会随某个 Activity 消失。理解 token 属于谁，就能判断窗口该在什么时候移除，而不是靠经验。",
      },
      {
        type: "table",
        headers: ["错误码", "触发条件", "处理方向"],
        rows: [
          ["ADD_PERMISSION_DENIED", "缺签名权限或 appop 被拒", "申请权限、改窗口类型"],
          ["ADD_BAD_APP_TOKEN", "token 为空或不属于该应用", "等 Activity attach 后再加"],
          ["ADD_BAD_SUBWINDOW_TOKEN", "子窗口父窗口 token 不匹配", "使用父窗口的 token"],
          ["ADD_DUPLICATE_ADD", "同一窗口重复添加", "先 remove 再 add"],
          ["ADD_INVALID_DISPLAY", "displayId 不存在", "校验后传入或回退默认显示"],
          ["ADD_INVALID_TYPE", "类型不在允许区间", "改用应用层可用类型"],
          ["ADD_NOT_APP_TOKEN", "用非应用 token 加应用窗口", "改用 Activity 或 WindowContext 的 token"],
          ["SecurityException 来自 appop", "后台被策略拒绝", "回前台或申请用户授权"],
          ["窗口可见但点不动", "touchable region 为空或被遮挡", "检查 flags 与区域"],
          ["权限有但不可见", "被隐藏覆盖层策略拦截", "检查 isVisible 与设备策略"],
        ],
      },
      {
        type: "p",
        text: "BadTokenException 至少有三条来路：addView 发生在 Activity attach 之前，token 还是空的；拿 Activity 的 token 去加系统窗口，类型与 token 不匹配；Activity 已经 finish，token 被移除。前两条是时序与类型问题，第三条是生命周期问题。修复方式不是 try-catch，而是把 addView 放到 onResume 之后、在 onDestroy 里 remove，并确保 Dialog 使用 Activity 的 context。用 application context 能绕过异常，但把窗口生命周期绑到了进程，泄漏面更大。还有一种不明显的失败：窗口加上了、权限也有，但被更上层的策略隐藏，例如企业设备禁用了悬浮窗、或者用户开启了隐藏覆盖层。此时 dumpsys 里窗口存在，isVisible 却是 false；只看 addView 是否抛异常，会误判成成功。排查这类问题时，先看窗口是否在 WMS 的可见列表里，再看 isVisible 与 mHasSurface，最后才怀疑权限；顺序反了会在权限上绕很久。判断起点可以是 dumpsys 的可见窗口列表，再往下看 token 与 attrs 是否对得上。",
      },
      {
        type: "h",
        text: "overlay 权限的版本收紧",
      },
      {
        type: "p",
        text: "版本差异集中在悬浮窗。Android 8 起，TYPE_SYSTEM_ALERT 与 TYPE_PHONE 这类老类型对普通应用关闭，要用 TYPE_APPLICATION_OVERLAY；Android 10 起后台启动与后台显示的限制更严；Android 11 引入 WindowContext，让窗口可以拥有独立于 Activity 的配置与 token；Android 12 引入隐藏其他悬浮窗的权限，用户可以要求应用不遮挡；后续版本继续收紧 appop 在后台的检查。同一段 addView 在不同版本上的结果可能完全不同，「成功但永远不可见」往往不是布局写错，而是权限、appop 或后台策略拒绝。到了 Android 13 之后，后台应用的 overlay 更容易被系统拒绝；做跨版本兼容时，应该把显示失败当成正常分支处理，而不是异常分支。另一个变化是分屏与多用户：同一个 uid 在不同用户下的窗口归属不同，跨用户显示需要额外权限。跨用户或分屏场景下，displayId 与 userId 要一起校验，不能只校验其中一个。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "用 application context 绕不过生命周期",
        text: "它能避开 BadToken，但窗口会活到进程结束；Activity 销毁后窗口还在，用户看到的是泄漏的浮层。正确做法是把窗口绑定到还活着的宿主，并在宿主销毁时移除。记住三道门的顺序：类型、权限、token；报错对不上号时，先确认窗口类型是不是应用能用的那种。",
      },
    ],
    interview: [
      {
        q: "addWindow 的检查顺序是什么？",
        level: "高频",
        a: "先看 type 是否在允许区间、调用方 uid 与 type 是否匹配，再查权限或 appop，然后校验 displayId，接着校验 token 与子窗口的父 token，最后才创建 WindowState 与输入通道。顺序决定了错误码的含义，也解释了为什么同一个异常在不同场景下根因不同。",
      },
      {
        q: "WindowToken 的作用是什么？",
        level: "高频",
        a: "它是窗口挂靠的经营权凭证：证明这个窗口有资格占用某块显示区域。Activity 的 token 来自 ActivityRecord，系统组件有各自的 token 类型。WMS 用它在 addWindow 时做归属校验，并在 token 失效时级联清理名下的窗口。",
      },
      {
        q: "BadTokenException 有哪几种来源？",
        level: "进阶",
        a: "三类：token 为空（Activity 还没 attach 就 addView）、token 类型不匹配（用 Activity token 加系统窗口）、token 已被移除（Activity 已销毁）。前两类要在时序与类型上改，第三类要在生命周期上改；catch 住异常只会把窗口变成不可见的僵尸。",
      },
      {
        q: "SYSTEM_ALERT_WINDOW 是权限还是 appop？",
        level: "进阶",
        a: "两者都有：它是一条受保护的权限，同时也是 AppOps 里的一项，用户可以在设置里按应用开关。安装时权限可能存在，但 appop 被关掉时仍然画不出来。Settings.canDrawOverlays 查的是 appop 的当前状态，不是静态权限。",
      },
      {
        q: "Android 8 之后悬浮窗类型为什么必须换？",
        level: "系统",
        a: "因为老类型（如 TYPE_SYSTEM_ALERT、TYPE_PHONE）属于系统窗口区间，普通应用没有签名权限，Android 8 起被彻底关闭。新的 TYPE_APPLICATION_OVERLAY 位于应用覆盖层区间，由 appop 控制，既能保留悬浮能力，又能让用户与系统统一管理。",
      },
      {
        q: "设计一个全局浮层，怎么保证不泄漏？",
        level: "系统",
        a: "把浮层绑定到明确的生命周期宿主：有 Activity 就跟随 Activity，没有就用前台服务并在服务销毁时移除；避免用 application context 长期持有。加一个集中的 WindowManager 封装，记录所有已添加的窗口与 token，在退出路径上统一 remove。最后用 dumpsys 验证进程退出后窗口确实消失。",
      },
    ],
    quiz: [
      {
        q: "应用窗口的 token 通常来自？",
        options: ["DisplayManager", "ActivityRecord", "SurfaceFlinger", "PackageManager"],
        answer: 1,
        explanation:
          "Activity 窗口挂在自己的 ActivityRecord 应用 token 上；Dialog 与 PopupWindow 也复用它，所以 token 随 Activity 生命周期失效。",
      },
      {
        q: "窗口 type 不在允许区间时，通常返回？",
        options: ["ADD_BAD_APP_TOKEN", "ADD_INVALID_TYPE", "ADD_PERMISSION_DENIED", "ADD_DUPLICATE_ADD"],
        answer: 1,
        explanation:
          "类型检查在最前面，失败返回 ADD_INVALID_TYPE；权限与 token 的检查在它之后，错误码各不相同。",
      },
      {
        q: "SYSTEM_ALERT_WINDOW 的正确理解是？",
        options: [
          "安装时授予的普通权限",
          "对应悬浮窗的 appop，可被用户关闭",
          "系统签名权限",
          "不需要任何检查",
        ],
        answer: 1,
        explanation:
          "它既是受保护权限，也是 AppOps 项；用户关闭 appop 后应用就不能再画悬浮窗，所以「权限有」不等于「能画」。",
      },
    ],
  },

  {
    id: "displaymanager",
    domainId: "framework",
    module: "WMS 与显示",
    title: "DisplayManagerService：displayId 背后的逻辑显示",
    subtitle: "物理显示、逻辑显示与虚拟显示的映射，以及多屏与折叠屏上的常见假设错误。",
    minutes: 46,
    difficulty: 3,
    tags: ["DisplayManager", "displayId", "LogicalDisplay", "多屏", "VirtualDisplay"],
    keyPoints: [
      "DMS 把物理显示设备映射成逻辑显示，displayId 是逻辑编号，不是硬件编号。",
      "主屏就绪由 WAIT_FOR_DEFAULT_DISPLAY 把关，它没完成，WMS 不会建 DisplayContent。",
      "虚拟显示也是 Display，生命周期由创建者负责，泄漏会一直占资源。",
      "应用获取窗口尺寸应使用 WindowMetrics，displayId=0 的假设在多屏上不成立。",
      "取证看 dumpsys display 的逻辑与物理映射、DisplayInfo 的 type 与 state。",
    ],
    sections: [
      {
        type: "p",
        text: "displayId 是应用最常写死的常量之一，也是多屏与折叠屏上最容易失效的假设。DisplayManagerService 在 system_server 里维护三层模型：物理显示设备由适配器上报，逻辑显示把设备映射成可用的 displayId，DisplayInfo 把尺寸、密度、旋转与状态交给应用。WMS 的 DisplayContent 与逻辑显示一一对应，窗口树因此有了根。理解这三层，才能解释热插拔后 displayId 为什么会变、虚拟屏泄漏为什么难查，以及开机为什么可能卡在「等主屏」。它同时也是一套事件源：显示增加、移除、变化都会通过 DisplayListener 或配置变化通知应用，应用如果只读一次尺寸就缓存，后面就会拿到过期数据。判断当前显示状态，最可靠的是 DisplayInfo 的 state 与 configuration，而不是屏幕物理参数。",
      },
      {
        type: "h",
        text: "三层模型：物理、逻辑、虚拟",
      },
      {
        type: "p",
        text: "物理设备由 DisplayAdapter 上报，类型可能是内置、外接、Wi-Fi 或覆盖层；LogicalDisplay 把设备映射成一个逻辑显示，displayId 就分配在这一层；DisplayInfo 是应用看到的那份数据，包含逻辑宽高、应用区宽高、密度、旋转、刷新率与状态。虚拟显示也走同一套模型，只是设备由软件创建，生命周期由创建者负责。WMS 为每个逻辑显示建一个 DisplayContent，窗口树、输入通道与转场都挂在它下面。物理设备与逻辑显示不是一一对应：一个物理设备可以映射成多个逻辑显示，多个设备也可以合成一个逻辑显示。所以有几块屏这个问题的答案，取决于问的是设备还是逻辑显示。热插拔时，DMS 会先移除旧逻辑显示再创建新的，displayId 可能复用也可能换号；监听回调里拿到的 id 只在当下有效。",
      },
      {
        type: "p",
        text: "displayId 是逻辑编号，不是硬件编号。默认显示通常是 0，但热插拔、显示分组调整、虚拟屏创建都可能让编号变化；应用把一个 displayId 存下来、过一段时间再用，很可能指向一个已经不存在或已经换了设备的显示。校验方式是重新查询，拿不到就回退到默认显示，而不是继续传一个旧整数。多屏场景下，窗口属于哪个显示由创建它的 Context 与 WindowManager 决定，不是由某个全局变量决定。displayId 还会影响输入：触摸事件按显示坐标分发，窗口在哪个显示上，输入就按哪个显示的坐标系换算；把窗口加到错误的显示上，点击位置会整体偏移，而日志里看不出异常。",
      },
      {
        type: "code",
        title: "逻辑显示、设备类型与状态",
        language: "bash",
        code: "adb shell dumpsys display | grep -E \"DisplayDeviceInfo|mDisplayId|type |state \"\nadb shell wm size; adb shell wm density",
      },
      {
        type: "h",
        text: "主屏就绪与开机",
      },
      {
        type: "p",
        text: "DMS 在 system_server 启动早期创建，并在 WAIT_FOR_DEFAULT_DISPLAY 这个阶段等待主屏就绪：适配器要上报设备，逻辑显示要建立，DisplayInfo 要可用。这个阶段没完成，WMS 不会建 DisplayContent，窗口无处可挂，开机就停在动画上。主屏没上报的原因可能在面板、驱动、设备树或显示服务本身；日志里通常能看到适配器与 hotplug 的痕迹。这个阶段也是「显示相关改动最容易把机器变砖」的地方。主屏就绪还包括模式与密度的确定：DisplayMode 决定分辨率与刷新率，density 决定资源选择；两者没定下来，应用拿到的 Configuration 就是临时的，过早初始化会缓存错误值。",
      },
      {
        type: "table",
        headers: ["概念", "含义", "变化时机"],
        rows: [
          ["DisplayDevice", "物理或虚拟显示设备", "热插拔、创建虚拟屏"],
          ["LogicalDisplay", "逻辑显示，displayId 的载体", "设备映射或分组变化"],
          ["DisplayInfo", "尺寸、密度、旋转、状态", "配置变化"],
          ["DisplayContent", "WMS 的窗口树根", "逻辑显示增删"],
          ["VirtualDisplay", "软件创建的显示", "创建者释放或崩溃"],
          ["DisplayMode", "分辨率与刷新率组合", "切换模式或自适应刷新率"],
          ["DisplayGroup", "多个逻辑显示的同步组", "折叠或投屏分组调整"],
          ["DisplayInfo.state", "OFF、ON、DOZE 等状态", "息屏、投屏、折叠"],
          ["VirtualDisplay 标志", "是否公开、是否安全", "创建时指定"],
          ["DisplayListener", "显示增删改的回调", "热插拔、虚拟屏创建"],
          ["DisplayInfo.rotation", "当前旋转", "转屏、折叠"],
        ],
      },
      {
        type: "p",
        text: "虚拟显示是泄漏重灾区。录屏、投屏、MediaProjection、SurfaceControl 都会创建虚拟显示，创建者必须负责释放；忘记 release 时，dumpsys display 里会多出一个一直处于开启状态的虚拟屏，它持续占内存、持续触发配置变化，甚至让某些应用反复重建。排查时看虚拟屏的数量、创建者与状态，再看是谁持有 MediaProjection。虚拟屏不是「免费的画布」，它的生命周期管理与真实屏幕一样严格。虚拟显示的参数里，public 与 secure 标志决定了它是否对其他应用可见、是否能承载受保护内容；录屏类虚拟屏通常不公开，投屏类可能公开。标志设错不会报错，但行为与预期不同。",
      },
      {
        type: "h",
        text: "应用侧的假设与取证",
      },
      {
        type: "p",
        text: "应用侧最重要的迁移是从 Display.getSize 转向 WindowMetrics。前者给的是显示尺寸，后者给的是当前窗口可用的尺寸，在多窗口、分屏与折叠屏上二者不同；用错会让布局按整块屏幕算，实际可用区域却小很多。Configuration 里的 screenWidthDp 也不是窗口宽度。判断当前窗口边界要用 WindowManager 的 currentWindowMetrics，判断显示要用 DisplayManager，两者不要混。取证时把 dumpsys display 的逻辑显示、dumpsys window displays 的窗口根、以及 wm size 的输出对齐看。应用侧的另一个坑是 Context 的显示归属：用 Activity 的 Context 创建的 WindowManager 属于该 Activity 的显示，用 application context 则跟随默认显示；在副屏上弹出对话框却用了错误的 Context，窗口会出现在主屏。折叠屏展开与折叠可能表现为同一逻辑显示的尺寸变化，也可能表现为显示增减，取决于厂商实现；适配时两种都要考虑。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把 displayId 写死",
        text: "热插拔、折叠与虚拟屏都会让编号变化。需要跨进程或跨时间使用时，带上校验与回退；拿不到就回默认显示，而不是继续用一个可能指向别的屏幕的整数。需要跨进程传 displayId 时，把校验结果一起传，而不是只传一个整数。",
      },
    ],
    interview: [
      {
        q: "DisplayManagerService 维护哪三层模型？",
        level: "高频",
        a: "物理设备层由 DisplayAdapter 上报 DisplayDevice；逻辑层由 LogicalDisplay 把设备映射成 displayId；应用看到的是 DisplayInfo，包含尺寸、密度、旋转与状态。WMS 的 DisplayContent 与逻辑显示一一对应，所以显示变化会直接改变窗口树的根。",
      },
      {
        q: "displayId 为什么不能写死？",
        level: "高频",
        a: "它是逻辑编号，热插拔、显示分组调整、虚拟屏创建都可能改变映射；同一个整数在不同时间可能指向不同设备，或者已经不存在。跨进程传递时要带校验，使用时重新查询，拿不到就回退默认显示。",
      },
      {
        q: "主屏没就绪会怎样？",
        level: "进阶",
        a: "DMS 卡在 WAIT_FOR_DEFAULT_DISPLAY，WMS 不会创建 DisplayContent，窗口没有根可以挂，开机就停在动画上。原因可能在面板、驱动、设备树或显示服务本身。这种情况通常没有应用日志，只能从显示适配器与 hotplug 的痕迹入手。",
      },
      {
        q: "虚拟显示泄漏有什么表现？",
        level: "进阶",
        a: "dumpsys display 里会多出一个长期开启的虚拟屏，占用内存与图形资源，并持续触发配置变化；某些应用会因此反复重建。常见来源是 MediaProjection 没有 stop、录屏服务没有 release。排查要看虚拟屏的创建者与持有者，而不是只看数量。",
      },
      {
        q: "WindowMetrics 与 Display.getSize 的区别？",
        level: "系统",
        a: "前者返回当前窗口可用的边界与 insets，后者返回显示尺寸；在多窗口、分屏、折叠屏上二者不同。用 Display.getSize 做布局会把系统栏与分屏区域也算进去，导致内容被裁切或留白。API 级别允许时应使用 WindowMetrics，并结合 WindowInsets 计算内容区。",
      },
      {
        q: "折叠屏适配，你会重点检查哪些点？",
        level: "系统",
        a: "窗口尺寸与 insets 的连续变化、铰链区域的分割、配置变化时的重建成本、displayId 与 Context 的归属、以及转场期间的首帧。还要验证应用在展开与折叠之间切换时不会丢失状态，并且没有把「屏幕宽度」缓存在静态变量里。",
      },
    ],
    quiz: [
      {
        q: "displayId 分配在哪一层？",
        options: ["物理设备", "逻辑显示", "SurfaceFlinger", "应用进程"],
        answer: 1,
        explanation:
          "displayId 标识 LogicalDisplay，物理设备只是它的来源；同一个设备在不同映射下可以对应不同的逻辑显示。",
      },
      {
        q: "主屏未就绪时，WMS 会？",
        options: [
          "照常创建窗口",
          "不建 DisplayContent，开机停住",
          "使用虚拟屏顶替",
          "降级到无窗口模式",
        ],
        answer: 1,
        explanation:
          "WMS 的窗口树以 DisplayContent 为根，根依赖 DMS 的逻辑显示；主屏没就绪就没有根，开机流程停住。",
      },
      {
        q: "应用获取当前窗口尺寸应使用？",
        options: ["Display.getSize", "WindowMetrics", "Configuration.screenWidthDp", "dumpsys 输出"],
        answer: 1,
        explanation:
          "WindowMetrics 给的是当前窗口的边界与 insets；Display.getSize 给的是显示尺寸，多窗口下会偏大。",
      },
    ],
  },

  {
    id: "window-transition",
    domainId: "framework",
    module: "WMS 与显示",
    title: "Shell Transitions：转场动画从应用手里交出去之后",
    subtitle: "收集、播放与结束三段状态机，legacy 路径的退场，以及卡住的转场怎么查。",
    minutes: 55,
    difficulty: 3,
    tags: ["Shell Transitions", "WMShell", "TransitionInfo", "转场动画", "Android 12"],
    keyPoints: [
      "Android 12 起转场由 Shell 接管：WMS 收集参与者，Shell 决定动画，最后 WMS 提交状态。",
      "收集、播放、结束三段任何一段没回调，系统就停在中间态。",
      "legacy 路径解析 TRANSIT 类型并让窗口自己跑动画，Shell 之后动画作用在 leash 上。",
      "应用可以用 overrideActivityTransition 表达意图，但系统可以忽略或替换。",
      "取证看 Transitions 与 WindowManagerShell 的日志、dumpsys 与 perfetto 的 wm 切片。",
    ],
    sections: [
      {
        type: "p",
        text: "Android 12 之前，转场动画是 WMS 的事：它解析 TRANSIT 类型、挑一个系统动画资源，窗口自己跑动画。Android 12 引入 Shell Transitions 之后，动画的决策权交给了 WindowManagerShell：WMS 只负责收集「哪些容器要变、怎么变」，Shell 决定用哪个 handler、播多久，播完再让 WMS 提交最终状态。这次拆分让转场可以跨窗口、跨 task、跨显示统一编排，也让「动画卡住」变成了一个可以单独排查的系统级状态机。它同时改变了排查方式：过去看窗口动画是否播放，现在要看转场状态机是否推进；前者是渲染问题，后者是系统服务之间的协同问题，证据完全不同。转场卡住时，先问哪一段没有回调，比问动画为什么不动更接近答案。排查顺序应该是：先看状态机，再看参与者，最后看渲染。",
      },
      {
        type: "h",
        text: "三个阶段与参与者",
      },
      {
        type: "p",
        text: "一次转场分三段：收集、播放、结束。收集阶段由 ATMS 与 WMS 发起，把每个参与变化的窗口、task、TaskFragment 记录成 Change；播放阶段由 Shell 的 TransitionController 选 handler 并启动动画，动画作用在 leash 上，不经过应用进程；结束阶段 WMS 应用最终状态、清理 leash，并回调发起方。任何一段没有回调，系统就停在「状态已改、动画未完成」的中间态。收集阶段还会决定谁参与：没有参与者的容器不会被动，参与者的 leash 才会被创建；参与者选错，动画就会漏掉某个窗口，表现为一半在动一半不动，而不是整体卡住。",
      },
      {
        type: "p",
        text: "参与者不只是窗口。OPEN、CLOSE、TO_FRONT、TO_BACK、CHANGE 这些类型描述的是容器级的变化，TaskFragment 与 DisplayArea 都可以是参与者；一次点击可能同时触发 task 前移、Activity 打开与输入法调整，Shell 会把它们合并成一个转场。合并带来一个副作用：回调次数与「用户操作次数」不再一一对应，测试里按点击次数断言转场会不稳定。leash 的生命周期与 SurfaceControl 绑定：转场结束时系统会把它移除，并把窗口重新挂回原来的父节点；如果结束阶段被跳过，leash 会一直留在树上，窗口的层级与裁剪都会异常。参与者被移除时，转场不一定失败：Shell 可以把它标记为取消并继续播放其余部分，所以少了一个窗口的动画不一定是 bug，可能是参与者被合并或取消了。",
      },
      {
        type: "code",
        title: "转场状态与日志",
        language: "bash",
        code: "adb shell dumpsys window | grep -iE \"transition|mAppTransition\"\nadb shell logcat -d -s Transitions WindowManagerShell",
      },
      {
        type: "h",
        text: "legacy 到 Shell 的变化",
      },
      {
        type: "p",
        text: "legacy 路径里，WMS 的 AppTransition 解析 TRANSIT 类型，从系统资源里挑动画，窗口自己用 WindowAnimationSpec 或 AnimationAdapter 播放，应用通过 overridePendingTransition 提供自定义动画。Shell 路径里，动画由 WMShell 的 handler 在系统侧完成，应用只能表达意图，系统可以忽略或替换。这个变化的好处是转场可以统一处理圆角、阴影、截图与跨任务；代价是应用对动画的控制力下降，「我设置的动画没生效」变成常态而不是 bug。legacy 路径的动画资源由系统主题决定，厂商可以替换；Shell 路径的动画由 Shell 的 handler 决定，同样可以被定制。两者都意味着你看到的动画不等于应用写的动画，调试时要先确认当前走的是哪条路径。应用侧能做的只有两件事：把首帧画快，以及不要在转场期间改窗口结构；前者决定动画能否按时结束，后者决定会不会引入新的参与者。",
      },
      {
        type: "table",
        headers: ["阶段", "负责方", "卡住的表现"],
        rows: [
          ["收集", "ATMS 与 WMS", "状态已改但动画没开始"],
          ["播放", "WMShell 的 handler", "动画不出现，屏幕停住"],
          ["结束", "WMS 应用与清理", "输入被吞、画面停在旧帧"],
          ["合并", "Shell", "回调次数少于操作次数"],
          ["超时", "TransitionController", "日志报超时并强制结束"],
          ["准备", "ATMS 决定 task 与 Activity 变化", "启动请求被丢弃或延迟"],
          ["取消", "参与者被移除", "转场提前结束，画面跳变"],
          ["合并", "Shell 合并多个请求", "回调次数减少，测试不稳"],
          ["超时", "TransitionController 强制结束", "日志报超时，状态被直接应用"],
          ["参与者被移除", "Shell 标记取消", "动画少一段但整体完成"],
          ["leash 未清理", "结束阶段被跳过", "层级与裁剪异常"],
        ],
      },
      {
        type: "p",
        text: "版本差异要记三条：Android 12 引入 Shell Transitions，默认未全量开启；Android 13 默认启用并移除大部分 legacy 路径；Android 14 用 overrideActivityTransition 取代 overridePendingTransition，同时 predictive back 引入返回动画。再往后，强制 edge-to-edge 会改变首帧的 insets 与圆角处理，转场的起止画面也要跟着调。升级目标版本时，先确认动画是否还由应用控制，再谈效果。合并还会影响超时：多个请求合成一个转场后，超时只对这个合成后的转场计时；如果其中一个参与者很慢，整个转场都会被拖住，但日志里只看得到合并后的一次超时。",
      },
      {
        type: "h",
        text: "卡住与取证",
      },
      {
        type: "p",
        text: "转场卡住的表现很典型：屏幕停在一半、点击没反应、截图是旧画面。原因可能是 Shell 的 handler 没回调、WMS 的 apply 没完成、某个参与者的 leash 被提前释放，或者应用在转场期间做重布局把首帧拖长。取证看 Transitions 与 WindowManagerShell 的日志、dumpsys 里的转场状态、以及 perfetto 的 wm 切片；如果切片显示动画早已结束但状态没提交，问题在结束阶段而不是动画本身。取证时先确认转场类型与参与者数量，再看每个参与者的变化是否都进入了结束阶段；少一个参与者，动画可能正常播完但状态没提交，表现为动画结束、画面不动。如果 dumpsys 显示转场已经结束而画面仍是旧的，问题在合成或截图缓存，不在转场状态机。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把业务逻辑挂在动画结束上",
        text: "转场可能被合并、被系统替换、被超时强制结束。动画只是表现层，业务状态应该在状态提交或回调里推进，而不是等一个可能不发生的动画回调。所以把「转场结束」当成状态提交信号，是最容易在线上翻车的地方。",
      },
    ],
    interview: [
      {
        q: "Shell Transitions 把转场拆成哪三段？",
        level: "高频",
        a: "收集、播放、结束。收集由 ATMS 与 WMS 记录参与变化的容器；播放由 Shell 的 TransitionController 选 handler 并在 leash 上做动画；结束由 WMS 应用最终状态、清理 leash 并回调。三段是顺序依赖的，任何一段不返回，转场就卡住。",
      },
      {
        q: "leash 是什么，为什么动画不经过应用？",
        level: "高频",
        a: "leash 是系统为参与转场的图层临时创建的父 SurfaceControl，动画改的是它的 transform 与 alpha，而不是应用窗口本身。这样系统可以在应用完全不知情的情况下做截图、圆角、缩放与跨任务动画；应用侧的首帧仍然要画完，否则动画播完也没有内容可显示。",
      },
      {
        q: "legacy 与 Shell 路径的主要区别？",
        level: "进阶",
        a: "legacy 里 WMS 解析 TRANSIT 类型、选系统动画，窗口自己跑 WindowAnimationSpec，应用能用 overridePendingTransition 影响动画；Shell 里动画由 WMShell 统一播放，应用只能表达意图。前者控制力强但难以跨容器编排，后者统一但应用可干预的空间小。",
      },
      {
        q: "转场合并会带来什么影响？",
        level: "进阶",
        a: "多个并发变化被合成一个转场，回调次数少于用户操作次数，动画总时长也可能不等于单个动画。测试里按点击次数断言转场会不稳定；业务逻辑如果依赖动画回调推进，可能少触发一次，导致状态卡住。正确做法是把状态推进与动画解耦。",
      },
      {
        q: "屏幕停在转场中间，你怎么定位？",
        level: "系统",
        a: "先看日志里最后一个转场事件：是收集完成没播放、播放没结束，还是结束没提交。再看 dumpsys 的转场状态与参与者，确认是否有 leash 被提前释放。最后用 perfetto 的 wm 切片对齐动画时长与 WMS apply 的时间点，判断是 Shell 侧没回调还是 WMS 侧没提交。",
      },
      {
        q: "overrideActivityTransition 与 overridePendingTransition 的关系？",
        level: "系统",
        a: "后者是旧 API，在 Shell Transitions 下可能被系统忽略，Android 14 起标记为弃用；前者是新入口，可以分别指定打开与关闭的动画与时长，但仍然只是「意图」，系统可以替换或合并。两者都不应该承担业务时序，动画结束不是状态提交的可靠信号。",
      },
    ],
    quiz: [
      {
        q: "Shell Transitions 中，动画由谁播放？",
        options: ["应用进程", "WMShell 的 handler", "SurfaceFlinger", "init"],
        answer: 1,
        explanation:
          "动画由 Shell 侧的 handler 在 leash 上播放，应用只负责把首帧画完；这也是应用无法精确控制动画时序的原因。",
      },
      {
        q: "转场合并的直接后果是？",
        options: [
          "动画一定变长",
          "回调次数与操作次数不再一一对应",
          "应用必然崩溃",
          "输入永久失效",
        ],
        answer: 1,
        explanation:
          "多个变化被合成一个转场，回调只发生一次；依赖回调计数的测试与业务逻辑会因此失真。",
      },
      {
        q: "转场结束阶段没完成，最可能的表现是？",
        options: [
          "动画播得更快",
          "输入被吞、画面停在旧帧",
          "应用被重启",
          "屏幕亮度变化",
        ],
        answer: 1,
        explanation:
          "状态没有提交，输入与显示都停在中间态：点击被吞、截图是旧画面，直到超时机制强制结束。",
      },
    ],
  },
];
export const FRAMEWORK_PLUS_A_CHECKS = {
  "init-rc-service": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一个服务声明了 class main 但没有写 disabled，它什么时候被启动？",
      options: [
        "解析完声明立即启动",
        "class_start main 被某个 trigger 触发时启动",
        "第一次被 binder 调用时启动",
        "sys.boot_completed 置 1 之后启动",
      ],
      answer: 1,
      explanation:
        "声明只定义怎么起，class_start 才是启动动作；它通常挂在 boot 阶段的 trigger 上，所以服务不会在解析完就运行。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "getprop init.svc.sample_sync 返回 restarting，最准确的解释是？",
      options: [
        "服务正在启动，还没有进程",
        "服务被 stop，等待下次开机",
        "服务正在优雅退出",
        "服务进程已经退出，init 会再次拉起它",
      ],
      answer: 3,
      explanation:
        "restarting 表示进程已退出且 init 判定它仍应运行，于是准备再次 fork；结合 logcat 里成对的 exited 与 restarting 可以确认循环。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "服务崩溃重启之后，客户端与它之间已经建立的连接会怎样？",
      options: [
        "已建立的连接随进程退出断开，但监听 socket 仍由 init 持有，新连接可以继续",
        "连接由 init 代管，重启后自动恢复",
        "所有连接进入队列，等新进程逐个重放",
        "init 会替服务保存连接状态，重启后交还",
      ],
      answer: 0,
      explanation:
        "socket 的监听 fd 常驻 init，服务重启后继承同一个 fd 继续 accept；但已建立的连接属于旧进程，随它一起消失。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "服务在用户解锁前读取 CE 目录下的配置，最可能发生什么？",
      options: [
        "init 自动延后启动，等解锁后再 exec",
        "读取返回空配置，服务继续运行",
        "读取失败退出，init 随即重启，形成循环",
        "服务被降权为只读模式，跳过配置",
      ],
      answer: 2,
      explanation:
        "解锁前 CE 密钥不可用，读取得到 ENOENT 或 EACCES；init 只看进程是否退出，于是不断重启，形成 restart 风暴。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "开机动画停了 40 秒，怀疑某个 native 服务在循环重启，第一步应该做什么？",
      code: "adb shell getprop init.svc.sample_sync\nadb shell logcat -b events -v time | grep boot_progress",
      options: [
        "直接改 init.rc 里的 class，把服务挪到更晚的阶段",
        "用 getprop 与 boot_progress 时间轴确认是否在循环、卡在哪个阶段",
        "清 data 分区后重启，排除数据问题",
        "抓 SystemUI 的 trace，先看桌面为什么没画",
      ],
      answer: 1,
      explanation:
        "先确认事实再改配置：getprop 看状态，boot_progress 看最后一个完成阶段，两者结合能把范围缩到具体服务与具体阶段。",
    },
  ],

  "systemserver-watchdog": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "WMS 被放在 other 批而不是 bootstrap 批，主要约束是？",
      options: [
        "依赖 PMS 的包状态与显示信息，又必须早于第一个 Activity",
        "代码规模太大，只能最后编译",
        "必须等用户解锁后才能创建",
        "由 SystemUI 启动，system_server 只占位",
      ],
      answer: 0,
      explanation:
        "WMS 需要包扫描结果与显示信息，又必须先于 Activity 首帧就绪，所以排在 other 批的前段，而不是地基批次。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "Watchdog 判定 system_server 卡死的依据是？",
      options: [
        "所有 binder 线程是否空闲",
        "应用是否发生 ANR",
        "注册过的 monitor 是否在超时内完成一次主线程空转",
        "SurfaceFlinger 是否连续掉帧",
      ],
      answer: 2,
      explanation:
        "Watchdog 只要求注册过的 monitor 能在主线程完成空转；线程池、应用 ANR 与渲染都不在它的判据里。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "onBootPhase 的回调在哪个线程执行，意味着什么？",
      options: [
        "在各自的 binder 线程并发执行，互不影响",
        "在 system_server 主线程串行执行，同步阻塞会推迟后续阶段",
        "在 DisplayThread 执行，只影响显示",
        "在应用进程执行，失败会触发 ANR",
      ],
      answer: 1,
      explanation:
        "所有 phase 回调串行跑在主线程，任何一个回调里的同步等待都会顺延后面的 phase，包括桌面启动与 boot_completed。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "下面哪种阻塞最可能直接触发 Watchdog？",
      options: [
        "应用主线程做磁盘 IO",
        "binder 线程池达到上限",
        "某个服务在子线程里死循环",
        "system_server 主线程在 systemReady 里同步等待一个 binder 返回",
      ],
      answer: 3,
      explanation:
        "只有主线程被占住，monitor 才完不成空转；子线程死循环、线程池满与应用 IO 都不会直接触发它。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "boot_progress 显示最后一个事件之后 40 秒没有任何输出，sys.boot_completed 为 0，下一步？",
      code: "adb shell logcat -b events -v time | grep boot_progress\nadb shell getprop sys.boot_completed",
      options: [
        "重刷 system.img，用干净系统排除应用问题",
        "直接调大 Watchdog 超时，避免崩溃",
        "看 dropbox 里的 system_server_watchdog 与 /data/anr 的主线程栈",
        "抓第三方应用的 trace，先看谁在占 CPU",
      ],
      answer: 2,
      explanation:
        "时间轴停住说明主线程没推进；有 watchdog 记录就顺 trace 找锁，没有就说明是某个 phase 在等 binder，不需要重刷系统。",
    },
  ],

  "process-fork-exec": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "fork 之后，父子进程的正文页处于什么状态？",
      options: [
        "立即各复制一份，互不影响",
        "共享物理页并标记只读，写入时才复制",
        "完全不共享，由内核按需重新映射",
        "由调度器决定是否共享",
      ],
      answer: 1,
      explanation:
        "fork 复制页表并把页框标记只读，写入触发缺页才复制；成本因此落在页表复制与后续缺页上，而不是一次性全量拷贝。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "多线程进程中 fork 出的子进程，最危险的处境是？",
      options: [
        "内存立刻翻倍",
        "无法再调用 exec",
        "继承了其他线程持有的锁，而没有线程会释放",
        "失去原来的 pid",
      ],
      answer: 2,
      explanation:
        "fork 只复制调用线程，其他线程持有的堆锁与文件锁在子进程里仍是已持有状态；此时调用 malloc 就可能永久阻塞。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "Zygote 只 fork 不 exec，带来的主要收益与约束分别是？",
      options: [
        "省掉运行时初始化；fork 必须由单线程发起",
        "省内存；不能预加载类",
        "更快的 exec；不能切换 uid",
        "更安全；不能创建子进程",
      ],
      answer: 0,
      explanation:
        "不 exec 就保留了预加载类与 ART 运行时，冷启动省一大段初始化；代价是 fork 必须发生在单线程环境里，避免继承锁。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "父进程打开 socket 时漏设 CLOEXEC，子进程 exec 之后会怎样？",
      options: [
        "fd 被内核自动关闭",
        "exec 直接失败",
        "子进程得到一份独立的 fd 副本",
        "子进程仍持有该 fd，端口与连接的生命周期被拉长",
      ],
      answer: 3,
      explanation:
        "exec 只关闭带 CLOEXEC 的 fd；漏设会让新程序继承 socket、日志或管道，造成端口不释放、EOF 不到与重复写入。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "exec 之后继续用继承来的 binder fd 发事务，结果通常是？",
      options: [
        "正常工作，因为 fd 还在",
        "自动重新 mmap，无需应用干预",
        "失败，因为 binder 的 mmap 已随旧地址空间消失，必须重新打开",
        "只能发 oneway，不能发同步",
      ],
      answer: 2,
      explanation:
        "binder 依赖 open 之后的 mmap，exec 替换地址空间后映射消失；继承的 fd 不足以发事务，新程序要重新打开并注册线程池。",
    },
  ],

  "app-zygote-usap": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "USAP 在池里等待时，下列哪项是对的？",
      options: [
        "已经 attach 到 AMS，只是没有界面",
        "已经加载了目标应用的代码",
        "只有 zygote 的身份，没有应用身份与 binder 服务",
        "已经注册好输入通道",
      ],
      answer: 2,
      explanation:
        "USAP 只完成 fork，没有 specialize：uid 仍是 zygote，没有应用代码、没有 attach、没有可用的 binder 服务。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "USAP 路径省掉的主要成本是？",
      options: [
        "应用初始化与 ContentProvider 安装",
        "fork 的页表与 fd 表复制",
        "dex 校验与签名校验",
        "首帧绘制",
      ],
      answer: 1,
      explanation:
        "USAP 提前把 fork 做完，启动请求到达时只需 specialize；应用初始化、Provider 安装与绘制仍然要发生。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "USAP 池开得过大，最直接的代价是？",
      options: [
        "启动变慢，因为要遍历池子",
        "无法完成 specialize",
        "内核线程数超限",
        "常驻内存增加，内存紧张时被 lmkd 回收",
      ],
      answer: 3,
      explanation:
        "每个 USAP 都占 COW 页、fd 表与内核结构；池越大命中率越高，但低内存时会被优先回收，收益随之消失。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "USAP specialize 失败时，应用侧最可能看到什么？",
      options: [
        "进程没有起来，系统可能回退到普通 fork 重试",
        "应用自动切换到上一个进程",
        "整机软重启",
        "应用收到 RESULT_CANCELED",
      ],
      answer: 0,
      explanation:
        "setuid、setcon 或 rlimit 失败会让 USAP 直接退出，AMS 看到目标进程没起来；根因若是策略配置，重试同样失败。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "冷启动慢，但 perfetto 显示 fork 只占 2 毫秒，下一步该看什么？",
      options: [
        "继续优化 fork，把池子开大",
        "specialize 之后的 Application 初始化与 Provider 安装",
        "更换设备，排除硬件差异",
        "关闭 USAP，回到普通 fork",
      ],
      answer: 1,
      explanation:
        "fork 已经不是瓶颈，时间花在进程创建之后；应该沿 Application 初始化、Provider 安装与首帧绘制继续拆。",
    },
  ],

  "binder-thread-pool": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "binder 线程池达到上限之后，新事务会怎样？",
      options: [
        "立即返回失败",
        "驱动自动把上限翻倍",
        "在队列里排队，表现为延迟整体上升",
        "转为 oneway 投递",
      ],
      answer: 2,
      explanation:
        "到上限后驱动不再要求扩容，事务排队等待空闲线程；所以现场是普遍变慢，而不是某个调用报错。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "同步调用链 A 调 B、B 调 C，C 又同步回调 A，最可能的结果是？",
      options: [
        "正常返回，驱动会检测环并拒绝",
        "三端线程互等，形成死锁",
        "只有 A 阻塞，B 与 C 正常",
        "驱动自动降级为 oneway",
      ],
      answer: 1,
      explanation:
        "环上的每个线程都在等下一个的 reply，谁也不会先释放；binder 驱动不做环检测，只能靠设计避免反向同步回调。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把同步调用改成 oneway，不一定能解决卡顿，原因是？",
      options: [
        "oneway 不做参数序列化",
        "oneway 一定会丢包",
        "oneway 只能在同一进程内使用",
        "目标进程异步缓冲区满时，发送方仍会阻塞在入队上",
      ],
      answer: 3,
      explanation:
        "oneway 省的是等待 reply，不是入队；目标缓冲区被占满时发送方照样阻塞，只是阻塞点从等 reply 变成排队。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "ANR trace 里主线程停在 native 的 transact，说明什么？",
      options: [
        "主线程在等 binder 回复",
        "主线程在做大量计算",
        "主线程被 GC 暂停",
        "主线程在等磁盘 IO",
      ],
      answer: 0,
      explanation:
        "transact 是同步调用的等待点，栈停在这里说明主线程在等对方 reply；要顺着这次调用找服务端的阻塞原因。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "TransactionTooLargeException 的直接原因是？",
      options: [
        "线程池满",
        "服务端进程崩溃",
        "单个 Parcel 超过 binder 缓冲区容量",
        "调用方没有权限",
      ],
      answer: 2,
      explanation:
        "缓冲区按进程分配、容量有限，单个 Parcel 塞不下就直接失败；大对象应走 ashmem 或文件描述符，而不是塞进 Bundle。",
    },
  ],

  "aidl-oneway": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "oneway 相比同步调用，真正省掉的是？",
      options: [
        "参数序列化",
        "权限与 SELinux 检查",
        "binder 驱动的数据拷贝",
        "等待 reply 的时间与 reply 缓冲区",
      ],
      answer: 3,
      explanation:
        "参数仍要写 Parcel、仍要过权限检查；省掉的是调用方等待 reply 的时间以及为 reply 预留的缓冲区。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "先发一个 oneway 通知，紧接着发一个同步查询，服务端一定先处理通知吗？",
      options: [
        "不一定，同步事务可能越过已排队的异步事务先执行",
        "一定，异步队列严格先入先出",
        "一定不，oneway 会被直接丢弃",
        "取决于 requestCode 的大小",
      ],
      answer: 0,
      explanation:
        "驱动对同步与异步队列分开处理，同步事务可能先执行；需要顺序时，应把动作合并进同一个同步方法。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "oneway 调用中服务端抛出的异常会怎样？",
      options: [
        "原样回传给调用方",
        "被包装成错误码返回",
        "无法回传，调用方只会看到方法返回",
        "触发调用方的 ANR",
      ],
      answer: 2,
      explanation:
        "没有 reply 通道，远端异常无处回传；调用方只能通过后续同步调用失败、心跳缺失或对账发现异常。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "oneway 事务大量堆积，会挤占什么？",
      options: [
        "调用方的栈空间",
        "目标进程的 binder 缓冲区，并占用它的池线程",
        "磁盘缓存",
        "GPU 显存",
      ],
      answer: 1,
      explanation:
        "异步事务落在目标进程的缓冲区并由它的线程池执行；堆积会让同步事务也分配不到空间，拖慢整个服务端。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "logcat 里出现 oneway spam，说明什么？",
      options: [
        "内核丢弃了全部事务",
        "服务端没有 binder 线程",
        "权限配置错误",
        "事务密度过高，内核给出保护性提示",
      ],
      answer: 3,
      explanation:
        "它是较新内核的过载提示，不是错误码；出现时应该检查调用频率、合并事件，而不是去改权限。",
    },
  ],

  "atms-result": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "resultTo 在什么时候确定？",
      options: [
        "目标 finish 时",
        "调用 startActivity 时",
        "调用者 onResume 时",
        "调用者进程重启后",
      ],
      answer: 1,
      explanation:
        "ATMS 在发起调用时就把调用者的 ActivityRecord 写进目标的 resultTo；finish 只是沿这条已登记的关系投递结果。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "目标只调用 setResult 但没有 finish，会发生什么？",
      options: [
        "结果立即回传",
        "结果被缓存到下次启动",
        "抛 IllegalStateException",
        "什么都不发生，回传由 finish 触发",
      ],
      answer: 3,
      explanation:
        "setResult 只是把结果写进当前记录，真正触发回传的是 finish；不 finish 就没有回传时机，调用者会一直等。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "以下哪种情况最可能让调用者永远收不到 result？",
      options: [
        "调用者进程在等待期间被杀，记录被清理",
        "目标运行在另一个进程",
        "requestCode 大于 100",
        "目标使用了自定义主题",
      ],
      answer: 0,
      explanation:
        "resultTo 依赖调用者的 ActivityRecord；进程死亡后记录被清理，结果无处投递，系统也不会重试。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "ActivityResultRegistry 相对裸 requestCode 的主要增益是？",
      options: [
        "绕过 ATMS 直接回传",
        "让 result 支持自动重试",
        "在应用内保存与恢复 pending result，进程重建后仍能分发",
        "替代 finish 触发回传",
      ],
      answer: 2,
      explanation:
        "registry 用 key 管理回调并把 pending result 写进 saved state，进程被回收重建后仍能恢复；系统侧模型没有变。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "目标 Activity 声明 singleTask 并复用了已有实例，forResult 的结果会怎样？",
      options: [
        "正常回传",
        "走 onNewIntent，不会产生 result",
        "自动转成 RESULT_CANCELED 并回传",
        "抛 BadTokenException",
      ],
      answer: 1,
      explanation:
        "复用实例时不会创建新的 ActivityRecord，调用走 onNewIntent，forResult 的链路没有建立，结果自然不会回传。",
    },
  ],

  "activity-embedding": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "embedding 之后，两个 Activity 的容器关系是？",
      options: [
        "共用一个 TaskFragment",
        "各自一个 TaskFragment，共享一个 task",
        "各自一个独立 task",
        "一个 Activity 拥有两个窗口",
      ],
      answer: 1,
      explanation:
        "TaskFragment 是嵌入的容器单位：两个 Activity 分属两个 Fragment，但仍在同一个 task 内，返回与转场由系统统一处理。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "SplitPlaceholderRule 解决什么问题？",
      options: [
        "阻止次 Activity 启动",
        "替换应用主题",
        "关闭分栏能力",
        "主 Activity 单独出现时用占位界面避免空白",
      ],
      answer: 3,
      explanation:
        "占位规则让双栏在「还没选详情」时也有稳定布局，次 Activity 启动后再替换占位；它不负责阻止启动。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "embedding 下判断界面是否可见，应该依据什么？",
      options: [
        "生命周期状态与窗口可见性结合",
        "只看 onStop 是否回调",
        "只看 onPause 是否回调",
        "只看 isFinishing",
      ],
      answer: 0,
      explanation:
        "多窗口下可见、有焦点、处于 resumed 是三件事；onStop 不再等价于不可见，资源释放要按真实可见性判断。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "singleTask 破坏配对的原因是？",
      options: [
        "权限不足",
        "manifest 没有声明 property",
        "复用已有实例，走 onNewIntent 而不创建新 Activity",
        "不支持 XML 配置",
      ],
      answer: 2,
      explanation:
        "配对需要一个新的 Activity 放进第二个 TaskFragment；复用实例时没有新容器可放，只能走 onNewIntent。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "规则匹配失败时，系统的行为是？",
      options: [
        "半嵌入，只显示一半",
        "退回全屏，不会出现半嵌状态",
        "直接崩溃",
        "阻止 Activity 启动",
      ],
      answer: 1,
      explanation:
        "匹配是「全有或全无」：要么完整嵌入两个容器，要么退回全屏；不存在只嵌入一半的中间态。",
    },
  ],

  "wms-relayout": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "relayout 的同步性体现在？",
      options: [
        "应用发起后不等待返回",
        "WMS 通过回调异步通知",
        "应用阻塞直到 WMS 返回 frame 与 Surface",
        "通过 socket 转发给 SurfaceFlinger",
      ],
      answer: 2,
      explanation:
        "应用必须拿到 Surface 才能画下一帧，所以 relayout 是同步 IPC；这也意味着一次失锁会直接阻塞调用线程。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "以下哪种操作最可能触发一次完整 relayout？",
      options: [
        "修改 LayoutParams 的宽高",
        "修改 View 的 alpha",
        "播放属性动画",
        "更新文本内容",
      ],
      answer: 0,
      explanation:
        "LayoutParams 变化会改变 WMS 计算 frame 的输入，必须重新走 relayout；alpha、transform 与文本重绘只更新缓冲区。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "relayout 在哪个线程执行，为什么可能卡住主线程？",
      options: [
        "WMS 主线程，与应用无关",
        "调用方 binder 线程，但要拿 WMS 全局锁，system_server 一忙就等",
        "SurfaceFlinger 线程，受 GPU 影响",
        "Choreographer 线程，受 vsync 影响",
      ],
      answer: 1,
      explanation:
        "relayout 走调用方的 binder 线程，但会持有 WMS 的全局锁；system_server 主线程持锁时，应用侧就阻塞在 relayoutWindow。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "computeFrames 的输出不包括？",
      options: ["frame", "contentInsets", "visibleFrame", "应用自己的测量结果"],
      answer: 3,
      explanation:
        "测量结果由应用自己算，WMS 只负责结合约束算出最终 frame、内容区与可见区；应用应读返回值而不是沿用自算尺寸。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "白屏且 mDrawState 长期停在 DRAW_PENDING，最可能的原因是？",
      options: [
        "Surface 已显示但被遮挡",
        "输入通道没有创建",
        "应用首帧未提交或主线程被占",
        "主题背景被设为透明",
      ],
      answer: 2,
      explanation:
        "DRAW_PENDING 表示 Surface 已就绪、等应用提交首帧；主线程卡住或绘制未完成时就会一直停在这里。",
    },
  ],

  "wms-token-permission": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "addWindow 中权限检查与 token 检查的关系是？",
      options: [
        "二选一，通过一个即可",
        "两道门都要过，通常先权限后 token",
        "只查 token，权限由应用自己保证",
        "只查权限，token 只用于日志",
      ],
      answer: 1,
      explanation:
        "权限回答「你能不能加这种窗口」，token 回答「你能不能挂在这个宿主上」；两者都过才会创建 WindowState。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "Activity 的 token 被移除后，挂在它名下的窗口会？",
      options: [
        "继续显示，直到应用主动 remove",
        "自动转成系统窗口",
        "被 WMS 一起摘掉",
        "被重新挂到默认显示",
      ],
      answer: 2,
      explanation:
        "token 失效会级联清理名下窗口；如果 Activity 销毁后窗口还在，通常说明它压根没挂在这个 token 上。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "TYPE_APPLICATION_OVERLAY 对应的检查是？",
      options: [
        "SYSTEM_ALERT_WINDOW 的 appop",
        "签名级系统窗口权限",
        "无需任何检查",
        "网络访问权限",
      ],
      answer: 0,
      explanation:
        "悬浮窗走 SYSTEM_ALERT_WINDOW 这个 appop，用户可以在设置里关闭；Settings.canDrawOverlays 查的就是它。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "在 Activity attach 之前 addView，最可能得到什么？",
      options: [
        "窗口正常显示",
        "权限拒绝",
        "display 不存在",
        "token 为空导致的 BadTokenException",
      ],
      answer: 3,
      explanation:
        "attach 之前窗口还没有 Activity 的 token，addWindow 会返回 ADD_BAD_APP_TOKEN；修复靠时序，不是 catch 异常。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Android 8 起，普通应用添加 TYPE_SYSTEM_ALERT 会怎样？",
      options: [
        "正常显示",
        "被拒绝，应改用 TYPE_APPLICATION_OVERLAY",
        "需要 root 权限才能显示",
        "系统自动降级为子窗口",
      ],
      answer: 1,
      explanation:
        "老类型属于系统窗口区间，Android 8 起对普通应用关闭；悬浮窗统一改用 TYPE_APPLICATION_OVERLAY 并走 appop。",
    },
  ],

  "displaymanager": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "displayId 的本质是？",
      options: ["硬件编号，由面板决定", "进程 id", "逻辑显示的编号", "图层 id"],
      answer: 2,
      explanation:
        "displayId 标识 LogicalDisplay，物理设备只是它的来源；同一设备在不同映射下可以对应不同的逻辑显示。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "WAIT_FOR_DEFAULT_DISPLAY 阶段没有完成，最直接的后果是？",
      options: [
        "应用进程启动失败",
        "WMS 不建 DisplayContent，开机停住",
        "SurfaceFlinger 崩溃",
        "输入法无法弹出",
      ],
      answer: 1,
      explanation:
        "WMS 的窗口树以 DisplayContent 为根，根依赖 DMS 的逻辑显示；主屏没就绪就没有根，开机流程停住。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "虚拟显示的生命周期由谁负责？",
      options: ["SurfaceFlinger", "WMS", "init", "创建它的进程或组件"],
      answer: 3,
      explanation:
        "虚拟屏是软件创建的显示设备，创建者必须负责 release；MediaProjection 忘记 stop 是最常见的泄漏来源。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "多窗口下获取当前窗口尺寸，应该用？",
      options: ["WindowMetrics", "Display.getSize", "Configuration.screenWidthDp", "屏幕物理分辨率"],
      answer: 0,
      explanation:
        "WindowMetrics 给的是当前窗口边界与 insets；Display.getSize 给的是显示尺寸，多窗口下会偏大导致裁切。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "热插拔后继续使用之前保存的 displayId，最可能？",
      options: [
        "系统自动纠正到新编号",
        "仍然指向同一块屏幕",
        "指向不存在或已更换的显示",
        "触发整机重启",
      ],
      answer: 2,
      explanation:
        "逻辑编号会随映射变化，旧整数可能失效或指向别的设备；使用前应重新查询，拿不到就回退默认显示。",
    },
  ],

  "window-transition": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Shell Transitions 把转场拆成哪三段？",
      options: ["收集、播放、结束", "测量、布局、绘制", "start、stop、restart", "绑定、解绑、回收"],
      answer: 0,
      explanation:
        "WMS 与 ATMS 收集参与者，Shell 选 handler 播放动画，最后 WMS 应用状态并清理 leash；三段顺序依赖。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "leash 的作用是？",
      options: ["应用的根 View", "输入通道的别名", "系统侧动画的临时父节点", "显示设备的句柄"],
      answer: 2,
      explanation:
        "leash 是系统为参与转场的图层临时创建的父 SurfaceControl，动画改它的 transform 与 alpha，不经过应用进程。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "legacy 路径下，应用自定义转场动画的入口是？",
      options: [
        "overrideActivityTransition",
        "overridePendingTransition",
        "setTheme",
        "WindowInsetsController",
      ],
      answer: 1,
      explanation:
        "legacy 时代用 overridePendingTransition；Shell 之后它可能被忽略，Android 14 起由 overrideActivityTransition 取代。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "转场卡在结束阶段，最可能的表现是？",
      options: ["动画播得更快", "应用被重启", "屏幕亮度变化", "输入被吞、画面停在旧帧"],
      answer: 3,
      explanation:
        "状态没有提交，输入与显示停在中间态：点击被吞、截图是旧画面，直到超时机制强制结束。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "转场期间应用做重布局，最可能？",
      options: ["没有影响", "动画被取消", "拉长首帧，转场被拖慢", "触发 GC 并崩溃"],
      answer: 2,
      explanation:
        "动画在系统侧播放，但结束要等应用提交首帧；重布局把首帧拖长，用户看到的就是转场变慢或中途停住。",
    },
  ],
};
