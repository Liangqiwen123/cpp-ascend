// Native Lab · 现代 C++ 扩建 J 卷
// 错误与系统接口补完：资源泄漏、死锁与条件变量三个主题，全部为纯 C++20 stdin/stdout 实验。
// 每课五组自动测试，其中后两组为综合测试，覆盖多个学习目标，且输出与线程调度无关。

export const MODERN_LAB_PLUS2_J_LESSONS = [
  {
    id: "resource-leak",
    trackId: "modern",
    module: "错误与系统接口",
    order: 0,
    chapter: "M16 / 资源生命周期",
    title: "资源泄漏：让所有权比函数调用活得更久",
    subtitle: "泄漏不是忘记写 delete，而是没人说清谁负责释放。",
    difficulty: 3,
    minutes: 34,
    tags: ["RAII", "资源泄漏", "析构", "所有权", "智能指针"],
    objectives: [
      "区分内存、文件描述符、锁与 JNI 引用的泄漏形态，并指出它们的共同根源",
      "用 RAII 句柄把释放绑定到析构，覆盖提前返回与异常展开路径",
      "识别 shared_ptr 循环引用与长期缓存造成的逻辑泄漏，给出可验证的修复方案",
    ],
    concepts: [
      {
        type: "p",
        text: "资源泄漏的严格定义是：程序仍然持有一项资源，却已经没有任何路径能释放它。内存只是最容易被测量的一种，文件描述符、socket、互斥量、线程句柄、JNI 局部引用与 GPU 显存都会泄漏，而且后几种往往更快耗尽系统限额。共同根源也不是「忘了写释放语句」，而是所有权在函数之间传递时没有唯一负责人：申请的人以为调用方会释放，调用方以为申请的人已经释放。",
      },
      {
        type: "table",
        headers: ["资源", "泄漏后的典型表现", "应使用的所有者"],
        rows: [
          ["堆内存", "RSS 持续上涨，最终 bad_alloc", "unique_ptr、容器、智能指针"],
          ["文件描述符", "open 返回 EMFILE，连接无法建立", "RAII 文件句柄、unique_ptr 加自定义删除器"],
          ["互斥量", "其他线程永久阻塞，看起来像死锁", "lock_guard、unique_lock、scoped_lock"],
          ["JNI 局部引用", "局部引用表溢出，VM 直接 abort", "把作用域缩到最小，或转成全局引用"],
        ],
      },
      {
        type: "code",
        title: "提前返回把释放语句跳过去了",
        code: `std::FILE* open_log(const char* path) {
    std::FILE* file = std::fopen(path, "ab");
    if (file == nullptr) return nullptr;
    if (!write_header(file)) {
        return nullptr;   // 提前返回，file 永远不会被 fclose
    }
    return file;
}`,
      },
      {
        type: "p",
        text: "这段代码的每个分支看起来都合理，问题在于释放动作写在函数末尾，而函数有三条出口。只要新增一个 if、一个 return 或一次可能抛异常的操作，释放就会被跳过。异常展开更隐蔽：栈帧被销毁，局部裸指针只是被丢弃，指向的资源仍然活着。把释放写进析构函数之后，出口数量就不再影响正确性，因为析构由作用域结束触发，而不是由某一行代码触发。",
      },
      {
        type: "h",
        text: "把释放写进析构函数",
      },
      {
        type: "code",
        title: "用 unique_ptr 的自定义删除器接管 FILE",
        code: `struct FileCloser {
    void operator()(std::FILE* file) const {
        if (file != nullptr) std::fclose(file);
    }
};

using FileHandle = std::unique_ptr<std::FILE, FileCloser>;

FileHandle open_log(const char* path) {
    FileHandle handle(std::fopen(path, "ab"));
    if (!handle) return handle;
    if (!write_header(handle.get())) return FileHandle{};
    return handle;
}`,
      },
      {
        type: "p",
        text: "FileHandle 是只包含一个指针的值类型：拷贝被删除，移动转移所有权，析构时调用 FileCloser。函数无论从哪个分支返回，局部 handle 都会析构，缓冲区被刷新、描述符被关闭。unique_ptr 的自定义删除器不增加对象大小，因为空类删除器可以利用空基类优化；删除器有状态时才会占用额外空间。标准库也直接提供了 unique_ptr 特化来管理数组，但 FILE 这类 C 资源必须自己写删除器。",
      },
      {
        type: "h",
        text: "共享所有权与循环引用",
      },
      {
        type: "p",
        text: "shared_ptr 用引用计数延长生命周期，适合「多个模块都还需要它」的场景；代价是所有权不再唯一，环就没人能打破。两个对象互相持有 shared_ptr 时，外部引用清零后计数仍然是一，两个对象都不会析构，它们持有的资源一起泄漏。这不是 shared_ptr 的缺陷，而是把「强引用」用在了本该是「观察关系」的边上。",
      },
      {
        type: "code",
        title: "一个不会退出的父子环",
        code: `struct Node {
    std::shared_ptr<Node> parent;
    std::vector<std::shared_ptr<Node>> children;
};

auto root = std::make_shared<Node>();
auto child = std::make_shared<Node>();
root->children.push_back(child);
child->parent = root;   // 环：计数永远不归零

// 修复：把回边改成 weak_ptr
// child->parent = root; 改为 std::weak_ptr<Node> parent;`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "析构函数不是回收站",
        text: "析构里不要抛异常，也不要执行可能失败且必须报告的操作。close 失败、fsync 失败、日志写入失败都改为显式接口返回错误，析构只做「一定不能失败」的兜底释放。把可失败的业务动作塞进析构，会让错误无处上报，还会在异常展开时触发 terminate。",
      },
      {
        type: "h",
        text: "逻辑泄漏：对象还活着，资源已经没用了",
      },
      {
        type: "p",
        text: "还有一类泄漏不会出现在 LSan 的报告里：对象仍然可达，所以内存当然不算泄漏，但它占着的连接、缓存、线程或文件描述符早已没有业务价值。典型来源是只增不减的静态注册表、按 key 缓存却从不淘汰的 map、thread_local 容器，以及把会话放进长生命周期列表却忘记摘除。它们的共同点是生命周期比用途更长。",
      },
      {
        type: "p",
        text: "修复这类问题的关键不是加 delete，而是给资源一个明确的结束点。提供幂等的 close 或 release，析构函数调用同一个函数；移动之后把源对象置为空闲状态；注册表用 weak_ptr 或显式注销；缓存设置容量与过期策略。析构与显式关闭共享同一段实现，可以避免「析构里关了，业务又关一次」的双重释放。",
      },
    ],
    exercise: {
      title: "资源账本：用析构兜住每一条失败路径",
      brief:
        "实现一个带容量上限的资源账本：A 命令获取资源并返回独占租约，F 命令释放租约，U 命令使用资源。租约必须是 move-only 的 RAII 类型，析构时自动归还；获取时检查字节数为正、编号不重复、总字节不超过容量。程序结束前输出获取、释放、拒绝、使用、存活数量、存活字节、峰值字节与仍未释放的编号。",
      requirements: [
        "第一行是容量 capacity，第二行是操作数 n，随后 n 条命令",
        "A id bytes：bytes 必须为正、id 不能仍在存活、存活字节加 bytes 不能超过 capacity，否则拒绝",
        "F id：只接受仍然存活的编号，释放后租约析构，存活字节相应减少",
        "U id：只接受仍然存活的编号，成功一次让 used 加一",
        "租约必须不可拷贝、可移动，析构时自动释放；显式 F 通过销毁租约完成释放",
        "按顺序输出 acquired、released、rejected、used、live、live_bytes、peak_bytes、outstanding 八行",
        "outstanding 按编号升序、单空格分隔；没有存活资源时输出 none",
      ],
      starter: `#include <iostream>
#include <map>

class Ledger {
public:
    explicit Ledger(long long capacity) : capacity_(capacity) {}

    bool acquire(int id, long long bytes) {
        (void)id;   // 目前没有按编号跟踪，重复获取识别不出来
        if (bytes <= 0 || live_bytes_ + bytes > capacity_) return false;
        live_bytes_ += bytes;
        if (live_bytes_ > peak_bytes_) peak_bytes_ = live_bytes_;
        ++live_;
        ++acquired_;
        return true;
    }

    bool release(int id) {
        (void)id;   // 不知道释放的是多少字节，只能盲目减计数
        if (live_ == 0) return false;
        --live_;
        ++released_;
        return true;
    }

    bool use(int id) {
        (void)id;   // 没有检查资源是否真的存活
        ++used_;
        return true;
    }

    void report(long long rejected) const {
        std::cout << "acquired: " << acquired_ << '\\n';
        std::cout << "released: " << released_ << '\\n';
        std::cout << "rejected: " << rejected << '\\n';
        std::cout << "used: " << used_ << '\\n';
        std::cout << "live: " << live_ << '\\n';
        std::cout << "live_bytes: " << live_bytes_ << '\\n';
        std::cout << "peak_bytes: " << peak_bytes_ << '\\n';
        std::cout << "outstanding: none\\n";
    }

private:
    long long capacity_;
    long long live_bytes_ = 0;
    long long peak_bytes_ = 0;
    long long live_ = 0;
    long long acquired_ = 0;
    long long released_ = 0;
    long long used_ = 0;
};

int main() {
    long long capacity = 0;
    int n = 0;
    if (!(std::cin >> capacity >> n)) return 0;

    Ledger ledger(capacity);
    long long rejected = 0;

    for (int i = 0; i < n; ++i) {
        char op = 'A';
        std::cin >> op;
        if (op == 'A') {
            int id = 0;
            long long bytes = 0;
            std::cin >> id >> bytes;
            if (!ledger.acquire(id, bytes)) ++rejected;
        } else if (op == 'F') {
            int id = 0;
            std::cin >> id;
            if (!ledger.release(id)) ++rejected;
        } else if (op == 'U') {
            int id = 0;
            std::cin >> id;
            if (!ledger.use(id)) ++rejected;
        }
    }

    ledger.report(rejected);
    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <optional>
#include <utility>

class Ledger {
public:
    explicit Ledger(long long capacity) : capacity_(capacity) {}

    class Lease {
    public:
        Lease() = default;
        Lease(const Lease&) = delete;
        Lease& operator=(const Lease&) = delete;

        Lease(Lease&& other) noexcept
            : ledger_(other.ledger_), id_(other.id_), bytes_(other.bytes_) {
            other.ledger_ = nullptr;
            other.id_ = 0;
            other.bytes_ = 0;
        }

        Lease& operator=(Lease&& other) noexcept {
            if (this != &other) {
                reset();
                ledger_ = other.ledger_;
                id_ = other.id_;
                bytes_ = other.bytes_;
                other.ledger_ = nullptr;
                other.id_ = 0;
                other.bytes_ = 0;
            }
            return *this;
        }

        ~Lease() { reset(); }

        void reset() {
            if (ledger_ != nullptr) {
                ledger_->release(id_, bytes_);
                ledger_ = nullptr;
                id_ = 0;
                bytes_ = 0;
            }
        }

        int id() const { return id_; }
        bool valid() const { return ledger_ != nullptr; }

    private:
        friend class Ledger;

        Lease(Ledger* ledger, int id, long long bytes)
            : ledger_(ledger), id_(id), bytes_(bytes) {}

        Ledger* ledger_ = nullptr;
        int id_ = 0;
        long long bytes_ = 0;
    };

    std::optional<Lease> acquire(int id, long long bytes) {
        if (bytes <= 0) return std::nullopt;
        if (live_.find(id) != live_.end()) return std::nullopt;
        if (live_bytes_ + bytes > capacity_) return std::nullopt;

        live_.emplace(id, bytes);
        live_bytes_ += bytes;
        ++acquired_;
        if (live_bytes_ > peak_bytes_) peak_bytes_ = live_bytes_;
        return std::optional<Lease>(Lease(this, id, bytes));
    }

    void release(int id, long long bytes) {
        const auto it = live_.find(id);
        if (it == live_.end()) return;
        live_.erase(it);
        live_bytes_ -= bytes;
        ++released_;
    }

    bool use(int id) {
        if (live_.find(id) == live_.end()) return false;
        ++used_;
        return true;
    }

    void report(long long rejected) const {
        std::cout << "acquired: " << acquired_ << '\\n';
        std::cout << "released: " << released_ << '\\n';
        std::cout << "rejected: " << rejected << '\\n';
        std::cout << "used: " << used_ << '\\n';
        std::cout << "live: " << live_.size() << '\\n';
        std::cout << "live_bytes: " << live_bytes_ << '\\n';
        std::cout << "peak_bytes: " << peak_bytes_ << '\\n';
        std::cout << "outstanding: ";
        if (live_.empty()) {
            std::cout << "none\\n";
        } else {
            bool first = true;
            for (const auto& entry : live_) {
                if (!first) std::cout << ' ';
                std::cout << entry.first;
                first = false;
            }
            std::cout << '\\n';
        }
    }

private:
    long long capacity_;
    long long live_bytes_ = 0;
    long long peak_bytes_ = 0;
    long long acquired_ = 0;
    long long released_ = 0;
    long long used_ = 0;
    std::map<int, long long> live_;
};

int main() {
    long long capacity = 0;
    int n = 0;
    if (!(std::cin >> capacity >> n)) return 0;

    Ledger ledger(capacity);
    std::map<int, Ledger::Lease> slots;
    long long rejected = 0;

    for (int i = 0; i < n; ++i) {
        char op = 'A';
        std::cin >> op;
        if (op == 'A') {
            int id = 0;
            long long bytes = 0;
            std::cin >> id >> bytes;
            auto lease = ledger.acquire(id, bytes);
            if (!lease) {
                ++rejected;
                continue;
            }
            slots.emplace(id, std::move(*lease));
        } else if (op == 'F') {
            int id = 0;
            std::cin >> id;
            const auto it = slots.find(id);
            if (it == slots.end()) {
                ++rejected;
                continue;
            }
            slots.erase(it);   // 销毁 Lease，析构函数归还资源
        } else if (op == 'U') {
            int id = 0;
            std::cin >> id;
            if (!ledger.use(id)) ++rejected;
        }
    }

    ledger.report(rejected);
    return 0;
}`,
      hint:
        "Lease 里保存 Ledger 指针、编号与字节数，析构与移动赋值都调用同一个 reset。F 命令不需要 ledger 再写一套释放逻辑，只要从 slots 里 erase，让租约的析构完成归还。live 与 outstanding 都从同一个 map 读，才能保证计数与列表永远一致。",
      success:
        "你把释放从「一行需要记得执行的代码」变成了「对象销毁的必然结果」。提前返回、异常展开与容器清空都不再需要额外的清理分支。",
      tests: [
        {
          name: "容量边界与一次释放",
          stdin: "100 5\nA 1 40\nA 2 50\nA 3 20\nU 1\nF 1\n",
          expected:
            "acquired: 2\nreleased: 1\nrejected: 1\nused: 1\nlive: 1\nlive_bytes: 50\npeak_bytes: 90\noutstanding: 2\n",
        },
        {
          name: "重复获取与未知释放",
          stdin: "100 6\nA 1 10\nA 1 5\nF 9\nF 1\nA 2 100\nU 2\n",
          expected:
            "acquired: 2\nreleased: 1\nrejected: 2\nused: 1\nlive: 1\nlive_bytes: 100\npeak_bytes: 100\noutstanding: 2\n",
        },
        {
          name: "零字节与负数被拒绝",
          stdin: "10 6\nA 1 0\nA 2 -3\nA 3 10\nF 3\nF 3\nU 9\n",
          expected:
            "acquired: 1\nreleased: 1\nrejected: 4\nused: 0\nlive: 0\nlive_bytes: 0\npeak_bytes: 10\noutstanding: none\n",
        },
        {
          name: "综合：交错获取、释放与峰值",
          stdin:
            "64 12\nA 7 20\nA 3 30\nU 7\nA 9 15\nF 7\nA 5 34\nU 5\nU 9\nF 3\nA 11 30\nF 5\nA 7 20\n",
          expected:
            "acquired: 5\nreleased: 3\nrejected: 2\nused: 2\nlive: 2\nlive_bytes: 50\npeak_bytes: 64\noutstanding: 7 11\n",
        },
        {
          name: "综合：长序列与容量复用",
          stdin:
            "100 15\nA 5 60\nA 5 10\nU 5\nF 5\nA 2 100\nU 2\nA 8 1\nF 2\nA 9 40\nA 1 25\nU 1\nF 9\nA 9 75\nU 9\nF 1\n",
          expected:
            "acquired: 5\nreleased: 4\nrejected: 2\nused: 4\nlive: 1\nlive_bytes: 75\npeak_bytes: 100\noutstanding: 9\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "为什么析构函数里不能抛异常",
      },
      {
        type: "p",
        text: "析构函数默认是 noexcept。异常展开过程中如果某个析构函数抛出异常，程序已经没有第二个异常可以传播，只能调用 std::terminate。即使不在展开路径上，析构抛出也会让「释放」变成一件可能失败的事，调用方无法用 catch 区分「业务失败」与「清理失败」。因此 close、fsync 这类可能失败的动作要拆成显式接口，析构只调用一个不会失败的 release；如果底层 API 没有无失败的关闭方式，就在析构里吞掉错误并记录，不要让异常越过析构边界。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先问所有权，再问 delete",
        text: "看到一个裸指针或裸句柄，先回答三个问题：谁创建、谁销毁、失败路径上谁负责。答案写不出来，就不要继续往下写业务逻辑；所有权一旦清晰，RAII 类型通常只有十几行。",
      },
    ],
    quiz: [
      {
        q: "哪一类问题最不容易被 LSan 直接报告为内存泄漏？",
        options: [
          "malloc 之后丢失全部指针的直接泄漏",
          "被泄漏对象间接持有的其他对象",
          "两个对象用 shared_ptr 互相持有形成的环",
          "仍然可达但早已不再使用的大型缓存",
        ],
        answer: 3,
        explanation:
          "LSan 判断的是「是否还有指针可达」。缓存对象仍被全局容器引用，所以不算内存泄漏，但它长期占用内存、连接或描述符，属于逻辑泄漏，需要靠容量策略与生命周期设计解决。shared_ptr 环在外部引用消失后整体不可达，会被 LSan 报告。",
      },
      {
        q: "函数里 fopen 成功、随后另一个操作失败直接 return，最直接的修复是什么？",
        options: [
          "在 return 之前手动调用 fclose，并在每个新增分支重复一次",
          "把 FILE* 放进 RAII 句柄，让析构负责 fclose",
          "把 FILE* 改成全局变量，程序退出时再关闭",
          "用 goto 跳到唯一的函数末尾统一关闭",
        ],
        answer: 1,
        explanation:
          "RAII 把释放绑定到作用域结束，新增分支、异常展开与提前返回都不需要改清理代码。手动在每个分支补 fclose 无法覆盖未来新增的出口；goto 只能缓解单函数内的多出口，跨函数与异常路径仍然失效。",
      },
    ],
    interview: [
      {
        q: "线上进程内存持续上涨，如何判断是泄漏、缓存还是分配器碎片？",
        a: "先看曲线形状与请求量的关系：停止流量后 RSS 是否回落，长时间稳定负载下是否单调上涨。然后用工具分层验证：LSan 或 heaptrack 抓分配栈，确认是否存在分配后不可达的对象；如果是可达对象，按类型统计堆快照，比较两个时间点的增量，找出只增不减的容器；如果对象数量稳定但 RSS 仍涨，考虑分配器缓存、大页或碎片，可以用 malloc_stats、jemalloc 的统计或强制回收验证。最后把结论落到所有权与淘汰策略上，而不是只加一句 delete。",
      },
      {
        q: "shared_ptr 循环引用为什么会导致泄漏？如何在设计上避免？",
        a: "shared_ptr 的引用计数只有在所有强引用都消失时才归零。父子互相持有 shared_ptr 时，即使外部已经不再使用这棵树，父持有子、子持有父，两个计数都至少为一，析构永远不会触发，连带资源一起泄漏。设计上先区分「拥有」与「观察」：沿着所有权的边用 shared_ptr 或 unique_ptr，回边、反向索引、观察者用 weak_ptr，使用时 lock 提升并处理失效。也可以用明确的生命周期容器，在关闭时统一清空。调试时用 weak_ptr 计数或定期打印 use_count，能在环形成初期就发现异常。",
      },
    ],
  },
  {
    id: "deadlock",
    trackId: "modern",
    module: "错误与系统接口",
    order: 1,
    chapter: "M17 / 死锁与锁序",
    title: "死锁：把等待关系画成一张图",
    subtitle: "四个条件同时成立才会卡住，破坏任意一个就能继续走。",
    difficulty: 4,
    minutes: 38,
    tags: ["死锁", "锁顺序", "scoped_lock", "try_lock", "并发"],
    objectives: [
      "用互斥、持有并等待、不可抢占与循环等待四个条件解释一次死锁",
      "用固定锁序和 std::scoped_lock 消除循环等待，并说明 try_lock 退避的取舍",
      "从转账实现中找出加锁顺序反转，写出与调度无关的复现与验证方式",
    ],
    concepts: [
      {
        type: "p",
        text: "死锁是两个或多个线程各自持有资源，又都在等待对方释放，形成永久等待。它和「程序很慢」的区别在于没有进展：CPU 可能几乎空闲，线程栈停在 lock 或 wait 上，日志不再前进。只加超时并不等于解决，因为超时只是把永久等待换成失败；真正要做的是找出等待环，并从协议上拆掉它。",
      },
      {
        type: "table",
        headers: ["必要条件", "在本课转账里的表现", "破坏方式"],
        rows: [
          ["互斥", "同一账户同一时刻只允许一个线程修改", "改为不可变快照或消息传递，彻底去掉共享写"],
          ["持有并等待", "已锁住转出账户，再去锁转入账户", "一次锁住两把，或先申请全部再开始"],
          ["不可抢占", "已拿到的 mutex 不能被别的线程夺走", "try_lock 失败时主动释放已持有的锁并重试"],
          ["循环等待", "A 等 B、B 等 A，首尾相接成环", "给所有锁规定全局顺序，只允许升序获取"],
        ],
      },
      {
        type: "code",
        title: "相反顺序的两条路径",
        code: `void transfer_left_to_right() {
    std::lock_guard<std::mutex> first(left);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
    std::lock_guard<std::mutex> second(right);
}

void transfer_right_to_left() {
    std::lock_guard<std::mutex> first(right);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
    std::lock_guard<std::mutex> second(left);
}`,
      },
      {
        type: "p",
        text: "这段代码在单线程测试里永远正确，在低并发下也大概率通过。它需要两个线程几乎同时各拿到第一把锁，然后各自去请求对方持有的第二把锁，窗口通常只有几微秒。死锁的可怕之处就在这里：代码审查很难发现，压力测试可能跑一万次都不复现，线上却在某个流量峰值卡死。不要用 sleep 去「制造」死锁，sleep 只会让测试变慢，真正可靠的是固定锁序或一次性加锁。",
      },
      {
        type: "h",
        text: "scoped_lock：一次锁住，失败就退回",
      },
      {
        type: "code",
        title: "两把锁作为一个原子动作获取",
        code: `void transfer(Account& from, Account& to, long long amount) {
    std::scoped_lock lock(from.mutex, to.mutex);
    from.balance -= amount;
    to.balance += amount;
}`,
      },
      {
        type: "p",
        text: "std::scoped_lock 是 C++17 引入的 RAII 多锁守卫，构造时对每个 mutex 调用 lock、try_lock 或 unlock，析构时统一解锁。它内部使用与 std::lock 相同的避免死锁算法：按顺序尝试，某个 try_lock 失败就释放已经拿到的锁，再从头开始。因此它不需要调用方知道锁的地址顺序，也不会出现「持有一把等另一把」的状态。注意它只对传入的这些锁负责；如果线程此前已经持有别的锁，新的等待环仍可能出现。",
      },
      {
        type: "h",
        text: "锁序是一份全局契约",
      },
      {
        type: "p",
        text: "当锁的数量超过两把，或者加锁分散在多个模块里，最可靠的方案是给每把锁一个稳定的全局序号，所有线程只允许按升序获取。序号可以来自账户编号、对象地址、注册顺序，但必须稳定且全局唯一。只要有一条路径逆序，环就可能形成；因此锁序要写进接口文档，并用类型或封装强制，而不是靠每个开发者自觉。",
      },
      {
        type: "code",
        title: "按账户编号决定加锁顺序",
        code: `void transfer(Account& from, Account& to, long long amount) {
    Account& first = from.id < to.id ? from : to;
    Account& second = from.id < to.id ? to : from;
    std::scoped_lock lock(first.mutex, second.mutex);
    from.balance -= amount;
    to.balance += amount;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "持锁时不要做这三件事",
        text: "不要在锁内调用未知回调、用户代码或虚函数，它们可能回头加锁；不要在持锁时等待条件变量而不释放锁；不要在一把锁内去获取另一把顺序未定义的锁。把回调需要的参数在锁内拷贝出来，解锁后再执行，是成本最低的规避方式。",
      },
      {
        type: "h",
        text: "检测、复现与验证",
      },
      {
        type: "p",
        text: "死锁的第一手证据是线程栈：gdb 附加后对所有线程执行 backtrace，或者在容器里发 SIGQUIT、抓 pstack，观察是否有多个线程停在 mutex 的 lock 上，并核对它们已持有的锁。ThreadSanitizer 能报告 lock-order-inversion，但它只在本次运行观察到相反顺序时才会报，因此需要足够的并发覆盖。生产环境还可以给锁等待加超时与告警，把「永久卡住」降级为可观测的失败。",
      },
      {
        type: "table",
        headers: ["策略", "适用场景", "代价"],
        rows: [
          ["全局锁序", "锁集合稳定、跨模块", "需要维护序号与审计"],
          ["scoped_lock 一次多锁", "一次只操作两三把锁", "冲突时可能整体重试"],
          ["try_lock 加退避", "不能长时间阻塞的实时路径", "需要处理失败与重试上限"],
          ["消息传递 / actor", "能彻底去掉共享写", "架构改动大，延迟模型不同"],
        ],
      },
    ],
    exercise: {
      title: "并发转账：让两把锁只有一个顺序",
      brief:
        "读取账户数量、转账数量与工作线程数，用多个线程执行转账。每笔转账必须同时锁住转出与转入账户，允许两个方向的转账并发进行，但不能死锁。转出与转入相同、金额非正或账户编号越界的转账被拒绝。所有线程 join 后按账户编号输出最终余额。",
      requirements: [
        "第一行是账户数 n、转账数 m、工作线程数 t，随后一行 n 个初始余额",
        "接下来 m 行是 from to amount，账户编号从 0 开始",
        "工作线程从共享下标领取转账，直到没有剩余任务",
        "同一笔转账必须同时持有两个账户的锁再修改余额，不能只锁一个",
        "from 与 to 相同、amount 小于等于 0、编号越界的转账计入 rejected，不修改余额",
        "所有线程 join 后输出 applied、rejected、total 与 balances 四行",
        "balances 按账户编号升序、单空格分隔；total 是全部余额之和",
      ],
      starter: `#include <atomic>
#include <iostream>
#include <memory>
#include <mutex>
#include <thread>
#include <vector>

struct Account {
    explicit Account(long long initial) : balance(initial) {}
    std::mutex mutex;
    long long balance;
};

struct Transfer {
    int from = 0;
    int to = 0;
    long long amount = 0;
};

int main() {
    int n = 0;
    int m = 0;
    int threads = 0;
    if (!(std::cin >> n >> m >> threads)) return 0;

    std::vector<std::unique_ptr<Account>> accounts;
    accounts.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        long long balance = 0;
        std::cin >> balance;
        accounts.push_back(std::make_unique<Account>(balance));
    }

    std::vector<Transfer> transfers;
    transfers.reserve(static_cast<std::size_t>(m));
    for (int i = 0; i < m; ++i) {
        Transfer transfer;
        std::cin >> transfer.from >> transfer.to >> transfer.amount;
        transfers.push_back(transfer);
    }

    std::atomic<std::size_t> next{0};
    std::atomic<int> applied{0};
    std::atomic<int> rejected{0};

    auto worker = [&] {
        while (true) {
            const std::size_t index = next.fetch_add(1, std::memory_order_relaxed);
            if (index >= transfers.size()) return;
            const Transfer& transfer = transfers[index];
            if (transfer.from == transfer.to || transfer.amount <= 0) {
                rejected.fetch_add(1, std::memory_order_relaxed);
                continue;
            }
            Account& from = *accounts[static_cast<std::size_t>(transfer.from)];
            Account& to = *accounts[static_cast<std::size_t>(transfer.to)];
            // 按输入顺序依次加锁：相反方向的转账会互相等待
            std::lock_guard<std::mutex> first(from.mutex);
            std::lock_guard<std::mutex> second(to.mutex);
            from.balance -= transfer.amount;
            to.balance += transfer.amount;
            applied.fetch_add(1, std::memory_order_relaxed);
        }
    };

    std::vector<std::thread> pool;
    const int count = threads > 0 ? threads : 1;
    for (int i = 0; i < count; ++i) pool.emplace_back(worker);
    for (std::thread& thread : pool) thread.join();

    long long total = 0;
    std::cout << "applied: " << applied.load(std::memory_order_relaxed) << '\\n';
    std::cout << "rejected: " << rejected.load(std::memory_order_relaxed) << '\\n';
    for (const auto& account : accounts) total += account->balance;
    std::cout << "total: " << total << '\\n';
    std::cout << "balances:";
    for (const auto& account : accounts) std::cout << ' ' << account->balance;
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <atomic>
#include <cstddef>
#include <iostream>
#include <memory>
#include <mutex>
#include <thread>
#include <utility>
#include <vector>

struct Account {
    explicit Account(long long initial) : balance(initial) {}
    std::mutex mutex;
    long long balance;
};

struct Transfer {
    int from = 0;
    int to = 0;
    long long amount = 0;
};

int main() {
    int n = 0;
    int m = 0;
    int threads = 0;
    if (!(std::cin >> n >> m >> threads)) return 0;
    if (n <= 0) return 0;

    std::vector<std::unique_ptr<Account>> accounts;
    accounts.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        long long balance = 0;
        std::cin >> balance;
        accounts.push_back(std::make_unique<Account>(balance));
    }

    std::vector<Transfer> transfers;
    transfers.reserve(static_cast<std::size_t>(m));
    for (int i = 0; i < m; ++i) {
        Transfer transfer;
        std::cin >> transfer.from >> transfer.to >> transfer.amount;
        transfers.push_back(transfer);
    }

    std::atomic<std::size_t> next{0};
    std::atomic<int> applied{0};
    std::atomic<int> rejected{0};

    auto worker = [&] {
        while (true) {
            const std::size_t index = next.fetch_add(1, std::memory_order_relaxed);
            if (index >= transfers.size()) return;
            const Transfer& transfer = transfers[index];
            if (transfer.from < 0 || transfer.from >= n || transfer.to < 0 ||
                transfer.to >= n || transfer.from == transfer.to || transfer.amount <= 0) {
                rejected.fetch_add(1, std::memory_order_relaxed);
                continue;
            }

            Account& from = *accounts[static_cast<std::size_t>(transfer.from)];
            Account& to = *accounts[static_cast<std::size_t>(transfer.to)];
            std::scoped_lock lock(from.mutex, to.mutex);
            from.balance -= transfer.amount;
            to.balance += transfer.amount;
            applied.fetch_add(1, std::memory_order_relaxed);
        }
    };

    std::vector<std::thread> pool;
    const int count = threads > 0 ? threads : 1;
    pool.reserve(static_cast<std::size_t>(count));
    for (int i = 0; i < count; ++i) {
        pool.emplace_back(worker);
    }
    for (std::thread& thread : pool) {
        thread.join();
    }

    long long total = 0;
    std::cout << "applied: " << applied.load(std::memory_order_relaxed) << '\\n';
    std::cout << "rejected: " << rejected.load(std::memory_order_relaxed) << '\\n';
    for (const auto& account : accounts) {
        total += account->balance;
    }
    std::cout << "total: " << total << '\\n';
    std::cout << "balances:";
    for (const auto& account : accounts) {
        std::cout << ' ' << account->balance;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint:
        "scoped_lock 接受任意多个 mutex，内部用 try_lock 加回退避免死锁，所以不需要自己比较地址。先判断 from 与 to 是否相同、金额是否为正、编号是否越界，再进入加锁区。最终余额与线程调度无关，输出时按 accounts 的顺序遍历即可。",
      success:
        "你没有依赖运气，也没有给锁排序写一堆分支，而是用一次多锁获取把等待环从协议里删掉了。最终余额可重复，测试才真正有意义。",
      tests: [
        {
          name: "三账户的环形转账",
          stdin: "3 3 2\n100 200 300\n0 1 50\n1 2 25\n2 0 10\n",
          expected: "applied: 3\nrejected: 0\ntotal: 600\nbalances: 60 225 315\n",
        },
        {
          name: "相反方向并发不卡住",
          stdin:
            "2 6 4\n1000 1000\n0 1 10\n1 0 20\n0 1 30\n1 0 40\n0 1 50\n1 0 60\n",
          expected: "applied: 6\nrejected: 0\ntotal: 2000\nbalances: 1030 970\n",
        },
        {
          name: "自转与非法金额被拒绝",
          stdin: "3 5 2\n10 20 30\n0 0 5\n0 1 0\n1 2 -5\n2 0 7\n1 1 1\n",
          expected: "applied: 1\nrejected: 4\ntotal: 60\nbalances: 17 20 23\n",
        },
        {
          name: "综合：多账户交叉转账与拒绝计数",
          stdin:
            "6 12 4\n100 200 300 400 500 600\n0 5 50\n5 0 20\n1 4 70\n4 1 30\n2 3 90\n3 2 40\n0 2 10\n2 0 15\n1 1 5\n3 5 0\n4 3 25\n5 1 35\n",
          expected:
            "applied: 10\nrejected: 2\ntotal: 2100\nbalances: 75 195 245 475 515 595\n",
        },
        {
          name: "综合：高并发与 64 位金额",
          stdin:
            "4 16 8\n1000000 1000000 1000000 1000000\n0 1 123456\n1 0 654321\n2 3 999999\n3 2 1\n0 3 500000\n3 0 250000\n1 2 100000\n2 1 200000\n0 2 333333\n2 0 111111\n1 3 555555\n3 1 444444\n0 1 1\n1 0 2\n3 2 3\n2 3 4\n",
          expected:
            "applied: 16\nrejected: 0\ntotal: 4000000\nbalances: 1058644 458023 122223 2361110\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "std::lock 在内部做了什么",
      },
      {
        type: "p",
        text: "标准没有规定具体算法，但要求调用返回时所有锁都被持有，且不产生死锁。主流实现采用 try_lock 循环：按某个固定顺序尝试，失败就释放已经拿到的锁，重新开始；为了降低活锁概率，还会在重试之间做有限退避。它保证的是「这一组锁」不会因为彼此的顺序而死锁，不保证线程不会饿死，也不保护你在调用前后另行持有的锁。std::scoped_lock 只是把这段过程包进 RAII，构造时调用 std::lock，析构时逆序解锁。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把锁序写进类型，而不是写进文档",
        text: "文档会被忽略，类型不会。给账户一个稳定编号并用统一的 acquire 函数加锁，比在每个调用点手写两次 lock 更不容易出错；一旦有人绕过封装，代码审查也能一眼看出来。",
      },
    ],
    quiz: [
      {
        q: "两把锁按相反顺序获取导致死锁，最直接的修复是哪一项？",
        options: [
          "在两次加锁之间插入 sleep，错开线程",
          "把 std::mutex 换成 std::recursive_mutex",
          "统一全局锁序，或用 std::scoped_lock 一次锁住两把",
          "把账户余额改成 std::atomic 并去掉锁",
        ],
        answer: 2,
        explanation:
          "死锁来自循环等待与持有并等待。统一锁序消除了环，scoped_lock 则让线程要么同时持有两把锁，要么一把都不持有，不会停在中间状态。sleep 只改变时序，recursive_mutex 只允许同一线程重入，都不能解决跨线程的相反顺序。",
      },
      {
        q: "压力测试跑了很多轮都没有卡住，能否说明没有死锁？",
        options: [
          "能，压力足够大就可以覆盖所有交错",
          "不能，死锁依赖特定交错，未命中不代表不存在",
          "能，只要每轮都 join 了所有线程",
          "不能，因为 join 本身就会引入死锁",
        ],
        answer: 1,
        explanation:
          "并发交错的数量随线程与操作增长极快，压力测试只能提高命中概率，不能证明不存在。可靠的做法是静态地消除循环等待、用 TSan 检查锁序反转，并在代码层面让加锁顺序可审计。join 与死锁是否存在无关，只是等待线程结束。",
      },
    ],
    interview: [
      {
        q: "线上服务突然卡死，如何判断是死锁、活锁还是单纯变慢？",
        a: "先抓线程栈：对进程发 SIGQUIT 或用 gdb 附加，连续抓两到三次，看线程是否停在同一个 mutex 或条件变量上。如果多个线程互相等待对方持有的锁，且栈帧长期不变，基本可以判定死锁；如果线程一直在运行但状态没有推进，可能是活锁或自旋；如果栈在推进只是慢，则回到性能分析。接着核对锁的持有关系，找出等待环，再看最近变更里是否新增了加锁路径或回调。修复后用锁序断言与 TSan 回归，而不是只重启了事。",
      },
      {
        q: "设计一个多账户转账接口，如何既避免死锁又保持吞吐？",
        a: "先给账户一个稳定且全局唯一的编号，所有转账按编号升序加锁，或者直接用 std::scoped_lock 一次锁住两个账户，确保不会出现持有并等待。锁内只做余额加减，不做日志、网络或回调；需要通知时在锁外执行。高并发下可以按账户分片，把互不相关的转账并行化，同时保证同一账户的更新串行。对失败路径要明确：金额非法与自转在加锁前拒绝，避免无意义的竞争；如果必须跨多个服务，考虑事务消息或补偿，而不是分布式锁层层嵌套。",
      },
    ],
  },
  {
    id: "condition-variable",
    trackId: "modern",
    module: "错误与系统接口",
    order: 2,
    chapter: "M18 / 等待与关闭",
    title: "条件变量：把阻塞写成可退出的等待",
    subtitle: "等待的不是时间，而是一个必须由锁保护的谓词。",
    difficulty: 4,
    minutes: 38,
    tags: ["condition_variable", "有界队列", "生产者消费者", "关闭协议", "谓词"],
    objectives: [
      "用 mutex、condition_variable 与谓词实现有界阻塞队列",
      "设计关闭协议，让生产者和消费者都能确定退出，不漏任务也不永久等待",
      "解释虚假唤醒、丢失唤醒以及 notify_one 与 notify_all 的选择依据",
    ],
    concepts: [
      {
        type: "p",
        text: "条件变量不是消息队列，也不是信号量，它只是「让线程在某个条件不成立时睡眠，并在条件可能变化时被唤醒」的工具。它必须和 mutex 一起用：检查条件、进入等待、被唤醒后重新检查，这三步都在同一把锁的保护下完成。单独一个 condition_variable 不保存任何状态，状态永远在共享变量里，谓词只是读取这些变量。",
      },
      {
        type: "code",
        title: "等待的标准骨架",
        code: `std::unique_lock<std::mutex> lock(mutex);
cv.wait(lock, [&] { return closed || !items.empty(); });
if (items.empty()) return std::nullopt;
int value = items.front();
items.pop();`,
      },
      {
        type: "p",
        text: "wait 在阻塞前原子地释放锁，被唤醒后重新加锁再返回，因此不会出现「刚检查完条件、还没睡下，通知就来了」的丢失唤醒。谓词版本内部等价于 while (!pred()) wait(lock)，它同时处理两类意外：虚假唤醒（没有任何通知也会返回）和通知先于等待（状态已经变化）。用 if 只检查一次，线程可能在条件不成立时继续执行，这是最常见的一类并发 bug。",
      },
      {
        type: "table",
        headers: ["操作", "语义", "常见误用"],
        rows: [
          ["wait(lock, pred)", "释放锁睡眠，满足谓词后重新持锁返回", "忘记谓词，或谓词读取无锁状态"],
          ["notify_one", "唤醒一个等待者", "多个不同条件共用一个变量时叫错人"],
          ["notify_all", "唤醒全部等待者", "每次入队都 all，造成惊群与无效竞争"],
          ["关闭标志", "让等待者看到终止条件", "只在析构里置位，没人负责通知"],
        ],
      },
      {
        type: "h",
        text: "有界队列的两个方向",
      },
      {
        type: "code",
        title: "生产者等空位，消费者等元素",
        code: `void push(int value) {
    std::unique_lock<std::mutex> lock(mutex_);
    not_full_.wait(lock, [&] { return closed_ || items_.size() < capacity_; });
    if (closed_) return;
    items_.push(value);
    not_empty_.notify_one();
}

std::optional<int> pop() {
    std::unique_lock<std::mutex> lock(mutex_);
    not_empty_.wait(lock, [&] { return closed_ || !items_.empty(); });
    if (items_.empty()) return std::nullopt;
    int value = items_.front();
    items_.pop();
    not_full_.notify_one();
    return value;
}`,
      },
      {
        type: "p",
        text: "为什么需要两个条件变量？如果生产者和消费者共用一个，push 之后 notify_one 可能唤醒的仍是另一个生产者，真正等待元素的消费者继续睡，吞吐下降甚至短暂停滞。两个条件变量把「等空位」和「等元素」分开，唤醒对象明确。代价是状态变化涉及两个等待队列，关闭时必须对两个都 notify_all，否则总有一侧永远睡着。",
      },
      {
        type: "h",
        text: "关闭协议：让等待有终点",
      },
      {
        type: "p",
        text: "阻塞队列最难的不是 push 与 pop，而是关闭。关闭必须表达三件事：不再接受新的生产、已经入队的元素仍可被消费、所有等待者都要被唤醒。做法是在锁内置 closed_ 为 true，然后对两个条件变量都 notify_all。消费者醒来后先看队列是否还有元素，有就继续取，空了才返回空值；生产者醒来看到 closed_ 直接失败返回。关闭函数应当幂等，重复调用不会重复通知或破坏状态。",
      },
      {
        type: "code",
        title: "关闭时同时唤醒两侧",
        code: `void close() {
    {
        std::lock_guard<std::mutex> lock(mutex_);
        closed_ = true;
    }
    not_empty_.notify_all();
    not_full_.notify_all();
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "三个会把程序挂住的错误",
        text: "第一，只写 wait 不写谓词，虚假唤醒后读到空队列；第二，忘记关闭标志或忘记 notify_all，消费者永远等不到结束；第三，在持锁状态下做耗时处理，生产者与消费者互相排队。等待协议要在设计时画清楚：谁改状态、谁通知、谁负责退出。",
      },
      {
        type: "p",
        text: "线程的 join 顺序同样属于协议。常见做法是主线程先 join 所有生产者，确认没有新元素，再 close，最后 join 消费者。顺序反了会出两种事故：先 close 再 join 生产者，生产者可能仍在 push，被拒绝后丢数据；先 join 消费者再 close，消费者永远等不到关闭。把这三步封装进队列的 shutdown 接口，比让每个调用方自己拼顺序更可靠。",
      },
      {
        type: "h",
        text: "唤醒成本与公平性",
      },
      {
        type: "p",
        text: "notify_one 只唤醒一个线程，适合「每入队一个元素只需要一个消费者」的场景；notify_all 唤醒全部，适合状态整体变化，例如关闭、容量突然扩大或轮次切换。每次 push 都 notify_all 会造成惊群：大量消费者同时醒来抢同一把锁，只有一个拿到元素，其余重新睡下，CPU 被浪费在上下文切换上。反过来，该 all 的时候只 one，可能唤醒一个不满足条件的线程，真正的等待者继续睡。",
      },
    ],
    exercise: {
      title: "有界队列：生产者与消费者的关闭协议",
      brief:
        "实现一个有界阻塞队列，启动多个生产者与消费者线程。生产者从共享下标领取输入值并 push，消费者 pop 并累加统计。主线程先 join 生产者，再关闭队列，最后 join 消费者。队列满时生产者必须等待，队列空时消费者必须等待，关闭后消费者要把剩余元素全部取完再退出。",
      requirements: [
        "第一行是 capacity、生产者数、消费者数、元素个数 n（capacity 与两类线程数至少为 1），第二行是 n 个整数",
        "push 在队列满时阻塞，直到有空位或队列关闭；关闭后 push 失败",
        "pop 在队列空时阻塞，直到有元素或队列关闭；关闭且队列为空时返回空",
        "wait 必须带谓词，正确处理虚假唤醒；关闭时对两个条件变量都 notify_all",
        "生产者与消费者数量至少为 1，所有线程都必须 join",
        "输出 produced、consumed、sum、min、max 五行；统计与线程调度无关",
        "min 与 max 是全部输入值的最小值与最大值，n 为 0 时都输出 0",
      ],
      starter: `#include <atomic>
#include <iostream>
#include <mutex>
#include <optional>
#include <queue>
#include <thread>
#include <vector>

class BoundedQueue {
public:
    explicit BoundedQueue(std::size_t capacity) : capacity_(capacity) {}

    bool push(int value) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (items_.size() >= capacity_) return false;   // 满了直接丢弃
        items_.push(value);
        return true;
    }

    std::optional<int> pop() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (items_.empty()) return std::nullopt;        // 空了立刻退出
        const int value = items_.front();
        items_.pop();
        return value;
    }

    void close() {}

private:
    std::mutex mutex_;
    std::queue<int> items_;
    std::size_t capacity_;
};

int main() {
    std::size_t capacity = 0;
    int producers = 0;
    int consumers = 0;
    int n = 0;
    if (!(std::cin >> capacity >> producers >> consumers >> n)) return 0;

    std::vector<int> values(static_cast<std::size_t>(n));
    for (int& value : values) std::cin >> value;

    BoundedQueue queue(capacity);
    std::atomic<std::size_t> next{0};
    std::atomic<long long> produced{0};

    std::vector<std::thread> producer_threads;
    for (int i = 0; i < producers; ++i) {
        producer_threads.emplace_back([&] {
            while (true) {
                const std::size_t index = next.fetch_add(1, std::memory_order_relaxed);
                if (index >= values.size()) return;
                if (!queue.push(values[index])) return;
                produced.fetch_add(1, std::memory_order_relaxed);
            }
        });
    }

    std::atomic<long long> consumed{0};
    std::atomic<long long> sum{0};
    std::vector<std::thread> consumer_threads;
    for (int i = 0; i < consumers; ++i) {
        consumer_threads.emplace_back([&] {
            while (const auto value = queue.pop()) {
                consumed.fetch_add(1, std::memory_order_relaxed);
                sum.fetch_add(*value, std::memory_order_relaxed);
            }
        });
    }

    for (std::thread& thread : producer_threads) thread.join();
    queue.close();
    for (std::thread& thread : consumer_threads) thread.join();

    std::cout << "produced: " << produced.load(std::memory_order_relaxed) << '\\n';
    std::cout << "consumed: " << consumed.load(std::memory_order_relaxed) << '\\n';
    std::cout << "sum: " << sum.load(std::memory_order_relaxed) << '\\n';
    std::cout << "min: 0\\n";
    std::cout << "max: 0\\n";
    return 0;
}`,
      solution: `#include <atomic>
#include <condition_variable>
#include <cstddef>
#include <iostream>
#include <mutex>
#include <optional>
#include <queue>
#include <thread>
#include <vector>

class BoundedQueue {
public:
    explicit BoundedQueue(std::size_t capacity) : capacity_(capacity) {}

    bool push(int value) {
        std::unique_lock<std::mutex> lock(mutex_);
        not_full_.wait(lock, [&] { return closed_ || items_.size() < capacity_; });
        if (closed_) return false;
        items_.push(value);
        not_empty_.notify_one();
        return true;
    }

    std::optional<int> pop() {
        std::unique_lock<std::mutex> lock(mutex_);
        not_empty_.wait(lock, [&] { return closed_ || !items_.empty(); });
        if (items_.empty()) return std::nullopt;
        const int value = items_.front();
        items_.pop();
        not_full_.notify_one();
        return value;
    }

    void close() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            closed_ = true;
        }
        not_empty_.notify_all();
        not_full_.notify_all();
    }

private:
    std::mutex mutex_;
    std::condition_variable not_empty_;
    std::condition_variable not_full_;
    std::queue<int> items_;
    std::size_t capacity_;
    bool closed_ = false;
};

struct Stats {
    long long sum = 0;
    long long count = 0;
    bool has = false;
    int min = 0;
    int max = 0;
};

int main() {
    std::size_t capacity = 0;
    int producers = 0;
    int consumers = 0;
    int n = 0;
    if (!(std::cin >> capacity >> producers >> consumers >> n)) return 0;
    if (producers <= 0 || consumers <= 0 || n < 0) return 0;

    std::vector<int> values(static_cast<std::size_t>(n));
    for (int& value : values) {
        std::cin >> value;
    }

    BoundedQueue queue(capacity);
    std::atomic<std::size_t> next{0};
    std::atomic<long long> produced{0};

    std::vector<std::thread> producer_threads;
    producer_threads.reserve(static_cast<std::size_t>(producers));
    for (int i = 0; i < producers; ++i) {
        producer_threads.emplace_back([&] {
            while (true) {
                const std::size_t index = next.fetch_add(1, std::memory_order_relaxed);
                if (index >= values.size()) return;
                if (!queue.push(values[index])) return;
                produced.fetch_add(1, std::memory_order_relaxed);
            }
        });
    }

    std::vector<Stats> stats(static_cast<std::size_t>(consumers));
    std::vector<std::thread> consumer_threads;
    consumer_threads.reserve(static_cast<std::size_t>(consumers));
    for (int i = 0; i < consumers; ++i) {
        consumer_threads.emplace_back([&, i] {
            Stats local;
            while (const auto value = queue.pop()) {
                local.sum += *value;
                local.count += 1;
                if (!local.has) {
                    local.min = *value;
                    local.max = *value;
                    local.has = true;
                } else {
                    if (*value < local.min) local.min = *value;
                    if (*value > local.max) local.max = *value;
                }
            }
            stats[static_cast<std::size_t>(i)] = local;
        });
    }

    for (std::thread& thread : producer_threads) {
        thread.join();
    }
    queue.close();
    for (std::thread& thread : consumer_threads) {
        thread.join();
    }

    long long consumed = 0;
    long long sum = 0;
    bool has = false;
    int min = 0;
    int max = 0;
    for (const Stats& item : stats) {
        consumed += item.count;
        sum += item.sum;
        if (item.has) {
            if (!has) {
                min = item.min;
                max = item.max;
                has = true;
            } else {
                if (item.min < min) min = item.min;
                if (item.max > max) max = item.max;
            }
        }
    }

    std::cout << "produced: " << produced.load(std::memory_order_relaxed) << '\\n';
    std::cout << "consumed: " << consumed << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "min: " << min << '\\n';
    std::cout << "max: " << max << '\\n';
    return 0;
}`,
      hint:
        "push 的谓词是 closed_ 或 size 小于 capacity，pop 的谓词是 closed_ 或非空。关闭时先在锁内改标志，再在锁外对两个条件变量 notify_all。消费者退出条件不是「队列空了」，而是「队列已关闭且为空」。统计按消费者各自累加，join 后再合并，避免共享累加器。",
      success:
        "你让等待有了明确的终点：生产者不会被满队列永久卡住，消费者不会在关闭后漏掉剩余元素，统计也不依赖谁先抢到锁。",
      tests: [
        {
          name: "小容量下的多生产者",
          stdin: "2 2 2 6\n1 2 3 4 5 6\n",
          expected: "produced: 6\nconsumed: 6\nsum: 21\nmin: 1\nmax: 6\n",
        },
        {
          name: "单元素与负数",
          stdin: "1 1 1 1\n-7\n",
          expected: "produced: 1\nconsumed: 1\nsum: -7\nmin: -7\nmax: -7\n",
        },
        {
          name: "容量充足时也要正确关闭",
          stdin: "10 2 1 5\n10 -3 0 7 2\n",
          expected: "produced: 5\nconsumed: 5\nsum: 16\nmin: -3\nmax: 10\n",
        },
        {
          name: "综合：容量一与多消费者竞速",
          stdin:
            "1 4 4 20\n-5 -4 -3 -2 -1 0 1 2 3 4 5 6 7 8 9 10 -10 -20 100 -100\n",
          expected: "produced: 20\nconsumed: 20\nsum: 10\nmin: -100\nmax: 100\n",
        },
        {
          name: "综合：大容量与对称正负值",
          stdin:
            "64 3 2 15\n1000000 -999999 500000 -500000 250000 -250000 125000 -125000 62500 -62500 313 -313 7 -7 0\n",
          expected:
            "produced: 15\nconsumed: 15\nsum: 1\nmin: -999999\nmax: 1000000\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "notify 为什么常放在锁外",
      },
      {
        type: "p",
        text: "被唤醒的线程必须重新拿到 mutex 才能从 wait 返回。如果通知线程还持有锁，被唤醒者会立刻阻塞在加锁上，通知线程继续做自己的事，双方多了一次无谓的上下文切换。把 notify 放到解锁之后，被唤醒者可以直接拿到锁，延迟更低。但有一个前提：状态修改必须在锁内完成，否则会出现「改了状态但还没通知，另一个线程看到旧状态继续睡」的窗口。稳妥的写法是用一个小作用域包住锁，出了作用域再通知。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "并发测试只断言与顺序无关的量",
        text: "总数、总和、最小值、最大值都是输入的函数，适合做精确断言；「谁先消费」「每个消费者各拿几个」依赖调度，不能写进 expected。用确定性的聚合结果验证协议，再用 TSan 与压力循环覆盖时序。",
      },
    ],
    quiz: [
      {
        q: "condition_variable::wait 的谓词版本为什么不能用 if 代替？",
        options: [
          "if 不能读取共享变量",
          "wait 可能虚假唤醒，且通知可能先于等待，必须循环检查",
          "if 会让编译器优化掉锁",
          "谓词版本会自动扩容队列",
        ],
        answer: 1,
        explanation:
          "wait 可能在没有通知的情况下返回，也可能在进入等待前通知已经发生。谓词版本内部用 while 循环反复检查，确保只有条件真正成立才继续。if 只检查一次，线程可能在条件不成立时进入临界区。",
      },
      {
        q: "有界队列关闭时，为什么通常要对两个条件变量都 notify_all？",
        options: [
          "因为 notify_one 会抛异常",
          "因为关闭是全局状态变化，生产者和消费者都可能正在等待",
          "因为 notify_all 比 notify_one 快",
          "因为条件变量必须成对通知",
        ],
        answer: 1,
        explanation:
          "关闭会让「等空位」的生产者与「等元素」的消费者都需要醒来退出。只通知一个等待队列，另一侧可能永久睡眠。关闭是一次性事件，notify_all 的额外唤醒成本可以接受。",
      },
    ],
    interview: [
      {
        q: "设计一个有界阻塞队列，如何保证关闭时不丢数据、不永久阻塞？",
        a: "共享状态放在 mutex 保护下：队列、容量、closed 标志。push 在 closed 或未满时通过谓词等待，closed 后返回失败；pop 在 closed 或非空时通过谓词等待，closed 且为空才返回空。close 在锁内置位，然后对 not_full 与 not_empty 都 notify_all，确保两侧等待者都被唤醒。调用方的顺序是：先停止并 join 生产者，再 close，最后 join 消费者，这样关闭前所有元素都已入队，消费者会把剩余元素取完。close 要幂等，重复调用不能破坏状态。",
      },
      {
        q: "条件变量相关的线上卡死，通常由哪些错误造成？如何排查？",
        a: "常见错误有四类：wait 没带谓词，虚假唤醒后读到不合法状态；修改条件时没持锁，通知与检查之间出现窗口；忘记在关闭时 notify_all，某一侧永远等待；join 顺序错误，消费者在关闭前就退出或生产者永远等不到空位。排查时先抓线程栈，看等待停在哪个条件变量、对应的 mutex 由谁持有，再检查共享状态的最后修改者与通知路径。用 TSan 可以抓部分数据竞争，但逻辑上的丢失唤醒仍要靠代码审查与可复现的协议测试。",
      },
    ],
  },
];
