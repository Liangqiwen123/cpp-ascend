// Native Lab · Android 扩容 I 组：线程池、条件变量与原子操作。
// 三课均归入 curriculum.js 的 android-native（Native 工程化）。
// 纯 C++20、stdin/stdout、确定性输入输出，不依赖 Android runtime。
// 每个练习都是单文件，可用 clang++ -std=c++20 -O2 -pthread 直接编译。
// 字符串统一使用普通双引号与转义换行，不使用模板字面量。

export const ANDROID_LAB_PLUS2_I_LESSONS = [
  {
    id: "native-thread-pool",
    trackId: "android",
    module: "Native 工程化",
    chapter: "扩展 10 / 线程池",
    title: "线程池：固定工人、任务队列与有序收尾",
    subtitle: "池化的价值不在省线程，而在把并发度变成可配置、可回收的资源。",
    difficulty: 2,
    minutes: 22,
    tags: [
      "thread pool",
      "packaged_task",
      "future",
      "condition_variable",
      "shutdown"
    ],
    objectives: [
      "说清线程复用省掉了哪些开销，以及为什么 worker 数不该随手写成任务数",
      "用互斥量、条件变量与任务队列写出可安全关闭的固定线程池",
      "把任务完成顺序与输出顺序解耦，让并发程序的结果可测试"
    ],
    concepts: [
      {
        type: "p",
        text: "线程不是免费的。每创建一个 std::thread，运行时都要为它准备栈空间（默认常见 1 到 8 MB 虚拟地址，按需提交物理页）、执行一次 clone、让调度器认识一个新实体，结束后再回收这些资源。任务只需要几微秒时，创建与销毁的开销会远大于计算本身。线程池把这笔开销摊到整个进程生命周期：固定数量的 worker 长期存活，任务以可调用对象的形式排队，谁空谁取。"
      },
      {
        type: "code",
        title: "线程池的四个组成部分",
        code: "class ThreadPool {\npublic:\n    template <typename F>\n    std::future<long long> submit(F fn) {\n        auto task = std::make_shared<std::packaged_task<long long()>>(\n            std::move(fn));\n        std::future<long long> future = task->get_future();\n        {\n            std::lock_guard<std::mutex> lock(mutex_);\n            tasks_.emplace([task] { (*task)(); });\n        }\n        ready_.notify_one();      // 解锁之后再通知\n        return future;\n    }\n\nprivate:\n    std::mutex mutex_;\n    std::condition_variable ready_;\n    std::queue<std::function<void()>> tasks_;\n    std::vector<std::thread> threads_;\n    bool stopping_ = false;\n};"
      },
      {
        type: "h",
        text: "队列决定行为，而不只是存任务"
      },
      {
        type: "table",
        headers: [
          "队列形态",
          "行为",
          "风险",
          "适用场景"
        ],
        rows: [
          [
            "无界队列",
            "提交永不阻塞，吞吐看消费者",
            "生产快于消费时内存持续上涨，最后 OOM",
            "任务量可控、突发有限"
          ],
          [
            "有界阻塞队列",
            "满时提交方等待，形成背压",
            "提交方若也是消费者，可能死锁",
            "需要限制内存的流水线"
          ],
          [
            "工作窃取队列",
            "每线程一个双端队列，空闲者偷任务",
            "实现复杂，任务粒度太细时窃取开销占比高",
            "任务长度差异大的计算"
          ]
        ]
      },
      {
        type: "p",
        text: "关闭是线程池最容易写错的部分。析构函数不能只置一个 bool 就返回：worker 可能正卡在条件变量的 wait 上，也可能正握着一个捕获了 this 的任务。正确顺序是持锁置停止标志、用 notify_all 唤醒所有 worker、逐个 join，最后才允许对象内存被回收。只置标志不通知，join 会永久阻塞；通知了却不 join，对象析构后 worker 仍在访问成员，就是悬垂指针。"
      },
      {
        type: "code",
        title: "关闭协议与 worker 主循环",
        code: "void ThreadPool::shutdown() {\n    {\n        std::lock_guard<std::mutex> lock(mutex_);\n        stopping_ = true;\n    }\n    ready_.notify_all();\n    for (std::thread& thread : threads_) {\n        if (thread.joinable()) thread.join();\n    }\n}\n\nvoid ThreadPool::workerLoop() {\n    for (;;) {\n        std::function<void()> task;\n        {\n            std::unique_lock<std::mutex> lock(mutex_);\n            ready_.wait(lock, [this] { return stopping_ || !tasks_.empty(); });\n            if (tasks_.empty()) return;    // 已停止且队列排空\n            task = std::move(tasks_.front());\n            tasks_.pop();\n        }\n        task();                            // 在锁外执行，避免串行化\n    }\n}"
      },
      {
        type: "callout",
        tone: "warn",
        title: "detach 不是省事的关闭方式",
        text: "如果 worker 捕获了池对象的 this，而池在析构时只是 detach，worker 之后仍会读 mutex_、tasks_、stopping_，这些成员的内存已经被释放。症状是随机崩溃或数据错乱，ASan 往往报 heap-use-after-free，栈顶却在 workerLoop。要么 join，要么把共享状态放进 shared_ptr 由 worker 持有，二选一，不要靠运气。"
      },
      {
        type: "p",
        text: "任务完成的顺序由调度决定，输出顺序不能由调度决定。把 future 按提交顺序存进 vector，主线程按同样的顺序 get()，最终结果就与 worker 数量无关。这是并发程序可测试性的基础：把不确定性关进池子，把确定性留在边界上。反过来说，如果输出依赖哪条线程先完成，测试就会时好时坏，连缺陷复现都做不到。"
      },
      {
        type: "code",
        title: "提交顺序就是收集顺序",
        code: "std::vector<std::future<long long>> futures;\nfor (long long value : payload) {\n    futures.push_back(pool.submit([value] { return triangular(value); }));\n}\n\nlong long total = 0;\nfor (std::size_t i = 0; i < futures.size(); ++i) {\n    const long long value = futures[i].get();   // 按提交顺序阻塞\n    total += value;\n    std::cout << \"task \" << i << \": \" << value << '\\n';\n}"
      },
      {
        type: "p",
        text: "worker 里让异常逃逸会直接 std::terminate。packaged_task 会把异常捕获进共享状态，等 future.get() 时重新抛出，等于给任务提供了一条把错误送回提交者的通道；如果队列里存的是 std::function，就必须在 worker 的调用点自己 try/catch，否则一条坏任务就能带走整个池。两种做法的共同点是：worker 线程的栈必须永远不向外抛。"
      },
      {
        type: "p",
        text: "有界队列满时，提交方阻塞会形成背压，但同时引入死锁风险：如果提交任务的线程本身也是消费者，例如在回调里再提交并同步等结果，它可能等在一个永远不会被消费的满队列上。拒绝、丢弃最旧、扩容、由调用者自己执行，四种策略要显式选择并写进接口文档，不要留给运行时随机决定。"
      },
      {
        type: "callout",
        tone: "tip",
        title: "池子开多大，先算再测",
        text: "hardware_concurrency 只是起点。CPU 密集任务从核数起步，I/O 或锁等待多的任务可以更大，公式是核数乘以括号一加等待时间与计算时间的比值。端侧还要考虑大小核调度、后台限制与温控降频，同一个池在冷机和热机上的最优值不同。先给一个保守值，再用真实任务长度与吞吐测量调整，别把公式当结论。"
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "追问：线程池大小到底怎么定"
      },
      {
        type: "p",
        text: "纯 CPU 任务的经验值是核数或核数加一，多出来的那一个用来在某个线程缺页或抢锁时补位。I/O 密集任务按利特尔法则估算：并发数等于目标吞吐乘以单任务驻留时间。但线程池的瓶颈常常不在 CPU，而在锁竞争、内存带宽或共享缓存行弹跳，这时加线程只会让曲线更平。端侧更复杂：大核数量有限，后台任务会被冻结，热降频后频率腰斩，最优线程数随温度漂移。可行做法是把池大小做成可配置参数，压测时扫一遍，选吞吐拐点而不是理论峰值。"
      },
      {
        type: "code",
        title: "等待条件必须由同一把锁保护",
        code: "// 谓词读的是 stopping_ 与 tasks_，两者都只在 mutex_ 内修改\nready_.wait(lock, [this] {\n    return stopping_ || !tasks_.empty();\n});\n\n// 修改谓词的一方也必须持锁，再通知\n{\n    std::lock_guard<std::mutex> lock(mutex_);\n    stopping_ = true;\n}\nready_.notify_all();"
      }
    ],
    exercise: {
      title: "固定线程池与按序收集",
      brief: "读入 worker 数与任务负载，用固定大小的线程池并发计算每个负载的三角数，最后按提交顺序输出每个任务的结果、总和与最大值。",
      requirements: [
        "读入 worker 数 W 与任务数 N，再读 N 个非负负载",
        "用 mutex、condition_variable 与任务队列实现线程池，实际 worker 数取 min(W, N) 且至少为 1",
        "每个任务返回负载的三角数 p*(p+1)/2，用 64 位整数保存结果",
        "submit 返回 future，主线程按提交顺序 get 并输出 task i: value",
        "析构前必须置停止标志、notify_all 并 join 所有 worker，禁止 detach",
        "最后输出 total 与 peak 两行，数值来自按序收集的结果"
      ],
      starter: "#include <cstddef>\n#include <future>\n#include <iostream>\n#include <thread>\n#include <vector>\n\nclass ThreadPool {\npublic:\n    explicit ThreadPool(std::size_t workers) {\n        for (std::size_t i = 0; i < workers; ++i) {\n            threads_.emplace_back([this] { workerLoop(); });\n        }\n    }\n\n    ~ThreadPool() { shutdown(); }\n\n    template <typename F>\n    std::future<long long> submit(F fn) {\n        // TODO: 把任务放进队列，交给 worker 取走执行\n        std::packaged_task<long long()> task(fn);\n        std::future<long long> future = task.get_future();\n        task();\n        return future;\n    }\n\n    void shutdown() {\n        // TODO: 置停止标志、notify_all，再 join 所有 worker\n        for (std::thread& thread : threads_) {\n            if (thread.joinable()) thread.join();\n        }\n        threads_.clear();\n    }\n\nprivate:\n    void workerLoop() {\n        // TODO: 循环从队列取任务，直到收到停止信号且队列为空\n    }\n\n    std::vector<std::thread> threads_;\n};\n\nlong long triangular(long long value) {\n    return value * (value + 1) / 2;\n}\n\nint main() {\n    int workers = 0;\n    int count = 0;\n    if (!(std::cin >> workers >> count)) return 0;\n    std::vector<long long> payload(static_cast<std::size_t>(count));\n    for (long long& value : payload) std::cin >> value;\n\n    int pool_size = workers < count ? workers : count;\n    if (pool_size < 1) pool_size = 1;\n\n    ThreadPool pool(static_cast<std::size_t>(pool_size));\n    std::vector<std::future<long long>> futures;\n    futures.reserve(payload.size());\n    for (long long value : payload) {\n        futures.push_back(pool.submit([value] { return triangular(value); }));\n    }\n\n    long long total = 0;\n    long long peak = 0;\n    for (int i = 0; i < count; ++i) {\n        const long long value = futures[static_cast<std::size_t>(i)].get();\n        total += value;\n        if (value > peak) peak = value;\n        std::cout << \"task \" << i << \": \" << value << '\\n';\n    }\n    std::cout << \"total: \" << total << '\\n';\n    std::cout << \"peak: \" << peak << '\\n';\n    return 0;\n}",
      solution: "#include <condition_variable>\n#include <cstddef>\n#include <functional>\n#include <future>\n#include <iostream>\n#include <memory>\n#include <mutex>\n#include <queue>\n#include <thread>\n#include <utility>\n#include <vector>\n\nclass ThreadPool {\npublic:\n    explicit ThreadPool(std::size_t workers) {\n        for (std::size_t i = 0; i < workers; ++i) {\n            threads_.emplace_back([this] { workerLoop(); });\n        }\n    }\n\n    ~ThreadPool() { shutdown(); }\n\n    ThreadPool(const ThreadPool&) = delete;\n    ThreadPool& operator=(const ThreadPool&) = delete;\n\n    template <typename F>\n    std::future<long long> submit(F fn) {\n        auto task = std::make_shared<std::packaged_task<long long()>>(\n            std::move(fn));\n        std::future<long long> future = task->get_future();\n        {\n            std::lock_guard<std::mutex> lock(mutex_);\n            tasks_.emplace([task] { (*task)(); });\n        }\n        ready_.notify_one();\n        return future;\n    }\n\n    void shutdown() {\n        {\n            std::lock_guard<std::mutex> lock(mutex_);\n            if (stopping_) return;\n            stopping_ = true;\n        }\n        ready_.notify_all();\n        for (std::thread& thread : threads_) {\n            if (thread.joinable()) thread.join();\n        }\n        threads_.clear();\n    }\n\nprivate:\n    void workerLoop() {\n        for (;;) {\n            std::function<void()> task;\n            {\n                std::unique_lock<std::mutex> lock(mutex_);\n                ready_.wait(lock, [this] {\n                    return stopping_ || !tasks_.empty();\n                });\n                if (tasks_.empty()) return;\n                task = std::move(tasks_.front());\n                tasks_.pop();\n            }\n            task();\n        }\n    }\n\n    std::mutex mutex_;\n    std::condition_variable ready_;\n    std::queue<std::function<void()>> tasks_;\n    std::vector<std::thread> threads_;\n    bool stopping_ = false;\n};\n\nlong long triangular(long long value) {\n    return value * (value + 1) / 2;\n}\n\nint main() {\n    int workers = 0;\n    int count = 0;\n    if (!(std::cin >> workers >> count)) return 0;\n    std::vector<long long> payload(static_cast<std::size_t>(count));\n    for (long long& value : payload) std::cin >> value;\n\n    int pool_size = workers < count ? workers : count;\n    if (pool_size < 1) pool_size = 1;\n\n    ThreadPool pool(static_cast<std::size_t>(pool_size));\n    std::vector<std::future<long long>> futures;\n    futures.reserve(payload.size());\n    for (long long value : payload) {\n        futures.push_back(pool.submit([value] { return triangular(value); }));\n    }\n\n    long long total = 0;\n    long long peak = 0;\n    for (int i = 0; i < count; ++i) {\n        const long long value = futures[static_cast<std::size_t>(i)].get();\n        total += value;\n        if (value > peak) peak = value;\n        std::cout << \"task \" << i << \": \" << value << '\\n';\n    }\n    std::cout << \"total: \" << total << '\\n';\n    std::cout << \"peak: \" << peak << '\\n';\n    return 0;\n}",
      hint: "先把 submit 写对：packaged_task 放进 shared_ptr，再包成 std::function 入队，解锁后 notify_one。worker 循环用 wait 的谓词同时判断停止标志与队列非空，取到任务后在锁外执行。主线程只做一件事：按 futures 的下标顺序 get。",
      success: "你已经能让一组任务真正并行，又让输出完全可复现。下一节把队列本身写出来：用条件变量做有界队列与背压。",
      tests: [
        {
          name: "单 worker 串行执行",
          stdin: "1 3\n5 7 9\n",
          expected: "task 0: 15\ntask 1: 28\ntask 2: 45\ntotal: 88\npeak: 45\n"
        },
        {
          name: "多 worker 与零负载",
          stdin: "4 4\n0 1 2 3\n",
          expected: "task 0: 0\ntask 1: 1\ntask 2: 3\ntask 3: 6\ntotal: 10\npeak: 6\n"
        },
        {
          name: "worker 多于任务",
          stdin: "8 2\n10 100\n",
          expected: "task 0: 55\ntask 1: 5050\ntotal: 5105\npeak: 5050\n"
        },
        {
          name: "综合：递减负载保持提交顺序",
          stdin: "4 10\n10 9 8 7 6 5 4 3 2 1\n",
          expected: "task 0: 55\ntask 1: 45\ntask 2: 36\ntask 3: 28\ntask 4: 21\ntask 5: 15\ntask 6: 10\ntask 7: 6\ntask 8: 3\ntask 9: 1\ntotal: 220\npeak: 55\n"
        },
        {
          name: "综合：大负载检验 64 位结果",
          stdin: "3 6\n1000000 999999 500000 0 17 42\n",
          expected: "task 0: 500000500000\ntask 1: 499999500000\ntask 2: 125000250000\ntask 3: 0\ntask 4: 153\ntask 5: 903\ntotal: 1125000251056\npeak: 500000500000\n"
        }
      ]
    },
    quiz: [
      {
        q: "线程池析构时，置停止标志之后为什么还要 notify_all？",
        options: [
          "让所有等待中的 worker 重新检查谓词并退出，否则 join 会永久阻塞",
          "提高 CPU 缓存命中率，减少唤醒开销",
          "保证任务按提交顺序完成",
          "避免 future 被重复 get"
        ],
        answer: 0,
        explanation: "worker 卡在 condition_variable 的 wait 上时不会主动醒来。停止标志已经置位，但没有通知，谓词就永远不会被重新求值，join 会一直等下去。notify_all 负责让每个等待者醒来，在锁内看到 stopping_ 为真，把队列排空后返回。"
      },
      {
        q: "主线程按 future 数组的下标顺序 get()，主要解决了什么问题？",
        options: [
          "让任务在更多线程上并行执行",
          "让输出与线程数和调度顺序无关，使结果可复现、可测试",
          "减少任务队列上的锁竞争",
          "保证任务里的异常不会抛出"
        ],
        answer: 1,
        explanation: "任务实际完成的先后由调度决定，不可预测。按提交顺序收集把不确定性限制在池子内部，边界上的输出只取决于输入。这既让测试稳定，也让结果与 worker 数量解耦。它并不提升并行度，也不会吞掉异常，get 反而会把异常重新抛出。"
      }
    ],
    interview: [
      {
        q: "线程池关闭为什么不能 detach？请给出一个会崩溃的最小场景。",
        a: "detach 只是让 std::thread 对象不再关联线程，线程本身继续运行。线程池的 worker 通常捕获 this，循环里访问 mutex_、tasks_、stopping_。如果池对象在栈上析构而 worker 被 detach，析构完成后成员内存已释放，worker 下一次加锁就是对已释放内存的读写，属于 use-after-free，表现为随机崩溃或数据错乱，ASan 会直接报 heap-use-after-free。正确顺序是持锁置停止标志、notify_all、join 全部 worker，再让析构返回。确实需要后台常驻线程时，把共享状态放进 shared_ptr 让 worker 持有，用引用计数保证存活，而不是依赖 detach。另外，进程退出时 detach 线程若还在访问静态对象，也可能撞上静态析构顺序问题。"
      },
      {
        q: "任务里抛出异常，线程池应该如何把错误交给调用方？",
        a: "首选 packaged_task：它把返回值或异常都存进共享状态，future.get() 时原样重新抛出，调用方在自己线程上处理，worker 的栈永远不向外抛。若队列里是 std::function，就必须在 worker 调用点 try/catch，把异常转换成日志、错误码或写进一个结果槽，绝不能让异常逃出 worker 函数，否则 std::terminate 会结束整个进程。还要定义清楚一条任务失败是否影响同批其他任务：通常继续执行，由调用方聚合错误。最后注意 shutdown 时未执行任务的 future 会变成 broken_promise，get 抛 std::future_error，这属于正常关闭语义，调用方要能区分。"
      }
    ]
  },
  {
    id: "native-condvar",
    trackId: "android",
    module: "Native 工程化",
    chapter: "扩展 11 / 条件变量",
    title: "条件变量：谓词、有界队列与背压",
    subtitle: "wait 不是睡一会再看，而是把锁交给别人，直到条件真的成立。",
    difficulty: 3,
    minutes: 24,
    tags: [
      "condition_variable",
      "predicate",
      "bounded queue",
      "backpressure",
      "shutdown"
    ],
    objectives: [
      "解释 wait 的原子释放锁与重新加锁，以及谓词为什么不可省略",
      "用两个条件变量实现有界队列，让生产者在满时等待、消费者在空时等待",
      "设计可判定的关闭协议，保证消费者退出前把队列排空"
    ],
    concepts: [
      {
        type: "p",
        text: "条件变量的接口只有 wait 与 notify，但正确用法由三样东西共同构成：一把互斥量、一个被这把锁保护的谓词、以及在谓词变化后发出的通知。wait 在睡眠前原子地释放锁，被唤醒后重新加锁，所以检查谓词与进入睡眠之间不存在丢失唤醒的窗口。缺少任何一样，代码都只是看起来能跑。"
      },
      {
        type: "code",
        title: "if 加裸 wait 与带谓词 wait 的区别",
        code: "// 错误：只有一个 if，唤醒后条件可能已被别人改掉\nif (queue_.empty()) not_empty_.wait(lock);\nvalue = queue_.front();           // 可能对空队列取元素\n\n// 正确：谓词交给 wait，返回时一定在锁内重新检查过\nnot_empty_.wait(lock, [this] { return closed_ || !queue_.empty(); });\nif (queue_.empty()) return false;   // 关闭且已排空\nvalue = queue_.front();\nqueue_.pop_front();"
      },
      {
        type: "h",
        text: "通知丢失的三个来源"
      },
      {
        type: "table",
        headers: [
          "写法",
          "现象",
          "根因与修法"
        ],
        rows: [
          [
            "改完数据不持锁就 notify",
            "等待方偶尔永久阻塞",
            "谓词与通知不在同一临界区，改用锁保护修改后再通知"
          ],
          [
            "用 if 而不是谓词等待",
            "对空容器取元素、越界崩溃",
            "虚假唤醒或唤醒后被抢占，改为 wait(lock, pred)"
          ],
          [
            "关闭时只唤醒一个",
            "部分消费者永远等不到退出条件",
            "关闭属于全局状态变化，用 notify_all"
          ]
        ]
      },
      {
        type: "p",
        text: "if (queue_.empty()) not_empty_.wait(lock); 的问题不只是虚假唤醒。即使没有任何虚假唤醒，另一个消费者也可能在你被唤醒后先抢到锁并取走唯一元素，你接着访问空队列。谓词必须在循环里重新检查，wait(lock, pred) 替你做了这件事：醒来、持锁、判断，不成立就继续睡。"
      },
      {
        type: "p",
        text: "有界队列需要两个条件变量：not_empty 给消费者，not_full 给生产者。它们共享同一把锁，因为空与满都由同一个 queue_.size() 决定。如果给两个方向各配一把锁，两个判断就不再基于同一份状态，容量约束会在临界区之间被打破。共享锁换来的是正确性，代价是生产者与消费者在这个队列上串行，临界区因此必须尽量短。"
      },
      {
        type: "code",
        title: "有界队列的两端等待",
        code: "void push(long long value) {\n    std::unique_lock<std::mutex> lock(mutex_);\n    not_full_.wait(lock, [this] {\n        return closed_ || queue_.size() < capacity_;\n    });\n    if (closed_) return;\n    queue_.push_back(value);\n    not_empty_.notify_one();\n}\n\nbool pop(long long& value) {\n    std::unique_lock<std::mutex> lock(mutex_);\n    not_empty_.wait(lock, [this] {\n        return closed_ || !queue_.empty();\n    });\n    if (queue_.empty()) return false;\n    value = queue_.front();\n    queue_.pop_front();\n    not_full_.notify_one();\n    return true;\n}"
      },
      {
        type: "callout",
        tone: "warn",
        title: "别在持锁时做重活",
        text: "在临界区里回调业务代码、写文件、打日志甚至 join 线程，会把整条队列串行化，消费者等待的每一毫秒都在放大。正确姿势是在锁内只搬运数据与状态，出锁之后再处理。反过来的错误同样常见：为了缩短临界区，把谓词依赖的数据放到锁外读写，那会直接引入数据竞争。"
      },
      {
        type: "p",
        text: "关闭协议的核心是让退出条件可判定：closed 为真且队列为空时消费者才能退出。只判断 closed 会丢掉队列里剩余的元素，只判断空队列则生产者还可能继续生产，消费者会提前退出。两个条件都必须在同一把锁下读取，并用 notify_all 唤醒所有等待者，因为关闭是一个影响全部线程的全局状态变化。"
      },
      {
        type: "p",
        text: "notify 放在解锁之后通常更好：被唤醒的线程不会立刻因为锁仍被持有而再次阻塞，少一次无谓的上下文切换。这不影响正确性，因为谓词本身由锁保护，wait 醒来后一定重新检查。唯一的例外是在同一个临界区里还需要完成其他修改时，可以合并处理，但要清楚被唤醒者会先撞上锁。"
      },
      {
        type: "p",
        text: "notify_one 与 notify_all 的选择取决于等待者等待的是不是同一个条件。队列里每来一个元素只够一个消费者消费，用 notify_one 足够；关闭、容量调整、错误广播这类让所有等待者重新判断的事件，必须用 notify_all。用错方向的代价分别是：该 one 时用了 all，出现惊群与无谓抢占；该 all 时用了 one，剩下的线程永远睡着。"
      },
      {
        type: "callout",
        tone: "tip",
        title: "端侧回调线程不能等",
        text: "AudioTrack 回调、Choreographer 帧回调这类线程有硬性截止时间，在它们里面等锁或等条件变量，会直接表现为爆音、掉帧，严重时触发系统的 watchdog。做法是把数据交给无锁或低竞争的环形缓冲，或者 post 到自己的工作线程，绝不让实时线程参与可能阻塞的等待。"
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "追问：条件变量、信号量与自旋怎么选"
      },
      {
        type: "p",
        text: "条件变量是无状态的通知机制，通知本身不计数：没有等待者时发出通知就丢了，所以调用方必须用谓词描述状态，而不是依赖通知次数。信号量有计数，适合表示可用资源数量，例如缓冲区空位数；但用信号量表达多条件判断时，代码容易变成难以推理的计数游戏。自旋适合临界区只有几十条指令、竞争又短的场景，靠 pause 或 yield 降低总线压力；一旦等待时间可能超过一次上下文切换，自旋就是在烧电。端侧还要考虑功耗与大小核调度，长时间自旋在小核上尤其昂贵。工程上常见组合是自旋一小段再转入 futex 式睡眠，标准库没有直接暴露这种混合，写之前先确认 mutex 的实测表现。"
      },
      {
        type: "code",
        title: "关闭：广播后再让消费者排空",
        code: "void close() {\n    {\n        std::lock_guard<std::mutex> lock(mutex_);\n        closed_ = true;\n    }\n    not_empty_.notify_all();   // 所有消费者重新判断退出条件\n    not_full_.notify_all();    // 生产者也要醒来返回\n}\n\n// 消费者：closed 且队列为空才退出，先排空再走\nbool pop(long long& value) {\n    std::unique_lock<std::mutex> lock(mutex_);\n    not_empty_.wait(lock, [this] { return closed_ || !queue_.empty(); });\n    if (queue_.empty()) return false;\n    value = queue_.front();\n    queue_.pop_front();\n    not_full_.notify_one();\n    return true;\n}"
      }
    ],
    exercise: {
      title: "有界队列的生产者与消费者",
      brief: "用容量受限的队列连接多个生产者与多个消费者：满时生产阻塞，空时消费阻塞，全部生产结束后关闭队列，消费者排空后退出，最后汇总实际取出的数据。",
      requirements: [
        "读入容量、生产者数、消费者数、每个生产者产出的数量",
        "生产者 p 依次产出 per_producer 个值 p*100+k，容量满时阻塞等待",
        "消费者在队列为空且未关闭时等待，队列关闭且排空后退出",
        "主线程先 join 所有生产者，再关闭队列，最后 join 消费者",
        "容量、生产者数、消费者数、每生产者数量小于 1 时按 1 处理",
        "输出 items、sum、min、max、even 五行，统计只来自消费者实际取出的值"
      ],
      starter: "#include <cstddef>\n#include <deque>\n#include <iostream>\n#include <mutex>\n\nstruct Stats {\n    long long items = 0;\n    long long sum = 0;\n    long long min = 0;\n    long long max = 0;\n    long long even = 0;\n    bool seen = false;\n};\n\nvoid merge(Stats& into, const Stats& from) {\n    if (!from.seen) return;\n    into.items += from.items;\n    into.sum += from.sum;\n    into.even += from.even;\n    if (!into.seen) {\n        into.min = from.min;\n        into.max = from.max;\n        into.seen = true;\n        return;\n    }\n    if (from.min < into.min) into.min = from.min;\n    if (from.max > into.max) into.max = from.max;\n}\n\nint main() {\n    int capacity = 0;\n    int producers = 0;\n    int consumers = 0;\n    int per_producer = 0;\n    if (!(std::cin >> capacity >> producers >> consumers >> per_producer)) {\n        return 0;\n    }\n\n    const int safe_capacity = capacity < 1 ? 1 : capacity;\n    const int safe_consumers = consumers < 1 ? 1 : consumers;\n    // TODO: 用容量 safe_capacity 建队列，启动 safe_consumers 个消费者\n    static_cast<void>(safe_capacity);\n    static_cast<void>(safe_consumers);\n\n    Stats total;\n    for (int p = 0; p < producers; ++p) {\n        for (int k = 0; k < per_producer; ++k) {\n            const long long value = static_cast<long long>(p) * 100 + k;\n            Stats part;\n            part.items = 1;\n            part.sum = value;\n            part.min = value;\n            part.max = value;\n            part.even = (value % 2 == 0) ? 1 : 0;\n            part.seen = true;\n            merge(total, part);\n        }\n    }\n\n    std::cout << \"items: \" << total.items << '\\n';\n    std::cout << \"sum: \" << total.sum << '\\n';\n    std::cout << \"min: \" << total.min << '\\n';\n    std::cout << \"max: \" << total.max << '\\n';\n    std::cout << \"even: \" << total.even << '\\n';\n    return 0;\n}",
      solution: "#include <condition_variable>\n#include <cstddef>\n#include <deque>\n#include <iostream>\n#include <mutex>\n#include <thread>\n#include <vector>\n\nclass BoundedQueue {\npublic:\n    explicit BoundedQueue(std::size_t capacity) : capacity_(capacity) {}\n\n    void push(long long value) {\n        std::unique_lock<std::mutex> lock(mutex_);\n        not_full_.wait(lock, [this] {\n            return closed_ || queue_.size() < capacity_;\n        });\n        if (closed_) return;\n        queue_.push_back(value);\n        not_empty_.notify_one();\n    }\n\n    bool pop(long long& value) {\n        std::unique_lock<std::mutex> lock(mutex_);\n        not_empty_.wait(lock, [this] {\n            return closed_ || !queue_.empty();\n        });\n        if (queue_.empty()) return false;\n        value = queue_.front();\n        queue_.pop_front();\n        not_full_.notify_one();\n        return true;\n    }\n\n    void close() {\n        {\n            std::lock_guard<std::mutex> lock(mutex_);\n            closed_ = true;\n        }\n        not_empty_.notify_all();\n        not_full_.notify_all();\n    }\n\nprivate:\n    std::mutex mutex_;\n    std::condition_variable not_empty_;\n    std::condition_variable not_full_;\n    std::deque<long long> queue_;\n    std::size_t capacity_;\n    bool closed_ = false;\n};\n\nstruct Stats {\n    long long items = 0;\n    long long sum = 0;\n    long long min = 0;\n    long long max = 0;\n    long long even = 0;\n    bool seen = false;\n};\n\nvoid merge(Stats& into, const Stats& from) {\n    if (!from.seen) return;\n    into.items += from.items;\n    into.sum += from.sum;\n    into.even += from.even;\n    if (!into.seen) {\n        into.min = from.min;\n        into.max = from.max;\n        into.seen = true;\n        return;\n    }\n    if (from.min < into.min) into.min = from.min;\n    if (from.max > into.max) into.max = from.max;\n}\n\nint main() {\n    int capacity = 0;\n    int producers = 0;\n    int consumers = 0;\n    int per_producer = 0;\n    if (!(std::cin >> capacity >> producers >> consumers >> per_producer)) {\n        return 0;\n    }\n    if (capacity < 1) capacity = 1;\n    if (producers < 1) producers = 1;\n    if (consumers < 1) consumers = 1;\n    if (per_producer < 1) per_producer = 1;\n\n    BoundedQueue queue(static_cast<std::size_t>(capacity));\n    std::vector<Stats> consumer_stats(static_cast<std::size_t>(consumers));\n    std::vector<std::thread> consumer_threads;\n    std::vector<std::thread> producer_threads;\n\n    for (int c = 0; c < consumers; ++c) {\n        consumer_threads.emplace_back([&queue, &consumer_stats, c] {\n            Stats local;\n            long long value = 0;\n            while (queue.pop(value)) {\n                local.items += 1;\n                local.sum += value;\n                local.even += (value % 2 == 0) ? 1 : 0;\n                if (!local.seen) {\n                    local.min = value;\n                    local.max = value;\n                    local.seen = true;\n                } else {\n                    if (value < local.min) local.min = value;\n                    if (value > local.max) local.max = value;\n                }\n            }\n            consumer_stats[static_cast<std::size_t>(c)] = local;\n        });\n    }\n\n    for (int p = 0; p < producers; ++p) {\n        producer_threads.emplace_back([&queue, p, per_producer] {\n            for (int k = 0; k < per_producer; ++k) {\n                queue.push(static_cast<long long>(p) * 100 + k);\n            }\n        });\n    }\n\n    for (std::thread& thread : producer_threads) thread.join();\n    queue.close();\n    for (std::thread& thread : consumer_threads) thread.join();\n\n    Stats total;\n    for (const Stats& part : consumer_stats) merge(total, part);\n\n    std::cout << \"items: \" << total.items << '\\n';\n    std::cout << \"sum: \" << total.sum << '\\n';\n    std::cout << \"min: \" << total.min << '\\n';\n    std::cout << \"max: \" << total.max << '\\n';\n    std::cout << \"even: \" << total.even << '\\n';\n    return 0;\n}",
      hint: "push 与 pop 都把谓词写成 closed_ 或容量、非空条件，判断和修改在同一把锁内完成。关闭时先持锁置 closed_，解锁后两次 notify_all。主线程的顺序必须是 join 生产者、close、join 消费者，反过来会丢尾部数据。",
      success: "你已经能用一个队列把生产与消费解耦，并让关闭变成可判定的状态。下一节把锁拆掉：原子操作、CAS 与内存序。",
      tests: [
        {
          name: "单生产者单消费者",
          stdin: "1 1 1 4\n",
          expected: "items: 4\nsum: 6\nmin: 0\nmax: 3\neven: 2\n"
        },
        {
          name: "两个生产者与两个消费者",
          stdin: "2 2 2 3\n",
          expected: "items: 6\nsum: 306\nmin: 0\nmax: 102\neven: 4\n"
        },
        {
          name: "容量刚好容纳一轮",
          stdin: "3 1 1 5\n",
          expected: "items: 5\nsum: 10\nmin: 0\nmax: 4\neven: 3\n"
        },
        {
          name: "综合：十六个元素与四个消费者",
          stdin: "2 3 3 6\n",
          expected: "items: 18\nsum: 1845\nmin: 0\nmax: 205\neven: 9\n"
        },
        {
          name: "综合：容量为一的高压排队",
          stdin: "1 2 4 8\n",
          expected: "items: 16\nsum: 856\nmin: 0\nmax: 107\neven: 8\n"
        }
      ]
    },
    quiz: [
      {
        q: "为什么条件变量的等待必须写成 wait(lock, 谓词)，而不能只用一个 if 包住裸 wait？",
        options: [
          "因为 wait 可能虚假唤醒，且唤醒后条件可能被其他线程改掉，必须持锁重新检查",
          "因为谓词版本会自动降低锁的竞争",
          "因为裸 wait 不会释放互斥量",
          "因为 notify_all 只对带谓词的等待生效"
        ],
        answer: 0,
        explanation: "两个原因叠加：一是虚假唤醒允许 wait 在没有通知时返回；二是即使通知真实有效，被唤醒的线程也要重新抢锁，期间条件可能已被别的线程改变。wait(lock, pred) 在持锁状态下循环判断，两个问题一起解决。裸 wait 同样会释放锁，notify_all 也不区分等待形式。"
      },
      {
        q: "有界队列关闭后，消费者的退出条件应该是什么？",
        options: [
          "只要 closed 为真就立刻退出",
          "closed 为真且队列为空，先把剩余元素排空",
          "队列为空就退出，与 closed 无关",
          "累计处理数量达到生产者声明的总数"
        ],
        answer: 1,
        explanation: "只判断 closed 会丢掉关闭瞬间还在队列里的元素；只判断空队列则生产者在关闭前仍可能继续生产，消费者会提前退出。两个条件在同一把锁下读取，关闭时用 notify_all 叫醒所有消费者重新判断。用总数退出也行，但需要额外的计数一致性保证，不如状态判断直接。"
      }
    ],
    interview: [
      {
        q: "条件变量为什么会丢失通知？请描述一个具体的丢失场景和修法。",
        a: "丢失通知的本质是通知不计数：没有线程在等待时，notify 不留下任何痕迹。只要谓词完全由同一把互斥量保护，标准的 condition_variable 已经在 wait 里原子地完成了释放锁与进入等待，不存在检查与睡眠之间的窗口；真正会丢通知的是保护不完整。常见写法是队列用一把锁，表示是否有数据的标志却用 atomic 或普通 bool 在锁外判断：消费者看到标志为假，生产者随即写数据并 notify，此时消费者还没睡下，通知落空，消费者接着基于已经过期的判断进入等待，直到下一个元素才被唤醒，如果那正是最后一个元素就永久阻塞。另一种错误是修改共享状态时不持锁就 notify，编译器与 CPU 都可能重排，等待方看到旧值后继续睡。修法只有一条：所有影响谓词的写都放在同一把锁内，等待统一写成 wait(lock, pred)，让谓词与睡眠在同一个临界区里完成。"
      },
      {
        q: "有界队列的生产者和消费者该如何设计锁与条件变量，才能既正确又不过度串行？",
        a: "用一把互斥量保护队列与 closed 标志，两个条件变量分别表达非空与非满，因为两个谓词依赖同一份 size。push 在满时等 not_full，入队后 notify_one 叫醒消费者；pop 在空时等 not_empty，出队后 notify_one 叫醒生产者；close 在锁内置位，解锁后对两个条件变量都 notify_all。临界区里只做数据搬运，统计、回调、日志都放到锁外，否则整条队列被串行化。需要进一步提高吞吐时可以换分片队列或无锁环形缓冲，但先测量锁竞争比例，多数端侧流水线的瓶颈不在队列本身。最后，退出条件必须是 closed 且空，否则关闭时会丢尾部数据。"
      }
    ]
  },
  {
    id: "native-atomic",
    trackId: "android",
    module: "Native 工程化",
    chapter: "扩展 12 / 原子操作",
    title: "原子操作：fetch_add、CAS 与内存序",
    subtitle: "原子性只保证不撕裂，可见性与顺序要靠内存序。",
    difficulty: 3,
    minutes: 26,
    tags: [
      "atomic",
      "CAS",
      "memory_order",
      "false sharing",
      "lock-free"
    ],
    objectives: [
      "区分原子性、可见性与顺序，并为每种需求选出合适的内存序",
      "用 compare_exchange_weak 循环实现无锁最大值更新，并正确处理 expected",
      "识别 false sharing 与 ABA 这两类看似正确、实则昂贵或错误的写法"
    ],
    concepts: [
      {
        type: "p",
        text: "多个线程同时读写同一个普通变量，只要其中一个写，就是数据竞争，行为未定义。std::atomic 提供两件事：操作不可分割（不会读到写了一半的值），以及可选的内存序约束（别的线程能看到什么顺序）。它不自动提供互斥，也不保护多个变量之间的一致性，这两点是最常见的误解。"
      },
      {
        type: "code",
        title: "最弱但足够用的计数器",
        code: "std::atomic<long long> total{0};\n\nvoid add(long long value) {\n    // 只要求最终数值正确，不要求与其他内存操作排序\n    total.fetch_add(value, std::memory_order_relaxed);\n}"
      },
      {
        type: "h",
        text: "CAS 循环：expected 是输入也是输出"
      },
      {
        type: "code",
        title: "用 compare_exchange_weak 更新最大值",
        code: "std::atomic<int> peak{0};\n\nvoid observe(int value) {\n    int expected = peak.load(std::memory_order_relaxed);\n    while (value > expected &&\n           !peak.compare_exchange_weak(expected, value,\n                                       std::memory_order_acq_rel,\n                                       std::memory_order_relaxed)) {\n        // 失败时 expected 已被写回当前值，下一轮直接继续比较\n    }\n}"
      },
      {
        type: "p",
        text: "compare_exchange 比较的是值与 expected 是否相等，相等就写入新值并返回 true，不等就把当前值写进 expected 并返回 false。也就是说 expected 既是输入也是输出，循环里不能每轮手工把它重置成旧值，否则会一直失败。weak 版本允许伪失败，在循环里完全等价且通常更快；strong 适合只尝试一次的场景。"
      },
      {
        type: "table",
        headers: [
          "内存序",
          "保证",
          "典型用途"
        ],
        rows: [
          [
            "relaxed",
            "仅原子性与同一变量的修改顺序",
            "独立计数器、状态位、统计量"
          ],
          [
            "acquire",
            "读之后的访存不能提到读之前",
            "消费者检查标志后读取数据"
          ],
          [
            "release",
            "写之前的访存不能落到写之后",
            "生产者写好数据再发布标志"
          ],
          [
            "acq_rel",
            "同时具备 acquire 与 release",
            "读改写操作，如 CAS、自旋锁解锁前"
          ],
          [
            "seq_cst",
            "在 acquire 与 release 之上再加单一全序",
            "需要全局顺序、推理成本优先的代码"
          ],
          [
            "consume",
            "依赖链上的可见性，实际很少用",
            "标准不推荐，编译器普遍按 acquire 处理"
          ]
        ]
      },
      {
        type: "p",
        text: "relaxed 只保证对同一个原子对象的修改有一个所有线程都同意的顺序，并且读写不会撕裂，不建立任何跨对象的先行关系。用它保护指针或缓冲区就是数据竞争：读者可能先看到指针非空，再看到缓冲区还是旧值。发布数据的标准写法是写方先填好数据，再用 release 写标志；读方用 acquire 读标志，成功后才访问数据，这一对操作建立了 happens-before。"
      },
      {
        type: "code",
        title: "release 发布与 acquire 订阅",
        code: "std::atomic<bool> ready{false};\nint payload = 0;\n\n// 线程 A\npayload = 42;\nready.store(true, std::memory_order_release);\n\n// 线程 B\nwhile (!ready.load(std::memory_order_acquire)) { }\n// 此处 payload 一定等于 42\nif (payload != 42) std::abort();"
      },
      {
        type: "callout",
        tone: "warn",
        title: "relaxed 不是更快的安全选择",
        text: "把标志位写成 relaxed，再在另一边用 relaxed 轮询，代码能跑通很多次：x86 的 TSO 模型会掩盖大部分重排，arm64 在低竞争时也常常碰巧正确。但编译器和 CPU 都有权重排，arm64 的弱内存模型在高压或换设备后就会暴露问题。ThreadSanitizer 能报出数据竞争，却不一定覆盖原子操作之间的顺序错误，所以这类缺陷只能靠设计阶段把顺序写对。"
      },
      {
        type: "p",
        text: "false sharing 是原子计数最常见的性能陷阱：两个线程各自 fetch_add 的变量如果落在同一条缓存行，缓存行会在核心之间反复弹跳，每次写都要走一致性协议。现象是线程越多越慢，而热度全在缓存一致性流量上。修法是把热点变量按缓存行对齐，或让每个线程在自己的槽位累加，最后再合并。"
      },
      {
        type: "code",
        title: "分片计数避免同一条缓存行",
        code: "struct alignas(64) PaddedCounter {\n    std::atomic<long long> value{0};\n    char padding[64 - sizeof(std::atomic<long long>)];\n};\n\nPaddedCounter shards[8];\n\nvoid add(std::size_t shard, long long value) {\n    shards[shard].value.fetch_add(value, std::memory_order_relaxed);\n}"
      },
      {
        type: "p",
        text: "原子操作不能替代锁，因为锁保护的是不变量而不是单个变量。队列的 size 与 head、tail 之间的关系，引用计数与对象存活之间的关系，都需要多个变量一起变化；把它们拆成几个原子变量，读者可能看到只更新了一半的状态。无锁结构真正困难的地方就在这里：要么把状态压进一个机器字，要么用版本号、hazard pointer 之类的手段证明中间态安全。"
      },
      {
        type: "p",
        text: "ABA 是 CAS 的经典陷阱：一个值从 A 变成 B 又改回 A，CAS 只比较值，看不出中间发生过变化。在无锁栈里表现为弹出的节点已被别的线程释放又复用，接着访问就是悬垂指针。常见解法是给指针配一个版本号做双字 CAS，或者用 hazard pointer、引用计数延迟回收。只要结构里存在释放与复用，单靠裸 CAS 就不够。"
      },
      {
        type: "callout",
        tone: "tip",
        title: "先量再上无锁",
        text: "绝大多数场景下 mutex 已经足够快，未竞争时只是一次原子加，竞争时内核帮你排队。无锁实现只在热点明确、临界区极短、且有可测收益时才值得写。另外记得检查 is_lock_free：在 32 位 armv7 上，std::atomic<long long> 可能靠内部锁实现，代价比想象中大得多。"
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "追问：seq_cst 与 acq_rel 到底差在哪"
      },
      {
        type: "p",
        text: "acquire 与 release 是成对起作用的：release 写与读到该值的 acquire 读会建立一条先行关系，但 acq_rel 本身不承诺不同变量之间的全局顺序。seq_cst 在所有 seq_cst 操作之上再加一个所有线程都同意的单一全序，因此 Dekker 式的互相检查不会同时失败。代价在弱内存模型机器上更明显：arm64 需要额外的屏障指令，x86 的 TSO 模型下 acquire 与 release 几乎免费，seq_cst 的写仍要付出代价。选择原则是先用最弱的、能证明正确的序；如果推理成本超过性能收益，直接用默认的 seq_cst，别用 relaxed 赌运气。"
      },
      {
        type: "code",
        title: "用 atomic_flag 写一个自旋锁",
        code: "class SpinLock {\npublic:\n    void lock() {\n        while (flag_.test_and_set(std::memory_order_acquire)) {\n            // 自旋；真实实现这里会插入 pause 或 yield\n        }\n    }\n\n    void unlock() {\n        flag_.store(false, std::memory_order_release);\n    }\n\nprivate:\n    std::atomic_flag flag_ = ATOMIC_FLAG_INIT;\n};"
      }
    ],
    exercise: {
      title: "无锁统计：fetch_add 与 CAS 上界",
      brief: "多个线程各自处理一批编号，把值累加进原子总量、统计偶数个数，并用 CAS 循环维护全局最大值。输出只取决于输入，与线程调度无关。",
      requirements: [
        "读入线程数 T 与每线程处理的数量 I",
        "线程 t 处理编号 t*I+i，值取 (id*37)%101，编号与值都用 64 位中间量计算",
        "total 用 fetch_add 加 relaxed 内存序累加",
        "even 用 fetch_add 加 relaxed 内存序统计偶数值个数",
        "peak 用 compare_exchange_weak 循环更新，成功序为 acq_rel，失败序为 relaxed",
        "join 全部线程后输出 total、peak、even 三行"
      ],
      starter: "#include <atomic>\n#include <iostream>\n#include <thread>\n#include <vector>\n\nlong long value_of(long long thread_index, long long item_index, int rounds) {\n    const long long id = thread_index * rounds + item_index;\n    return (id * 37) % 101;\n}\n\nint main() {\n    int threads = 0;\n    int rounds = 0;\n    if (!(std::cin >> threads >> rounds)) return 0;\n    if (threads < 1) threads = 1;\n    if (rounds < 1) rounds = 1;\n\n    // TODO: 为每个线程启动 worker，用 fetch_add 统计 total 与 even，\n    // 用 compare_exchange_weak 循环更新 peak\n    std::atomic<long long> total{0};\n    std::atomic<long long> even{0};\n    std::atomic<int> peak{0};\n\n    for (int t = 0; t < threads; ++t) {\n        for (int i = 0; i < rounds; ++i) {\n            const long long value = value_of(t, i, rounds);\n            total.fetch_add(value, std::memory_order_relaxed);\n            if (value % 2 == 0) {\n                even.fetch_add(1, std::memory_order_relaxed);\n            }\n            if (value > peak.load(std::memory_order_relaxed)) {\n                peak.store(static_cast<int>(value), std::memory_order_relaxed);\n            }\n        }\n    }\n\n    std::cout << \"total: \" << total.load(std::memory_order_relaxed) << '\\n';\n    std::cout << \"peak: \" << peak.load(std::memory_order_acquire) << '\\n';\n    std::cout << \"even: \" << even.load(std::memory_order_relaxed) << '\\n';\n    return 0;\n}",
      solution: "#include <atomic>\n#include <cstddef>\n#include <iostream>\n#include <thread>\n#include <vector>\n\nint main() {\n    int threads = 0;\n    int rounds = 0;\n    if (!(std::cin >> threads >> rounds)) return 0;\n    if (threads < 1) threads = 1;\n    if (rounds < 1) rounds = 1;\n\n    std::atomic<long long> total{0};\n    std::atomic<long long> even{0};\n    std::atomic<int> peak{0};\n\n    std::vector<std::thread> workers;\n    workers.reserve(static_cast<std::size_t>(threads));\n    for (int t = 0; t < threads; ++t) {\n        workers.emplace_back([&total, &even, &peak, t, rounds] {\n            for (int i = 0; i < rounds; ++i) {\n                const long long id = static_cast<long long>(t) * rounds + i;\n                const int value = static_cast<int>((id * 37) % 101);\n                total.fetch_add(value, std::memory_order_relaxed);\n                if (value % 2 == 0) {\n                    even.fetch_add(1, std::memory_order_relaxed);\n                }\n                int expected = peak.load(std::memory_order_relaxed);\n                while (value > expected &&\n                       !peak.compare_exchange_weak(\n                           expected, value, std::memory_order_acq_rel,\n                           std::memory_order_relaxed)) {\n                }\n            }\n        });\n    }\n\n    for (std::thread& worker : workers) worker.join();\n\n    std::cout << \"total: \" << total.load(std::memory_order_relaxed) << '\\n';\n    std::cout << \"peak: \" << peak.load(std::memory_order_acquire) << '\\n';\n    std::cout << \"even: \" << even.load(std::memory_order_relaxed) << '\\n';\n    return 0;\n}",
      hint: "每个线程只在自己的区间里循环，值由编号唯一确定，因此总量与峰值与谁先跑无关。peak 的循环里不要重置 expected，CAS 失败时它已经变成当前值。最后 join 再读，读 peak 用 acquire 与成功写入的 acq_rel 配对。",
      success: "你已经能用原子操作表达三种不同的同步需求：纯计数、条件更新与发布订阅。线程、队列、原子这三块拼起来，就是端侧 native 并发的骨架。",
      tests: [
        {
          name: "单线程基础统计",
          stdin: "1 5\n",
          expected: "total: 168\npeak: 74\neven: 3\n"
        },
        {
          name: "两个线程的值分布",
          stdin: "2 4\n",
          expected: "total: 329\npeak: 84\neven: 5\n"
        },
        {
          name: "线程多而任务少",
          stdin: "4 1\n",
          expected: "total: 121\npeak: 74\neven: 3\n"
        },
        {
          name: "综合：三线程与六个编号",
          stdin: "3 6\n",
          expected: "total: 813\npeak: 94\neven: 9\n"
        },
        {
          name: "综合：八线程共享峰值竞争",
          stdin: "8 3\n",
          expected: "total: 1122\npeak: 97\neven: 12\n"
        }
      ]
    },
    quiz: [
      {
        q: "compare_exchange_weak 循环失败后，expected 的正确处理方式是什么？",
        options: [
          "每轮都把 expected 重置成第一次读到的旧值",
          "不再修改 expected，它已被写回当前值，下一轮直接继续比较",
          "把 expected 清零后重新 load 一次",
          "改用 strong 版本就能省略 expected 的更新"
        ],
        answer: 1,
        explanation: "compare_exchange 失败时会把原子对象的当前值写进 expected，这正是下一轮比较所需的基准。手动重置回旧值会让循环永远失败；strong 版本同样会写回 expected，只是不允许伪失败，不能替代这个语义。清零再 load 只是多了一次无谓操作，还会引入新的竞争窗口。"
      },
      {
        q: "对独立计数器使用 memory_order_relaxed，能保证什么、不能保证什么？",
        options: [
          "保证同一原子对象的操作不可分割且有一致修改顺序，不保证与其他变量的先后关系",
          "保证所有线程看到相同的全局操作顺序，不保证原子性",
          "保证读操作一定能看到最新值，不保证写操作不撕裂",
          "保证跨线程的发布订阅成立，不保证性能"
        ],
        answer: 0,
        explanation: "relaxed 只提供原子性与对同一对象所有修改的顺序一致性，不建立跨对象的 happens-before，也不保证读到最新值。它不能用来发布数据：读者可能先看到标志却看到旧缓冲区。发布订阅需要 release 与 acquire 配对，全局顺序需要 seq_cst，而原子性本来就是 atomic 的基本承诺。"
      }
    ],
    interview: [
      {
        q: "无锁编程里 ABA 问题是怎么产生的？有哪些可行的规避手段？",
        a: "CAS 只比较当前值是否等于预期值，不关心中间是否变过。线程甲读到栈顶 A 并准备 CAS，在此期间线程乙弹出 A、释放 A、又压回一个地址相同的节点，甲醒来发现栈顶仍是 A，CAS 成功，但它以为的 next 指针可能来自已经释放的内存，接着访问就是 use-after-free 或数据错乱。规避手段有三类：给指针配版本号组成双字，用双字 CAS 让 ABA 变成版本不同的失败；用 hazard pointer 或 epoch 回收，保证被观察的节点在观察期间不会被释放；用引用计数并配合内存序，确保节点在最后一个引用消失前存活。选择取决于读写比例与回收成本，单纯把 CAS 换成 strong 或加 seq_cst 都不能解决 ABA。"
      },
      {
        q: "两个原子计数器为什么可能越并发越慢？你会怎么定位和修复？",
        a: "如果两个计数器落在同一条缓存行，每个核的写都要独占该行，缓存行在核间来回迁移，性能被一致性流量吃掉，这就是 false sharing。症状是线程数上升而吞吐下降，CPU 利用率不低但有效工作很少，perf 里可见大量缓存未命中与一致性事件。修法是按缓存行对齐热点变量，或者让每个线程写自己的槽位，最后统一合并；读取端也尽量只读，不要在循环里反复写共享标志。定位时先看变量地址是否落在同一 64 字节区间，再用 perf c2c 这类缓存一致性分析工具或硬件计数器确认弹跳；Android 上可以用 simpleperf 看缓存未命中与跨核迁移的线索。注意不同平台缓存行大小不同，arm64 上常用 64，部分实现为 128，对齐值取大不取小。"
      }
    ]
  }
];
