// Native Lab · 现代 C++ 扩建 K 卷
// 错误与系统接口补完：原子内存序、线程池、文件系统错误三个主题。
// 全部为纯 C++20 stdin/stdout 实验，五组自动测试，后两组为综合测试。

export const MODERN_LAB_PLUS2_K_LESSONS = [
  {
    id: "atomic-memory-order",
    trackId: "modern",
    module: "错误与系统接口",
    order: 0,
    chapter: "M16 / 原子与内存序",
    title: "原子操作与内存序：把可见性写进协议",
    subtitle: "atomic 只保证单个操作不可分割；跨线程的先后关系要靠 acquire/release 建立。",
    difficulty: 3,
    minutes: 36,
    tags: ["atomic", "memory_order", "acquire", "release", "happens-before", "无锁"],
    objectives: [
      "说清 relaxed、acquire、release、acq_rel 与 seq_cst 各自建立什么关系",
      "用 release/acquire 发布一批记录，并证明消费者看到的数据完整",
      "识别只把变量改成 atomic、却仍然存在数据竞争或顺序错误的代码",
    ],
    concepts: [
      {
        type: "p",
        text: "std::atomic 解决的是「单个对象的读改写不可分割」，不是「这段代码整体安全」。两个线程同时写同一个普通 int 是数据竞争，程序行为未定义；把其中一个换成 atomic 只消除了那一次访问的竞争。如果还有别的字段参与同一份逻辑状态，就必须另外建立顺序关系。内存序讨论的正是：一个线程的写，什么时候、以什么顺序对另一个线程可见。",
      },
      {
        type: "table",
        headers: ["memory_order", "建立的保证", "典型用途"],
        rows: [
          ["relaxed", "只保证该原子操作不可分割，不建立跨线程顺序", "统计计数、序号预留"],
          ["acquire", "之后的读写不能重排到该 load 之前", "消费者读取发布标志"],
          ["release", "之前的读写不能重排到该 store 之后", "生产者发布数据"],
          ["acq_rel", "同时具备 acquire 与 release 语义", "CAS、引用计数递减"],
          ["seq_cst", "在 acquire/release 之上再加单一全局总序", "默认选择、需要全局顺序时"],
        ],
      },
      { type: "h", text: "happens-before 不是墙上时间" },
      {
        type: "p",
        text: "release store 与 acquire load 配成一对时，如果 acquire 读到了 release 写入的值，或者读到同一原子对象更晚的值，那么 release 之前的所有写，在 acquire 之后都可见。这是一扇单向门：生产者能保证消费者看到完整数据，消费者不能反过来把自己的写推给生产者，除非另有一次反向的 release/acquire。relaxed 操作完全不建立这扇门，所以「先写数据再 relaxed.store(ready)」仍然可能让消费者先看到 ready。",
      },
      {
        type: "code",
        title: "最小可用的发布 / 订阅",
        code: `#include <atomic>
#include <thread>

std::atomic<bool> ready{false};
int payload = 0;

// 生产者线程
payload = 42;
ready.store(true, std::memory_order_release);

// 消费者线程
while (!ready.load(std::memory_order_acquire)) {
    std::this_thread::yield();
}
const int value = payload;   // 一定看到 42`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "atomic 不是一把锁",
        text: "给每个字段都加 atomic 并不能让一组更新变成事务。两个 atomic 变量之间的中间状态仍然可能被观察到；如果业务要求「要么都改，要么都不改」，应该用 mutex 保护整个临界区，或者把多个字段压进一个可以用 CAS 替换的结构。原子性只管单步，组合要靠协议。",
      },
      { type: "h", text: "读改写与 acq_rel" },
      {
        type: "p",
        text: "fetch_add、exchange、compare_exchange 都是读改写操作，它们把「读旧值」和「写新值」合成一个不可分割的动作。CAS 在失败时会把期望值更新为当前值，因此循环里要用同一个 expected 变量反复尝试。对引用计数递减这类既要读又要写的操作，acq_rel 很常见：acquire 保证看到对象内容，release 保证析构前的写不会被重排到计数归零之后。",
      },
      {
        type: "code",
        title: "用 compare_exchange 更新峰值",
        code: `#include <atomic>

std::atomic<int> peak{0};

void observe(int value) {
    int current = peak.load(std::memory_order_relaxed);
    while (value > current &&
           !peak.compare_exchange_weak(current, value,
                                       std::memory_order_relaxed)) {
        // 失败时 current 已被更新为最新值，直接重试
    }
}`,
      },
      {
        type: "table",
        headers: ["模式", "同步方式", "关键点"],
        rows: [
          ["发布标志", "release store / acquire load", "数据写在 release 之前"],
          ["引用计数", "fetch_add(relaxed) / fetch_sub(acq_rel)", "归零后不再访问对象"],
          ["序列号", "读前后两次 acquire，写用 release", "检测中间是否被改写"],
          ["单生产者单消费者队列", "head/tail 的 acquire/release", "索引与容量分离"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先 seq_cst，再证明",
        text: "默认用 seq_cst 是最安全的起点：它最容易推理，也最容易在评审中解释。只有在性能剖析证明内存序是瓶颈，并且能用明确的 happens-before 论证替换后的正确性时，才把单个操作放宽到 acquire/release 或 relaxed。不要因为「看起来更快」就把整段代码改成 relaxed。",
      },
      {
        type: "list",
        items: [
          "普通变量被多个线程访问时，必须由 mutex 或 release/acquire 建立顺序，不能只靠一个 atomic 标志。",
          "生产者先写数据，再 release 发布；消费者先 acquire 读取标志，再读数据。",
          "relaxed 只用于统计、序号预留等不参与同步的计数。",
          "CAS 循环用 compare_exchange_weak，失败后让 expected 带着最新值重试。",
          "需要全局总序或难以证明时，保留 seq_cst。",
          "用 ThreadSanitizer 和压力测试验证，而不是靠一次运行。",
        ],
      },
      {
        type: "p",
        text: "seq_cst 在 acquire/release 之上增加所有 seq_cst 操作之间的单一总序，因此两个线程对多个 seq_cst 变量的观察不会出现互相矛盾的顺序。std::atomic_thread_fence 则把顺序约束从某个具体原子操作上分离出来：release fence 之后的 relaxed store 也能与 acquire load 配对，acquire fence 之前的 relaxed load 也能承接 release store。fence 更难推理，通常只在实现无锁数据结构、需要把多个原子访问打包成一个阶段时使用。",
      },
    ],
    exercise: {
      title: "用 release/acquire 发布记录流",
      brief:
        "生产者线程逐条写入记录，并用 release 发布序号；消费者用 acquire 等待并校验顺序。最后输出消费数量、总和、最大值、首尾值与顺序检查结果。",
      requirements: [
        "输入第一行是记录数 n，第二行是 n 个整数；n 可以为 0",
        "生产者写入 records[i] 后，用 memory_order_release 发布 i + 1",
        "消费者用 memory_order_acquire 读取序号，未见到的位置用 yield 等待",
        "用 relaxed 原子计数统计生产条数，但跨线程同步只依赖 published",
        "输出 consumed、sum、max、first、last、ordered、produced 七行",
        "空输入时统计值输出 0，ordered 输出 yes",
      ],
      starter: `#include <atomic>
#include <cstddef>
#include <iostream>
#include <thread>
#include <vector>

struct Record {
    long long index = 0;
    long long value = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> input(static_cast<std::size_t>(n));
    for (long long& value : input) std::cin >> value;

    std::vector<Record> records(input.size());
    std::atomic<std::size_t> published{0};
    std::atomic<std::size_t> produced{0};

    std::thread producer([&] {
        for (std::size_t i = 0; i < input.size(); ++i) {
            records[i] = Record{static_cast<long long>(i), input[i]};
            // TODO: 用 release 发布 i + 1，再累加 relaxed 计数
            produced.fetch_add(1, std::memory_order_relaxed);
        }
    });

    long long sum = 0;
    long long max_value = 0;
    long long first = 0;
    long long last = 0;
    bool has_value = false;
    bool ordered = true;
    std::size_t consumed = 0;

    for (std::size_t i = 0; i < input.size(); ++i) {
        // TODO: 用 acquire 等待 published 超过 i
        const Record& record = records[i];
        if (record.index != static_cast<long long>(i)) ordered = false;
        if (!has_value) {
            first = record.value;
            max_value = record.value;
            has_value = true;
        } else if (record.value > max_value) {
            max_value = record.value;
        }
        sum += record.value;
        last = record.value;
        ++consumed;
    }

    producer.join();
    const std::size_t seen = produced.load(std::memory_order_relaxed);

    std::cout << "consumed: " << consumed << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "max: " << (has_value ? max_value : 0) << '\\n';
    std::cout << "first: " << (has_value ? first : 0) << '\\n';
    std::cout << "last: " << (has_value ? last : 0) << '\\n';
    std::cout << "ordered: " << (ordered ? "yes" : "no") << '\\n';
    std::cout << "produced: " << seen << '\\n';
    return 0;
}`,
      solution: `#include <atomic>
#include <cstddef>
#include <iostream>
#include <thread>
#include <vector>

struct Record {
    long long index = 0;
    long long value = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> input(static_cast<std::size_t>(n));
    for (long long& value : input) std::cin >> value;

    std::vector<Record> records(input.size());
    std::atomic<std::size_t> published{0};
    std::atomic<std::size_t> produced{0};

    std::thread producer([&] {
        for (std::size_t i = 0; i < input.size(); ++i) {
            records[i] = Record{static_cast<long long>(i), input[i]};
            published.store(i + 1, std::memory_order_release);
            produced.fetch_add(1, std::memory_order_relaxed);
        }
    });

    long long sum = 0;
    long long max_value = 0;
    long long first = 0;
    long long last = 0;
    bool has_value = false;
    bool ordered = true;
    std::size_t consumed = 0;

    for (std::size_t i = 0; i < input.size(); ++i) {
        while (published.load(std::memory_order_acquire) <= i) {
            std::this_thread::yield();
        }
        const Record& record = records[i];
        if (record.index != static_cast<long long>(i)) ordered = false;
        if (!has_value) {
            first = record.value;
            max_value = record.value;
            has_value = true;
        } else if (record.value > max_value) {
            max_value = record.value;
        }
        sum += record.value;
        last = record.value;
        ++consumed;
    }

    producer.join();
    const std::size_t seen = produced.load(std::memory_order_relaxed);

    std::cout << "consumed: " << consumed << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "max: " << (has_value ? max_value : 0) << '\\n';
    std::cout << "first: " << (has_value ? first : 0) << '\\n';
    std::cout << "last: " << (has_value ? last : 0) << '\\n';
    std::cout << "ordered: " << (ordered ? "yes" : "no") << '\\n';
    std::cout << "produced: " << seen << '\\n';
    return 0;
}`,
      hint:
        "生产者的顺序必须是「写 records[i] -> release store i + 1 -> relaxed 计数」，消费者则先 acquire 读 published，再读 records[i]。等待用 while 而不是 if，因为序号可能还没到。produced 只用于统计，不能拿它替代 published 做同步。",
      success:
        "你用一个 release/acquire 对把「数据已写好」这件事发布了出去。原子操作本身不创造顺序，配对的 release 与 acquire 才创造。",
      tests: [
        {
          name: "单生产者顺序发布",
          stdin: "5\n3 -1 7 0 4\n",
          expected:
            "consumed: 5\nsum: 13\nmax: 7\nfirst: 3\nlast: 4\nordered: yes\nproduced: 5\n",
        },
        {
          name: "单条负值",
          stdin: "1\n-42\n",
          expected:
            "consumed: 1\nsum: -42\nmax: -42\nfirst: -42\nlast: -42\nordered: yes\nproduced: 1\n",
        },
        {
          name: "空输入",
          stdin: "0\n\n",
          expected:
            "consumed: 0\nsum: 0\nmax: 0\nfirst: 0\nlast: 0\nordered: yes\nproduced: 0\n",
        },
        {
          name: "综合：正负交替与极值",
          stdin:
            "8\n1000000000 -1000000000 500000000 -500000000 2147483647 -2147483648 1 -1\n",
          expected:
            "consumed: 8\nsum: -1\nmax: 2147483647\nfirst: 1000000000\nlast: -1\nordered: yes\nproduced: 8\n",
        },
        {
          name: "综合：重复值保持顺序",
          stdin: "12\n7 3 7 3 1 9 1 9 5 5 -2 -2\n",
          expected:
            "consumed: 12\nsum: 46\nmax: 9\nfirst: 7\nlast: -2\nordered: yes\nproduced: 12\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "为什么测试里仍然要 join" },
      {
        type: "p",
        text: "并发测试最容易犯的错是「主线程读完了就返回」，此时生产者线程可能还在写 vector，析构函数与线程竞争，程序崩溃或读到半成品。join 不只是回收线程，它同时建立一次 happens-before：join 返回后，线程里的所有写都对调用者可见。因此即使消费者已经通过 acquire 读到了全部记录，也必须在退出前 join，否则对象生命周期本身就没有结束。",
      },
      {
        type: "code",
        title: "fence 版本的发布",
        code: `std::atomic<bool> ready{false};
int payload = 0;

// 生产者
payload = 42;
std::atomic_thread_fence(std::memory_order_release);
ready.store(true, std::memory_order_relaxed);

// 消费者
while (!ready.load(std::memory_order_relaxed)) {
    std::this_thread::yield();
}
std::atomic_thread_fence(std::memory_order_acquire);
const int value = payload;`,
      },
    ],
    quiz: [
      {
        q: "下面哪种写法能保证消费者读到 ready 为 true 后，看到 payload 的完整写入？",
        options: [
          "payload = 42; ready.store(true, relaxed); 消费者 ready.load(relaxed)",
          "payload = 42; ready.store(true, release); 消费者 ready.load(acquire)",
          "ready.store(true, acquire); 消费者 ready.load(release)",
          "把 payload 声明成 volatile，其余操作全部用 relaxed",
        ],
        answer: 1,
        explanation:
          "release 保证 payload 的写在 ready 的 store 之前完成，acquire 保证后续读不会重排到 load 之前，两者配对才建立 happens-before。relaxed 不建立顺序，volatile 也不是线程同步工具。",
      },
      {
        q: "relaxed 的 fetch_add 能保证什么？",
        options: [
          "保证其它线程立刻看到新值",
          "只保证这次读改写不可分割，不建立跨线程顺序",
          "保证之前的普通写对其它线程可见",
          "保证所有线程看到完全一致的操作总序",
        ],
        answer: 1,
        explanation:
          "relaxed 只保证原子性与该原子对象的修改顺序，不提供跨线程的可见性或重排约束。需要发布数据时必须使用 release/acquire 或 seq_cst。",
      },
    ],
    interview: [
      {
        q: "请解释 acquire/release 语义，并说明为什么很多项目仍然默认使用 seq_cst。",
        a: "release store 保证它之前的所有读写不会被重排到该 store 之后，acquire load 保证它之后的所有读写不会被重排到该 load 之前。当 acquire 读到了 release 写入的值或同一原子对象更晚的值时，release 之前的所有写对 acquire 之后的代码可见。seq_cst 在此基础上为所有 seq_cst 操作建立单一全局总序，推理最简单，也最不容易在评审中漏掉某个方向。放宽内存序需要同时证明正确性和收益，而大多数业务代码的瓶颈并不在原子操作上，所以默认 seq_cst 是合理的工程选择。",
      },
      {
        q: "什么时候用原子操作，什么时候必须用 mutex？",
        a: "原子操作适合单个变量的读改写、计数、标志位和已经设计好的无锁数据结构，例如引用计数、序号发布、单生产者单消费者队列。只要需要同时保护多个字段、需要阻塞等待、或者临界区里会调用可能抛异常或再次加锁的代码，就应该用 mutex。atomic 不能把多条语句变成事务，也不能替代条件变量。判断标准不是「哪个更快」，而是「需要保护的是一步操作还是一段不变量」。",
      },
    ],
  },
  {
    id: "thread-pool",
    trackId: "modern",
    module: "错误与系统接口",
    order: 0,
    chapter: "M17 / 线程池",
    title: "线程池：固定工人与任务队列",
    subtitle: "把线程创建成本摊平，把任务生命周期交给队列和关闭协议。",
    difficulty: 3,
    minutes: 38,
    tags: ["thread-pool", "task-queue", "condition_variable", "shutdown", "future"],
    objectives: [
      "实现固定线程数的任务队列与 worker 循环",
      "用条件变量与关闭标志写出不丢任务、不忙等的退出协议",
      "识别线程池在异常传播、任务顺序与负载不均上的边界",
    ],
    concepts: [
      {
        type: "p",
        text: "每来一个任务就创建一个 std::thread，在任务短、并发高时会被创建与销毁的成本淹没：内核要分配栈、注册调度实体，线程数还会随负载无限增长。线程池把线程数量固定下来，让 worker 循环从共享队列取任务，任务提交与执行因此解耦。池的大小、队列是否有界、关闭时是否排空，决定了它是稳定的基础设施还是一颗定时炸弹。",
      },
      {
        type: "table",
        headers: ["部件", "作用", "常见错误"],
        rows: [
          ["任务队列", "存放待执行任务", "无界队列导致内存膨胀"],
          ["mutex", "保护队列与状态", "持锁执行任务"],
          ["condition_variable", "队列空时睡眠、提交时唤醒", "用 if 代替谓词"],
          ["worker 线程", "循环取任务并执行", "忘记处理关闭"],
          ["关闭标志", "让 worker 在排空后退出", "先 join 后置标志"],
        ],
      },
      { type: "h", text: "worker 循环只有三件事" },
      {
        type: "code",
        title: "等待、取任务、在锁外执行",
        code: `void workerLoop() {
    while (true) {
        std::size_t index = 0;
        {
            std::unique_lock<std::mutex> lock(mutex_);
            cv_.wait(lock, [this] {
                return stopping_ || !tasks_.empty();
            });
            if (tasks_.empty()) {
                if (stopping_) return;
                continue;
            }
            index = tasks_.front();
            tasks_.pop();
        }
        run(index);   // 锁已经释放
    }
}`,
      },
      {
        type: "p",
        text: "关闭协议要回答两个问题：已经提交的任务是否还要执行，worker 什么时候可以退出。常见语义是「排空后退出」：先把 stopping 置为 true，再 notify_all；worker 被唤醒后发现队列为空且 stopping 为真就返回，否则继续把剩余任务做完。如果只 notify_one，可能唤醒的 worker 发现队列为空直接退出，而其它 worker 还在睡，最后 join 永远等不到。析构函数里必须先置标志、再唤醒、最后 join，顺序不能反。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别在持锁时执行任务",
        text: "任务执行时间不可控，持锁执行会让所有 worker 串行化，等于把线程池退化成单线程；如果任务又去提交新任务，还可能在同一把非递归 mutex 上死锁。正确做法是在锁内只做队列的 pop，把锁释放后再执行。",
      },
      { type: "h", text: "任务类型与返回值" },
      {
        type: "p",
        text: "std::function<void()> 是最简单的任务类型，能装下 lambda、函数指针与绑定对象，代价是类型擦除：捕获较大时可能堆分配，调用通常无法内联。需要返回值时，用 std::packaged_task 把可调用对象包成任务，提交后拿到 std::future；任务里抛出的异常会被 packaged_task 捕获并存入 future，调用 get 时重新抛出，这样异常不会杀死 worker。move-only 的可调用对象不能直接塞进 std::function，可以用 shared_ptr 包装，或者使用支持 move-only 的 task 类型。",
      },
      {
        type: "code",
        title: "提交一个带返回值的任务",
        code: `template <typename Fn>
auto submit(Fn&& fn) -> std::future<decltype(fn())> {
    using Result = decltype(fn());
    auto task = std::make_shared<std::packaged_task<Result()>>(
        std::forward<Fn>(fn));
    std::future<Result> future = task->get_future();
    {
        std::lock_guard<std::mutex> lock(mutex_);
        tasks_.push([task] { (*task)(); });
    }
    cv_.notify_one();
    return future;
}`,
      },
      {
        type: "table",
        headers: ["负载类型", "建议", "原因"],
        rows: [
          ["CPU 密集", "接近 hardware_concurrency", "超过核心数只会增加切换"],
          ["IO 密集", "可以高于核心数", "大部分时间在等待"],
          ["尾延迟敏感", "固定小池 + 有界队列", "避免排队无限增长"],
          ["突发流量", "有界队列 + 拒绝或降级", "保护内存与上游"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "有界队列就是背压",
        text: "无界队列会把过载从 CPU 转移到内存，最终以 OOM 结束；有界队列让提交方在队列满时阻塞或收到拒绝，把压力显式传回上游。选择哪种取决于业务：交互式请求更适合快速失败，批处理可以阻塞等待。无论哪种，都要把队列长度、等待时间和拒绝次数暴露成指标。",
      },
      {
        type: "p",
        text: "固定队列在多核上会出现负载不均：某些 worker 抢到长任务，其它 worker 空闲。work stealing 让每个 worker 拥有本地双端队列，空闲时从别的队列尾部偷任务，减少锁竞争并提升缓存局部性。代价是实现复杂、任务粒度太细时偷取开销反而更高。任务执行时间差异很大时，先把任务切分均匀，再考虑 work stealing，通常收益更直接。",
      },
      {
        type: "list",
        items: [
          "任务队列与关闭标志由同一把 mutex 保护，等待必须带谓词。",
          "锁内只做 push、pop 与状态修改，任务执行放在锁外。",
          "关闭时先置 stopping，再 notify_all，最后 join。",
          "需要返回值或异常传播时用 packaged_task 加 future。",
          "队列最好有界，并把拒绝、排队时间与池利用率做成指标。",
          "用固定输入与顺序输出验证确定性，不要依赖任务完成顺序。",
        ],
      },
    ],
    exercise: {
      title: "固定线程池的批量平方",
      brief:
        "读取工人数与整数序列，把每个元素的平方作为任务提交给线程池；所有任务完成后，按输入顺序输出结果与统计。",
      requirements: [
        "第一行是请求工人数与元素个数 n，第二行是 n 个整数",
        "请求工人数限制在 1 到 8；实际工人数为 min(请求值, n)；n 为 0 时实际工人数为 0",
        "任务队列由 mutex 与 condition_variable 保护，worker 在队列为空时等待",
        "关闭时设置 stopping，唤醒所有 worker，并 join 全部线程",
        "每个任务只写 output[index]，不得在持锁时执行任务",
        "平方用 long long 计算，避免 int 溢出",
        "输出 workers、tasks、sum、max、values 五行",
      ],
      starter: `#include <algorithm>
#include <condition_variable>
#include <cstddef>
#include <iostream>
#include <mutex>
#include <queue>
#include <thread>
#include <vector>

class ThreadPool {
public:
    ThreadPool(std::size_t workers, std::vector<long long>& input,
               std::vector<long long>& output)
        : input_(input), output_(output) {
        // TODO: 创建 workers 个线程，每个线程运行 workerLoop
    }

    ~ThreadPool() {
        // TODO: 置 stopping、notify_all、join 所有线程
    }

    void submit(std::size_t index) {
        // TODO: 入队并唤醒一个 worker
    }

    void wait() {
        // TODO: 等待 pending_ 归零
    }

private:
    void workerLoop() {
        // TODO: 等待任务、取任务、在锁外执行
    }

    std::vector<long long>& input_;
    std::vector<long long>& output_;
    std::vector<std::thread> workers_;
    std::queue<std::size_t> tasks_;
    std::mutex mutex_;
    std::condition_variable cv_;
    std::condition_variable done_cv_;
    std::size_t pending_ = 0;
    bool stopping_ = false;
};

int main() {
    int requested = 0;
    std::size_t n = 0;
    if (!(std::cin >> requested >> n)) return 0;

    std::vector<long long> input(n);
    for (long long& value : input) std::cin >> value;

    std::vector<long long> output(n);
    const std::size_t limit =
        static_cast<std::size_t>(std::clamp(requested, 1, 8));
    const std::size_t workers = std::min(limit, n);

    // TODO: 创建线程池、提交 n 个任务并等待完成

    long long sum = 0;
    long long max_value = 0;
    for (std::size_t i = 0; i < output.size(); ++i) {
        sum += output[i];
        if (i == 0 || output[i] > max_value) max_value = output[i];
    }

    std::cout << "workers: " << workers << '\\n';
    std::cout << "tasks: " << n << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "max: " << max_value << '\\n';
    std::cout << "values:";
    for (long long value : output) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <condition_variable>
#include <cstddef>
#include <iostream>
#include <mutex>
#include <queue>
#include <thread>
#include <vector>

class ThreadPool {
public:
    ThreadPool(std::size_t workers, std::vector<long long>& input,
               std::vector<long long>& output)
        : input_(input), output_(output) {
        workers_.reserve(workers);
        for (std::size_t i = 0; i < workers; ++i) {
            workers_.emplace_back([this] { workerLoop(); });
        }
    }

    ~ThreadPool() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            stopping_ = true;
        }
        cv_.notify_all();
        for (std::thread& worker : workers_) {
            if (worker.joinable()) worker.join();
        }
    }

    void submit(std::size_t index) {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            tasks_.push(index);
            ++pending_;
        }
        cv_.notify_one();
    }

    void wait() {
        std::unique_lock<std::mutex> lock(mutex_);
        done_cv_.wait(lock, [this] { return pending_ == 0; });
    }

private:
    void workerLoop() {
        while (true) {
            std::size_t index = 0;
            {
                std::unique_lock<std::mutex> lock(mutex_);
                cv_.wait(lock, [this] {
                    return stopping_ || !tasks_.empty();
                });
                if (tasks_.empty()) {
                    if (stopping_) return;
                    continue;
                }
                index = tasks_.front();
                tasks_.pop();
            }

            output_[index] = input_[index] * input_[index];

            {
                std::lock_guard<std::mutex> lock(mutex_);
                --pending_;
                if (pending_ == 0) done_cv_.notify_all();
            }
        }
    }

    std::vector<long long>& input_;
    std::vector<long long>& output_;
    std::vector<std::thread> workers_;
    std::queue<std::size_t> tasks_;
    std::mutex mutex_;
    std::condition_variable cv_;
    std::condition_variable done_cv_;
    std::size_t pending_ = 0;
    bool stopping_ = false;
};

int main() {
    int requested = 0;
    std::size_t n = 0;
    if (!(std::cin >> requested >> n)) return 0;

    std::vector<long long> input(n);
    for (long long& value : input) std::cin >> value;

    std::vector<long long> output(n);
    const std::size_t limit =
        static_cast<std::size_t>(std::clamp(requested, 1, 8));
    const std::size_t workers = std::min(limit, n);

    if (workers > 0) {
        ThreadPool pool(workers, input, output);
        for (std::size_t i = 0; i < n; ++i) pool.submit(i);
        pool.wait();
    }

    long long sum = 0;
    long long max_value = 0;
    for (std::size_t i = 0; i < output.size(); ++i) {
        sum += output[i];
        if (i == 0 || output[i] > max_value) max_value = output[i];
    }

    std::cout << "workers: " << workers << '\\n';
    std::cout << "tasks: " << n << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "max: " << max_value << '\\n';
    std::cout << "values:";
    for (long long value : output) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint:
        "worker 在条件变量上等待时，谓词必须同时覆盖「有新任务」和「正在关闭」。取出任务后立刻释放锁，再写 output。submit 先入队再 notify_one；wait 用 pending_ 计数和另一个条件变量，避免依赖任务完成顺序。",
      success:
        "你把线程的创建成本摊平到一批任务上，并用 pending 计数给「全部完成」下了一个明确承诺。线程池的难点从来不是创建线程，而是关闭和等待。",
      tests: [
        {
          name: "固定工人数执行",
          stdin: "3 5\n1 2 3 4 5\n",
          expected:
            "workers: 3\ntasks: 5\nsum: 55\nmax: 25\nvalues: 1 4 9 16 25\n",
        },
        {
          name: "请求工人数超过任务数",
          stdin: "8 3\n-2 0 3\n",
          expected:
            "workers: 3\ntasks: 3\nsum: 13\nmax: 9\nvalues: 4 0 9\n",
        },
        {
          name: "工人数下限与零请求",
          stdin: "0 4\n2 2 2 2\n",
          expected:
            "workers: 1\ntasks: 4\nsum: 16\nmax: 4\nvalues: 4 4 4 4\n",
        },
        {
          name: "综合：空任务集",
          stdin: "6 0\n\n",
          expected: "workers: 0\ntasks: 0\nsum: 0\nmax: 0\nvalues:\n",
        },
        {
          name: "综合：大值平方与负数",
          stdin: "4 6\n100000 46340 -46341 0 -1 2\n",
          expected:
            "workers: 4\ntasks: 6\nsum: 14294883886\nmax: 10000000000\nvalues: 10000000000 2147395600 2147488281 0 1 4\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "关闭顺序为什么不能反" },
      {
        type: "p",
        text: "如果先 join 再置 stopping，worker 会一直等在条件变量上，join 永远不返回；如果只置 stopping 不 notify，睡眠中的 worker 收不到通知；如果只 notify_one，多个 worker 里可能只有一个醒来并退出，其余继续睡。正确顺序是：在锁内置 stopping，解锁后 notify_all，再逐个 join。join 本身建立 happens-before，保证 worker 的写对主线程可见。",
      },
      {
        type: "code",
        title: "析构函数里的关闭协议",
        code: `~ThreadPool() {
    {
        std::lock_guard<std::mutex> lock(mutex_);
        stopping_ = true;
    }
    cv_.notify_all();
    for (std::thread& worker : workers_) {
        if (worker.joinable()) worker.join();
    }
}`,
      },
    ],
    quiz: [
      {
        q: "worker 的等待谓词为什么写成 stopping_ || !tasks_.empty()？",
        options: [
          "因为条件变量可能虚假唤醒，而且关闭时队列可能为空",
          "因为 std::queue 的 empty 不是线程安全的",
          "因为 notify_one 只能唤醒一个线程",
          "因为 task 执行时间不可预测",
        ],
        answer: 0,
        explanation:
          "wait 可能虚假唤醒，也可能在关闭通知后醒来。谓词同时检查关闭标志与队列状态，保证只有在「有任务可做」或「应当退出」时才继续，不会把唤醒丢失。",
      },
      {
        q: "为什么 worker 要在释放锁之后再执行任务？",
        options: [
          "因为 std::function 不能在锁内调用",
          "因为持锁执行会让所有 worker 串行化，任务再提交时还可能死锁",
          "因为 lock_guard 不支持递归",
          "因为只有释放锁才能让操作系统调度",
        ],
        answer: 1,
        explanation:
          "锁只保护共享队列与状态，不应覆盖任务执行。持锁运行任务会让线程池退化成单线程，并可能在任务提交新任务时造成死锁。",
      },
    ],
    interview: [
      {
        q: "请设计一个线程池的关闭流程，并说明任务抛异常时如何处理。",
        a: "关闭语义先约定清楚：是排空已提交任务后退出，还是立刻丢弃未开始的任务。排空语义下，析构时先在锁内置 stopping，再 notify_all，worker 在谓词中同时检查停止标志与队列，队列非空就继续执行，空且停止才返回；最后逐个 join。异常处理不能依赖 worker 自己 catch 后吞掉：用 packaged_task 把任务包起来，异常被存进 future，由提交方在 get 时处理；如果任务类型是 std::function，则在 worker 外层用 try/catch 记录并继续循环，避免一个任务杀死整个池。无论哪种，都要保证 pending 计数在异常路径上也能递减，否则 wait 永远不返回。",
      },
      {
        q: "线程池大小应该如何选择？有界队列和 work stealing 各解决什么问题？",
        a: "CPU 密集型任务的池大小通常接近硬件线程数，再多只会增加上下文切换；IO 密集型任务大部分时间在等待，可以适当放大，但要有上限，否则会把压力转给下游。有界队列解决过载：队列满时阻塞或拒绝，把背压传回上游，避免无界内存增长。work stealing 解决负载不均：每个 worker 有本地队列，空闲时从别的队列尾部偷任务，减少全局锁竞争。两者解决的不是同一个问题，尾延迟场景通常需要固定小池、有界队列和明确的拒绝策略，再考虑偷取。",
      },
    ],
  },
  {
    id: "filesystem-error",
    trackId: "modern",
    module: "错误与系统接口",
    order: 0,
    chapter: "M18 / 文件系统错误",
    title: "文件系统错误：让失败变成可检查的返回值",
    subtitle: "error_code 重载把失败从异常变成状态，但检查与使用之间仍有竞态。",
    difficulty: 3,
    minutes: 34,
    tags: ["filesystem", "error_code", "std::errc", "异常", "TOCTOU"],
    objectives: [
      "区分 filesystem_error 异常与 error_code 重载的适用场景",
      "用 std::errc 条件判断错误类别，并输出稳定的错误名",
      "识别检查与使用之间的竞态，写出不依赖真实磁盘的错误归档逻辑",
    ],
    concepts: [
      {
        type: "p",
        text: "文件系统是进程边界之外的世界：路径可能不存在、权限可能不足、目录可能被换成文件、磁盘可能写满、符号链接可能成环。std::filesystem 为几乎每个操作提供两套接口：不接收 error_code 的版本在失败时抛 filesystem_error，接收 error_code 的版本把失败写进 ec 并返回。选哪套不是风格问题，而是把「失败是否可预期、由谁处理」写进接口。",
      },
      {
        type: "table",
        headers: ["调用", "失败时的行为", "适用场景"],
        rows: [
          ["fs::exists(p)", "抛 filesystem_error", "失败即异常，调用方不准备就地恢复"],
          ["fs::exists(p, ec)", "写 ec，返回 false", "探测、批处理、需要继续执行"],
          ["fs::create_directories(p, ec)", "写 ec", "启动时建目录，记录并决定是否退出"],
          ["fs::remove_all(p, ec)", "写 ec，可能部分删除", "清理缓存，必须报告残留"],
          ["fs::directory_iterator(p, ec)", "构造时写 ec", "遍历前先检查目录可打开"],
          ["fs::file_size(p, ec)", "写 ec，返回 uintmax_t", "统计大小，跳过失败项"],
        ],
      },
      { type: "h", text: "异常与 error_code 的边界" },
      {
        type: "p",
        text: "如果失败意味着当前层无法继续，例如配置文件目录创建不了、程序启动前提不成立，抛异常能让调用路径保持干净，由最外层统一记录并退出。如果失败是业务的一部分，例如扫描目录时遇到无权访问的子目录、清理时发现文件已被别人删除，用 error_code 更合适：循环可以继续，调用方拿到完整的结果分布。最糟的是两套混用却不检查：既捕获了异常又忽略 ec，或者把 ec 清空后忘记重新赋值。",
      },
      {
        type: "code",
        title: "先检查 ec，再解释返回值",
        code: `#include <filesystem>
#include <system_error>

std::error_code ec;
const bool present = std::filesystem::exists(path, ec);
if (ec) {
    // 查询本身失败，不能把 present 当成「不存在」
    log("exists", path, ec);
} else if (!present) {
    // 确认不存在
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "检查与使用之间的竞态",
        text: "exists 返回 true 不代表下一秒还能打开；权限、符号链接与目录内容都可能在这之间改变。这种 TOCTOU（检查时与使用时不一致）不能靠再查一次解决。安全敏感的场景要直接执行操作并处理返回的错误，或者使用文件描述符与相对操作把检查和使用绑定在一起。错误处理的目标是让失败可恢复，而不是假装失败不会发生。",
      },
      { type: "h", text: "错误类别与可移植比较" },
      {
        type: "p",
        text: "error_code 由 value 与 category 组成。generic_category 对应 std::errc 里的可移植错误条件，system_category 对应操作系统原生错误。直接比较数值或打印 message 都不适合做稳定断言：数值可能随平台变化，message 是给人看的本地化文本。可移植的写法是把 ec 与 std::errc 枚举比较，std::error_code 与 std::errc 的比较会走 error_condition 的等价规则。需要输出时，自己维护一份稳定的名字表，把错误映射成固定字符串。",
      },
      {
        type: "code",
        title: "把 error_code 归档成稳定类别",
        code: `std::string category_of(const std::error_code& ec) {
    if (!ec) return "none";
    if (ec == std::errc::no_such_file_or_directory) return "missing";
    if (ec == std::errc::permission_denied) return "denied";
    if (ec == std::errc::file_exists ||
        ec == std::errc::not_a_directory ||
        ec == std::errc::is_a_directory) return "conflict";
    if (ec == std::errc::no_space_on_device) return "io";
    return "other";
}`,
      },
      {
        type: "table",
        headers: ["std::errc", "含义", "归档类别"],
        rows: [
          ["no_such_file_or_directory", "路径不存在", "missing"],
          ["permission_denied", "权限不足", "denied"],
          ["file_exists", "目标已存在", "conflict"],
          ["not_a_directory / is_a_directory", "路径类型不匹配", "conflict"],
          ["no_space_on_device", "空间不足", "io"],
          ["too_many_symbolic_link_levels", "符号链接成环", "io"],
          ["invalid_argument", "参数非法", "other"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "日志要带操作与路径",
        text: "只记录「文件系统错误」没有排障价值。至少记录操作名、规范化后的路径、错误类别与原始错误码，并在批量操作结束时输出成功、失败与各分类的计数。这样既能快速定位，也能在测试里断言稳定字段，而不是依赖平台相关的 message。",
      },
      {
        type: "p",
        text: "remove_all、copy、recursive_directory_iterator 这类批量操作可能在处理到一半时失败。remove_all 返回已经删除的数量，同时把错误写进 ec；调用方不能假设失败等于「什么都没发生」，必须把残留数量与错误一起报告，并在重试前重新扫描。遍历时如果某个子目录打不开，迭代器可能带着 ec 停下；是跳过继续还是整体失败，要在接口层明确，而不是让调用方猜。",
      },
      {
        type: "list",
        items: [
          "能就地恢复的失败用 error_code 重载，无法继续的失败才抛异常。",
          "调用前清空 ec，调用后先检查 ec，再使用返回值。",
          "用 std::errc 做可移植比较，不要依赖 message 或数值。",
          "输出操作、路径、稳定错误名与分类计数，便于测试与排障。",
          "批量操作要报告部分成功与残留，重试前重新扫描。",
          "不要把 exists 的结果当成后续操作的保证，直接执行并处理错误。",
        ],
      },
    ],
    exercise: {
      title: "文件系统操作的错误归档",
      brief:
        "读取若干条模拟的系统调用结果，用 std::error_code 表示每次操作的状态，规范化路径并输出逐条结果、错误分类计数与第一条错误。整个过程不访问真实磁盘。",
      requirements: [
        "第一行是操作条数 n，随后每行是 op、path、code 三个字段",
        "op 取 create、remove、stat、list 之一；code 取 OK、NOENT、ACCESS、EXIST、NOTDIR、ISDIR、NOSPC、LOOP、INVAL 之一",
        "用 std::filesystem::path 的 lexically_normal 规范化路径，去掉尾部斜杠；路径 - 表示空路径",
        "成功输出 ok 行，失败输出 fail 行并在末尾附稳定的 err 名",
        "按 missing、denied、conflict、io、other 统计失败类别",
        "最后输出 total、ok、failed 与 first error；没有错误时 first error 为 none",
      ],
      starter: `#include <filesystem>
#include <iostream>
#include <string>
#include <system_error>

namespace fs = std::filesystem;

std::error_code make_error(const std::string& name) {
    // TODO: 把 NOENT / ACCESS / EXIST / NOTDIR / ISDIR / NOSPC / LOOP / INVAL
    // 映射为 std::errc；OK 返回空 error_code
    (void)name;
    return {};
}

std::string error_name(const std::error_code& ec) {
    // TODO: 返回稳定的英文错误名，空 ec 返回 none
    (void)ec;
    return "unknown";
}

std::string category_of(const std::error_code& ec) {
    // TODO: 返回 missing / denied / conflict / io / other
    (void)ec;
    return "other";
}

std::string normalize(const std::string& raw) {
    if (raw == "-") return {};
    std::string text = fs::path(raw).lexically_normal().generic_string();
    while (text.size() > 1 && text.back() == '/') text.pop_back();
    return text;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    int ok_count = 0;
    int failed = 0;
    int missing = 0;
    int denied = 0;
    int conflict = 0;
    int io = 0;
    int other = 0;
    bool has_error = false;
    std::string first_op;
    std::string first_path;
    std::string first_error;

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::string raw;
        std::string code;
        std::cin >> op >> raw >> code;

        const std::string path = normalize(raw);
        const std::string shown = path.empty() ? "-" : path;
        const std::error_code ec = make_error(code);

        if (!ec) {
            ++ok_count;
            std::cout << "ok " << op << ' ' << shown << '\\n';
            continue;
        }

        ++failed;
        const std::string name = error_name(ec);
        std::cout << "fail " << op << ' ' << shown << " err=" << name << '\\n';
        if (!has_error) {
            has_error = true;
            first_op = op;
            first_path = shown;
            first_error = name;
        }
        // TODO: 按 category_of 的返回值累加分类计数
    }

    std::cout << "total: " << n << '\\n';
    std::cout << "ok: " << ok_count << '\\n';
    std::cout << "failed: " << failed << '\\n';
    std::cout << "missing: " << missing << '\\n';
    std::cout << "denied: " << denied << '\\n';
    std::cout << "conflict: " << conflict << '\\n';
    std::cout << "io: " << io << '\\n';
    std::cout << "other: " << other << '\\n';
    if (has_error) {
        std::cout << "first error: " << first_op << ' ' << first_path
                  << ' ' << first_error << '\\n';
    } else {
        std::cout << "first error: none\\n";
    }
    return 0;
}`,
      solution: `#include <filesystem>
#include <iostream>
#include <string>
#include <system_error>

namespace fs = std::filesystem;

std::error_code make_error(const std::string& name) {
    if (name == "OK") return {};
    if (name == "NOENT") {
        return std::make_error_code(std::errc::no_such_file_or_directory);
    }
    if (name == "ACCESS") {
        return std::make_error_code(std::errc::permission_denied);
    }
    if (name == "EXIST") return std::make_error_code(std::errc::file_exists);
    if (name == "NOTDIR") {
        return std::make_error_code(std::errc::not_a_directory);
    }
    if (name == "ISDIR") return std::make_error_code(std::errc::is_a_directory);
    if (name == "NOSPC") {
        return std::make_error_code(std::errc::no_space_on_device);
    }
    if (name == "LOOP") {
        return std::make_error_code(
            std::errc::too_many_symbolic_link_levels);
    }
    if (name == "INVAL") {
        return std::make_error_code(std::errc::invalid_argument);
    }
    return std::make_error_code(std::errc::invalid_argument);
}

std::string error_name(const std::error_code& ec) {
    if (!ec) return "none";
    if (ec == std::errc::no_such_file_or_directory) {
        return "no_such_file_or_directory";
    }
    if (ec == std::errc::permission_denied) return "permission_denied";
    if (ec == std::errc::file_exists) return "file_exists";
    if (ec == std::errc::not_a_directory) return "not_a_directory";
    if (ec == std::errc::is_a_directory) return "is_a_directory";
    if (ec == std::errc::no_space_on_device) return "no_space_on_device";
    if (ec == std::errc::too_many_symbolic_link_levels) {
        return "too_many_symbolic_link_levels";
    }
    if (ec == std::errc::invalid_argument) return "invalid_argument";
    return "unknown";
}

std::string category_of(const std::error_code& ec) {
    if (!ec) return "none";
    if (ec == std::errc::no_such_file_or_directory) return "missing";
    if (ec == std::errc::permission_denied) return "denied";
    if (ec == std::errc::file_exists ||
        ec == std::errc::not_a_directory ||
        ec == std::errc::is_a_directory ||
        ec == std::errc::directory_not_empty) {
        return "conflict";
    }
    if (ec == std::errc::no_space_on_device ||
        ec == std::errc::too_many_symbolic_link_levels ||
        ec == std::errc::io_error) {
        return "io";
    }
    return "other";
}

std::string normalize(const std::string& raw) {
    if (raw == "-") return {};
    std::string text = fs::path(raw).lexically_normal().generic_string();
    while (text.size() > 1 && text.back() == '/') text.pop_back();
    return text;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    int ok_count = 0;
    int failed = 0;
    int missing = 0;
    int denied = 0;
    int conflict = 0;
    int io = 0;
    int other = 0;
    bool has_error = false;
    std::string first_op;
    std::string first_path;
    std::string first_error;

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::string raw;
        std::string code;
        std::cin >> op >> raw >> code;

        const std::string path = normalize(raw);
        const std::string shown = path.empty() ? "-" : path;
        const std::error_code ec = make_error(code);

        if (!ec) {
            ++ok_count;
            std::cout << "ok " << op << ' ' << shown << '\\n';
            continue;
        }

        ++failed;
        const std::string name = error_name(ec);
        std::cout << "fail " << op << ' ' << shown << " err=" << name << '\\n';
        if (!has_error) {
            has_error = true;
            first_op = op;
            first_path = shown;
            first_error = name;
        }

        const std::string category = category_of(ec);
        if (category == "missing") {
            ++missing;
        } else if (category == "denied") {
            ++denied;
        } else if (category == "conflict") {
            ++conflict;
        } else if (category == "io") {
            ++io;
        } else {
            ++other;
        }
    }

    std::cout << "total: " << n << '\\n';
    std::cout << "ok: " << ok_count << '\\n';
    std::cout << "failed: " << failed << '\\n';
    std::cout << "missing: " << missing << '\\n';
    std::cout << "denied: " << denied << '\\n';
    std::cout << "conflict: " << conflict << '\\n';
    std::cout << "io: " << io << '\\n';
    std::cout << "other: " << other << '\\n';
    if (has_error) {
        std::cout << "first error: " << first_op << ' ' << first_path
                  << ' ' << first_error << '\\n';
    } else {
        std::cout << "first error: none\\n";
    }
    return 0;
}`,
      hint:
        "先把 code 映射成 std::error_code，用 !ec 判成功。error_name 和 category_of 都用 ec 与 std::errc 比较，不要打印 message。路径先 lexically_normal，再统一去掉尾部斜杠；first error 只在第一次进入失败分支时记录。",
      success:
        "你把「失败」变成了可分类、可计数的返回值，而不是一段难以断言的异常文本。真实文件系统代码还要面对竞态与部分成功，但检查顺序和稳定输出是第一步。",
      tests: [
        {
          name: "成功与三类失败",
          stdin:
            "4\ncreate data/a.txt OK\nstat data/missing NOENT\nremove data/locked ACCESS\ncreate data/a.txt EXIST\n",
          expected:
            "ok create data/a.txt\nfail stat data/missing err=no_such_file_or_directory\nfail remove data/locked err=permission_denied\nfail create data/a.txt err=file_exists\ntotal: 4\nok: 1\nfailed: 3\nmissing: 1\ndenied: 1\nconflict: 1\nio: 0\nother: 0\nfirst error: stat data/missing no_such_file_or_directory\n",
        },
        {
          name: "目录类型与空间错误",
          stdin:
            "3\nlist logs NOTDIR\nstat logs/ ISDIR\nremove logs/io.log NOSPC\n",
          expected:
            "fail list logs err=not_a_directory\nfail stat logs err=is_a_directory\nfail remove logs/io.log err=no_space_on_device\ntotal: 3\nok: 0\nfailed: 3\nmissing: 0\ndenied: 0\nconflict: 2\nio: 1\nother: 0\nfirst error: list logs not_a_directory\n",
        },
        {
          name: "空路径与规范化",
          stdin:
            "3\nstat - OK\ncreate ./a/../b/c.txt OK\nremove /tmp/x/../y/ LOOP\n",
          expected:
            "ok stat -\nok create b/c.txt\nfail remove /tmp/y err=too_many_symbolic_link_levels\ntotal: 3\nok: 2\nfailed: 1\nmissing: 0\ndenied: 0\nconflict: 0\nio: 1\nother: 0\nfirst error: remove /tmp/y too_many_symbolic_link_levels\n",
        },
        {
          name: "综合：混合错误与路径归一",
          stdin:
            "7\ncreate /data/./raw/../clean/a.txt OK\nremove /data/clean/a.txt OK\nstat /data/clean NOENT\nlist /data/clean ACCESS\ncreate /data/clean EXIST\nremove /data/clean NOTDIR\nstat /data/clean/a.txt ISDIR\n",
          expected:
            "ok create /data/clean/a.txt\nok remove /data/clean/a.txt\nfail stat /data/clean err=no_such_file_or_directory\nfail list /data/clean err=permission_denied\nfail create /data/clean err=file_exists\nfail remove /data/clean err=not_a_directory\nfail stat /data/clean/a.txt err=is_a_directory\ntotal: 7\nok: 2\nfailed: 5\nmissing: 1\ndenied: 1\nconflict: 3\nio: 0\nother: 0\nfirst error: stat /data/clean no_such_file_or_directory\n",
        },
        {
          name: "综合：全类别与第一条错误",
          stdin:
            "8\nremove /var/./log/../log/app.log OK\nlist /var/log NOSPC\nstat /var/log/app.log LOOP\ncreate /var/log/app.log INVAL\nremove /var/log/app.log ACCESS\nlist /var/log NOENT\nstat /var/log/app.log NOTDIR\ncreate /var/log/app.log EXIST\n",
          expected:
            "ok remove /var/log/app.log\nfail list /var/log err=no_space_on_device\nfail stat /var/log/app.log err=too_many_symbolic_link_levels\nfail create /var/log/app.log err=invalid_argument\nfail remove /var/log/app.log err=permission_denied\nfail list /var/log err=no_such_file_or_directory\nfail stat /var/log/app.log err=not_a_directory\nfail create /var/log/app.log err=file_exists\ntotal: 8\nok: 1\nfailed: 7\nmissing: 1\ndenied: 1\nconflict: 2\nio: 2\nother: 1\nfirst error: list /var/log no_space_on_device\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "filesystem_error 里有什么" },
      {
        type: "p",
        text: "filesystem_error 继承 std::system_error，携带 error_code、path1 与可选的 path2，what() 通常包含操作与路径信息。它适合在异常边界统一记录，但不适合做精确断言，因为 message 的措辞随标准库实现变化。捕获时按 const std::filesystem::filesystem_error& 捕获，使用 code() 与 path1() 取结构化字段；如果只是想知道某个路径是否存在，用 error_code 重载更轻，也不会把「不存在」变成控制流异常。",
      },
      {
        type: "code",
        title: "只取结构化字段",
        code: `try {
    const auto size = std::filesystem::file_size(path);
    use(size);
} catch (const std::filesystem::filesystem_error& error) {
    log(error.code(), error.path1());
}`,
      },
    ],
    quiz: [
      {
        q: "扫描大量可选文件并统计大小时，哪种错误处理更合适？",
        options: [
          "全部使用抛异常的版本，让第一个错误终止扫描",
          "使用接收 error_code 的重载，记录失败项并继续",
          "用 exists 先检查，再直接 file_size，不必处理错误",
          "捕获所有异常后忽略，保证扫描不中断",
        ],
        answer: 1,
        explanation:
          "可选文件缺失或不可读是批处理中的正常分支，error_code 重载让循环继续并保留失败分布。抛异常适合无法继续的失败；先 exists 再操作还会引入 TOCTOU。",
      },
      {
        q: "为什么不应该用 ec.value() 与固定的 errno 数值做断言？",
        options: [
          "因为 error_code 不能保存数值",
          "因为数值可能随平台变化，且不同错误类别可能复用同一个值",
          "因为 value() 返回字符串",
          "因为只有 system_category 才有 value()",
        ],
        answer: 1,
        explanation:
          "error_code 由值与类别共同决定含义，直接比较数值会把测试绑死在某个平台上。可移植做法是与 std::errc 枚举比较，或比较稳定的分类结果。",
      },
    ],
    interview: [
      {
        q: "文件系统操作应该什么时候抛异常，什么时候返回 error_code？",
        a: "判断标准是失败是否属于当前层的正常业务分支。启动时创建必要目录、加载必需配置、打开核心数据文件，失败后当前层无法继续，适合抛异常，由最外层统一记录并退出。扫描目录、清理缓存、统计一批可选文件时，单个路径失败不应该终止整个循环，适合 error_code 重载，把失败项收集起来继续处理。无论选哪种，都不能忽略错误：抛异常的版本不要在中间层静默 catch，error_code 的版本要在使用返回值前检查 ec。两者可以在同一程序里共存，但边界要清楚。",
      },
      {
        q: "如何为文件系统错误处理写可重复的测试？TOCTOU 又该如何处理？",
        a: "测试不要依赖真实磁盘上恰好存在的目录、权限或符号链接，那些条件在不同机器和 CI 上不稳定。可以把「执行系统调用」抽成一个返回路径与 error_code 的接口，核心逻辑只接收这些结果，用模拟错误覆盖 missing、denied、conflict、io 等分支；需要集成测试时，再在临时目录里创建固定结构，并在结束后清理。TOCTOU 的根源是检查与使用分离，不能靠再查一次消除：安全敏感路径要直接执行目标操作并处理返回错误，或者使用目录文件描述符与相对操作把两者绑定；普通业务则接受竞态存在，把失败当作正常分支处理，并在重试前重新读取状态。",
      },
    ],
  },
];
