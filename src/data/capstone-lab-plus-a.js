// Native Lab · 综合挑战扩展包 A。
// 前四课归入 curriculum.js 的 capstone-language（语言与算法挑战），
// 后两课归入 capstone-systems（系统与边界挑战）。
// 所有练习都是纯 C++20 的 stdin/stdout 程序；JNI 回调课用注册表与预算模拟
// 跨语言边界，崩溃解析课用符号区间模拟符号化，都不需要 Android 运行时。
export const CAPSTONE_LAB_PLUS_A_LESSONS = [
  {
    id: "capstone-lru",
    trackId: "capstone",
    module: "语言与算法挑战",
    title: "挑战：LRU 缓存的命中、失效与淘汰",
    subtitle: "用哈希表加双向链表，把 O(1) 的读、写、淘汰放进同一条状态机。",
    difficulty: 2,
    minutes: 38,
    tags: ["LRU", "hash", "list", "cache", "iterator"],
    objectives: [
      "用哈希表定位节点、用双向链表维护新鲜度",
      "实现 GET 命中后的顺序提升与 PUT 的插入淘汰",
      "处理容量为 0、重复写入与重复淘汰的边界",
      "用命中数、未命中数与淘汰数解释缓存行为",
    ],
    concepts: [
      { type: "h", text: "两条结构，各管一件事" },
      {
        type: "p",
        text: "LRU 让最近被访问的条目留在缓存里。哈希表负责 O(1) 定位，双向链表负责 O(1) 调整顺序：表头是最近使用，表尾是最久未用。命中时把节点从原位置摘下来挂到表头，插入新键时也挂到表头，容量满时从表尾摘除。三个动作都只改指针，不搬动元素，因此单次操作是常数时间。",
      },
      {
        type: "code",
        title: "把 key 与 value 一起放进节点",
        code: `using Node = std::pair<int, int>;                 // key, value
std::list<Node> order_;                          // front = MRU
std::unordered_map<int, std::list<Node>::iterator> table_;

// 命中：O(1) 提升到表头
order_.splice(order_.begin(), order_, it->second);
// 淘汰：摘掉表尾并同步清理哈希表
table_.erase(order_.back().first);
order_.pop_back();`,
      },
      {
        type: "p",
        text: "顺序信息必须和值放在同一个节点里。如果链表只存 key，值还要再查一次哈希表，命中路径多一次间接访问；如果链表只存 value，哈希表就必须保存节点地址才能提升顺序，迭代器一旦失效就会崩溃。这里选择在节点里同时保存 key 与 value，哈希表存 key 到链表迭代器的映射。std::list 的 splice 只改链接关系，不使任何迭代器失效，正好对应这个需求。",
      },
      {
        type: "table",
        headers: ["操作", "要做的事", "复杂度"],
        rows: [
          ["GET 命中", "取值并把节点 splice 到表头", "O(1)"],
          ["GET 未命中", "未命中计数加一，返回 -1", "O(1)"],
          ["PUT 新键", "表头插入，必要时先淘汰表尾", "O(1)"],
          ["PUT 旧键", "改值并提升，不改变容量", "O(1)"],
        ],
      },
      {
        type: "p",
        text: "GET 既是读也是写：它改变了条目的新鲜度。如果只读不提升，链表会退化成插入顺序，冷数据永远不被淘汰。真实系统中，扫描型查询会污染缓存，所以有些实现把 GET 拆成 peek 与 touch，让调用方决定是否提升。本挑战统一采用提升语义，保持行为可预测，也让测试只需要观察输出顺序。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "迭代器失效是这里唯一的深坑",
        text: "unordered_map 的 rehash 只影响它自己的迭代器，不会影响 list 节点；真正危险的是保存了 list 迭代器后又删除了对应节点。任何 erase 之后都必须同步清理哈希表，否则下一次 GET 会解引用悬垂迭代器。",
      },
      {
        type: "p",
        text: "未命中时不能创建空节点，否则缓存会被无效条目挤满；重复 PUT 同一个 key 时也不能先删再插，否则迭代器需要重建，还多一次内存分配。容量为 0 时所有 PUT 都是空操作，GET 永远返回 -1，这不是特例，而是契约的一部分。把这些分支写在接口上，比在调用处补救可靠。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么不用时间戳排序" },
      {
        type: "p",
        text: "给每个条目记访问时间戳，淘汰时找最小值，思路直观但代价高：找最小值要么线性扫描，要么维护堆，堆里的旧时间戳在命中后还需要惰性删除。哈希表加双向链表把提升和淘汰都压到 O(1)，本质是用额外的链表指针换取顺序维护的确定性。代价是每个节点多两个指针，内存更高。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测命中率，再换策略",
        text: "LRU 对循环扫描几乎没有抵抗力：工作集略大于容量时，每次访问都会淘汰下一次要用的条目，命中率接近零。遇到这种负载，LFU、LRU-K 或 Clock 往往更合适。先用真实访问序列统计命中率，再决定是否值得增加复杂度。",
      },
      {
        type: "p",
        text: "并发场景很少给整张表加一把大锁，更常见的做法是分片：按 key 的哈希值拆成若干独立分片，每片自带锁和链表，锁竞争随分片数下降。分片会让全局淘汰变得不精确，但缓存本来就是近似结构，稍微不精确换来吞吐通常值得。另一种思路是 Clock：用环形数组加引用位近似 LRU，避免链表指针和频繁 splice，在页缓存里很常见。",
      },
    ],
    quiz: [
      {
        q: "GET 命中后，LRU 缓存必须执行的关键动作是？",
        options: [
          "把命中的节点移动到链表头部",
          "把命中的条目复制一份到表头",
          "删除表尾节点以腾出空间",
          "重新计算所有条目的时间戳",
        ],
        answer: 0,
        explanation:
          "命中代表该条目成为最近使用，必须把对应节点 splice 到表头；复制会产生重复条目，删表尾则会在未满时误淘汰。",
      },
      {
        q: "容量为 0 时，下面哪种行为符合本挑战的契约？",
        options: [
          "PUT 正常插入，GET 可以命中",
          "PUT 不插入任何条目，GET 全部未命中",
          "容量为 0 属于非法输入，程序应退出",
          "自动把容量提升为 1",
        ],
        answer: 1,
        explanation:
          "容量为 0 是合法边界：没有空间可放条目，PUT 静默无效，GET 一律未命中并计入 misses，不应崩溃或偷偷扩容。",
      },
    ],
    interview: [
      {
        q: "LRU 为什么用哈希表加双向链表，而不是只用一个有序结构？",
        a: "哈希表提供 O(1) 的 key 定位，双向链表提供 O(1) 的顺序调整与尾部淘汰。若用堆或有序表，命中后的顺序更新需要 O(log n)，且要处理惰性删除。两者组合让 GET、PUT、淘汰都是常数时间，代价是每个条目多两个链表指针，以及需要保证两套结构同步更新。",
      },
      {
        q: "线上缓存命中率突然下降，你会怎么排查？",
        a: "先确认流量模式是否变化，例如新增了全表扫描或批量导出；再看工作集大小是否超过容量，淘汰率是否同步上升；然后检查 key 是否被加了随机前缀导致复用率下降。若确认是扫描污染，可考虑把大扫描隔离到单独缓存、降低其优先级，或改用能抵抗扫描的策略，并用分片控制锁竞争。",
      },
    ],
    exercise: {
      title: "模拟 LRU 缓存",
      brief:
        "读取容量与操作序列，模拟一个 LRU 缓存，输出每次 GET 的结果和最终统计。",
      requirements: [
        "第一行容量 capacity，第二行操作数 m，随后 m 行是 GET key 或 PUT key value",
        "GET 命中时输出值并把该键提升为最近使用，未命中输出 -1 并计入 misses",
        "PUT 已存在的键只更新值并提升，不增加条目数",
        "容量不足时淘汰最久未使用的键；容量为 0 时 PUT 不产生任何条目",
        "每条 GET 结果单独一行，最后依次输出 hits、misses、evictions、size",
      ],
      starter: `#include <iostream>
#include <list>
#include <string>
#include <unordered_map>

class LruCache {
public:
    explicit LruCache(int capacity) : capacity_(capacity) {}

    int get(int key) {
        (void)key;
        // TODO: 命中时提升顺序并返回值，未命中返回 -1
        return -1;
    }

    void put(int key, int value) {
        if (capacity_ <= 0) return;
        (void)key;
        (void)value;
        // TODO: 已存在则更新并提升，不存在则插入，必要时淘汰最旧
    }

    int hits() const { return hits_; }
    int misses() const { return misses_; }
    int evictions() const { return evictions_; }
    int size() const { return static_cast<int>(table_.size()); }

private:
    int capacity_;
    std::list<int> order_;
    std::unordered_map<int, std::pair<int, std::list<int>::iterator>> table_;
    int hits_ = 0;
    int misses_ = 0;
    int evictions_ = 0;
};

int main() {
    int capacity = 0;
    int operations = 0;
    if (!(std::cin >> capacity >> operations)) return 0;

    LruCache cache(capacity);
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "GET") {
            int key = 0;
            std::cin >> key;
            std::cout << cache.get(key) << '\\n';
        } else if (op == "PUT") {
            int key = 0;
            int value = 0;
            std::cin >> key >> value;
            cache.put(key, value);
        }
    }

    std::cout << "hits: " << cache.hits() << '\\n';
    std::cout << "misses: " << cache.misses() << '\\n';
    std::cout << "evictions: " << cache.evictions() << '\\n';
    std::cout << "size: " << cache.size() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <list>
#include <string>
#include <unordered_map>

class LruCache {
public:
    explicit LruCache(int capacity) : capacity_(capacity) {}

    int get(int key) {
        auto it = table_.find(key);
        if (it == table_.end()) {
            ++misses_;
            return -1;
        }
        ++hits_;
        order_.splice(order_.begin(), order_, it->second.second);
        return it->second.first;
    }

    void put(int key, int value) {
        if (capacity_ <= 0) return;
        auto it = table_.find(key);
        if (it != table_.end()) {
            it->second.first = value;
            order_.splice(order_.begin(), order_, it->second.second);
            return;
        }
        if (static_cast<int>(table_.size()) == capacity_) {
            const int victim = order_.back();
            order_.pop_back();
            table_.erase(victim);
            ++evictions_;
        }
        order_.push_front(key);
        table_[key] = {value, order_.begin()};
    }

    int hits() const { return hits_; }
    int misses() const { return misses_; }
    int evictions() const { return evictions_; }
    int size() const { return static_cast<int>(table_.size()); }

private:
    int capacity_;
    std::list<int> order_;
    std::unordered_map<int, std::pair<int, std::list<int>::iterator>> table_;
    int hits_ = 0;
    int misses_ = 0;
    int evictions_ = 0;
};

int main() {
    int capacity = 0;
    int operations = 0;
    if (!(std::cin >> capacity >> operations)) return 0;

    LruCache cache(capacity);
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "GET") {
            int key = 0;
            std::cin >> key;
            std::cout << cache.get(key) << '\\n';
        } else if (op == "PUT") {
            int key = 0;
            int value = 0;
            std::cin >> key >> value;
            cache.put(key, value);
        }
    }

    std::cout << "hits: " << cache.hits() << '\\n';
    std::cout << "misses: " << cache.misses() << '\\n';
    std::cout << "evictions: " << cache.evictions() << '\\n';
    std::cout << "size: " << cache.size() << '\\n';
    return 0;
}`,
      hint: "哈希表里存 key 到链表迭代器的映射，链表节点同时保存 key 与 value。命中时用 list::splice 把节点挪到头部，淘汰时先取 tail 的 key，再同时删除链表节点和哈希表项。",
      success: "你完成了一个 O(1) 的 LRU。下一关把同样的状态管理搬到固定容量的环形缓冲区上。",
      tests: [
        {
          name: "命中与两次淘汰",
          stdin: "2\n9\nPUT 1 1\nPUT 2 2\nGET 1\nPUT 3 3\nGET 2\nPUT 4 4\nGET 1\nGET 3\nGET 4\n",
          expected:
            "1\n-1\n-1\n3\n4\nhits: 3\nmisses: 2\nevictions: 2\nsize: 2\n",
        },
        {
          name: "容量为一",
          stdin: "1\n5\nPUT 1 5\nGET 1\nPUT 2 6\nGET 1\nGET 2\n",
          expected: "5\n-1\n6\nhits: 2\nmisses: 1\nevictions: 1\nsize: 1\n",
        },
        {
          name: "容量为零",
          stdin: "0\n4\nGET 7\nPUT 1 1\nGET 1\nPUT 2 2\n",
          expected: "-1\n-1\nhits: 0\nmisses: 2\nevictions: 0\nsize: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-ring-buffer",
    trackId: "capstone",
    module: "语言与算法挑战",
    title: "挑战：单生产者单消费者环形缓冲区",
    subtitle: "不搬数据、不分配节点，只用三个下标就让队列首尾相接。",
    difficulty: 2,
    minutes: 35,
    tags: ["ring-buffer", "queue", "modulo", "SPSC", "cache"],
    objectives: [
      "用 head、size 与容量描述环形缓冲区的完整状态",
      "实现回绕、满队列拒绝与空队列出队",
      "区分覆盖旧数据与拒绝写入两种策略",
      "为单生产者单消费者场景设计无锁边界",
    ],
    concepts: [
      { type: "h", text: "三个变量描述一个环" },
      {
        type: "p",
        text: "环形缓冲区把一段连续内存当成首尾相接的环。只要维护三个量：起始下标 head、当前元素个数 size、容量 capacity，就能推出写入位置 (head + size) % capacity 和尾部位置 head。push 在尾部写、size 加一；pop 从头部读、head 前移、size 减一。整个过程不搬运元素，也不分配节点，非常适合音频、日志与网络收包这类高频短消息场景。",
      },
      {
        type: "code",
        title: "取模是唯一的索引运算",
        code: `bool push(int value) {
    if (size_ == capacity()) return false;       // 满
    slots_[(head_ + size_) % capacity()] = value;
    ++size_;
    return true;
}

bool pop(int& value) {
    if (size_ == 0) return false;                // 空
    value = slots_[head_];
    head_ = (head_ + 1) % capacity();
    --size_;
    return true;
}`,
      },
      {
        type: "p",
        text: "取模是唯一的热点。容量取 2 的幂时，可以把 % capacity 换成 & (capacity - 1)，编译器也会对常量容量做同样优化。若容量是任意值，取模的除法指令在极高频路径上仍有成本，可以改成先加一再判断是否越界归零。两种写法语义相同，差别只在分支预测与常数因子，先用可读版本把逻辑写对，再根据性能剖析决定是否改写。",
      },
      {
        type: "table",
        headers: ["状态", "判据", "动作"],
        rows: [
          ["空", "size 为 0", "pop 失败，计入 empty"],
          ["未满", "size 小于 capacity", "push 写入并递增 size"],
          ["已满", "size 等于 capacity", "拒绝写入或覆盖队首"],
          ["回绕", "写入下标越过末尾", "取模回到 0"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "容量为 0 不是崩溃点",
        text: "容量为 0 时任何 push 都应失败，任何 pop 都应返回空，程序不能做除零或越界访问。内部可以只分配一个元素兜底，但对外语义必须严格按容量 0 处理。",
      },
      {
        type: "p",
        text: "满队列时有两种完全不同的策略：拒绝写入，让生产者感知背压；或者覆盖最旧元素，保证总是保留最新数据。前者适合不能丢数据的命令队列，后者适合只关心最新状态的传感器采样。策略必须写进接口名或文档，最忌讳的是实现悄悄覆盖而调用方以为写入成功，这种错误在压测时才会暴露。",
      },
      {
        type: "p",
        text: "单生产者单消费者是环形缓冲区最经典的并发场景。生产者只写 tail 和槽位，消费者只读 head 和槽位，两者用原子变量加 acquire/release 配对，就不需要互斥锁。要注意 head 与 tail 若落在同一条缓存行，会互相使缓存行失效，把两个下标各自按 64 字节对齐能显著减少伪共享。多生产者时这套推理不再成立，需要 CAS 或额外的序号机制。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "把 head 和 size 换成 head 与 tail 也很常见，此时满与空都会表现为 head 等于 tail，必须牺牲一个槽位或额外维护计数来区分。牺牲槽位的写法让有效容量变成 capacity 减一，接口文档如果没写清楚，调用方会以为容量是 capacity。维护 size 的写法没有这个歧义，代价是多一个变量和一次读写。两者没有绝对优劣，关键是让不变式在类型和注释里显式可见。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "覆盖策略会掩盖背压",
        text: "如果队列满时静默覆盖最旧元素，生产者永远看不到失败信号，上游会持续以高于消费能力的速率写入，延迟在队列内部累积而不被察觉。选择覆盖策略时，必须同时上报覆盖次数，否则问题会以数据错乱的形式出现在下游。",
      },
      {
        type: "p",
        text: "环形缓冲区的性能优势来自缓存局部性：连续内存、顺序访问、没有链表指针追逐。它也有明显上限：容量固定，扩容必须重新分配并搬运数据，真实系统通常用分段环或多级队列规避。测试时除了常规的满与空，还要专门构造跨越末尾的写入序列，以及在满和空之间反复切换的序列，这两类用例最容易暴露下标错误。",
      },
    ],
    quiz: [
      {
        q: "环形缓冲区中，下一次写入的位置应该由什么决定？",
        options: [
          "只由 head 决定",
          "由 size 减一决定",
          "由 head 加 size 再对容量取模决定",
          "由最后一个被弹出的元素决定",
        ],
        answer: 2,
        explanation:
          "head 指向队首，size 是当前元素个数，队尾之后的位置就是 (head + size) % capacity，这也是唯一正确的写入位置。",
      },
      {
        q: "队列满时静默覆盖最旧元素的主要风险是什么？",
        options: [
          "数组会越界",
          "生产者失去背压信号，上游持续超速写入",
          "取模运算变慢",
          "容量会自动扩大",
        ],
        answer: 1,
        explanation:
          "覆盖策略让 push 永远成功，生产者无法感知消费能力不足，积压被隐藏在覆盖次数里，最终表现为下游数据缺失或延迟失真。",
      },
    ],
    interview: [
      {
        q: "SPSC 环形缓冲区为什么可以做到无锁？",
        a: "生产者只修改写入下标，消费者只修改读取下标，槽位在所有权的交接点上通过 acquire/release 建立先后关系。生产者发布数据后再更新写入下标，消费者读到新下标后一定能看到已写入的数据。因为每一端只有一个线程修改自己的下标，不存在写写竞争，所以不需要互斥锁；多生产者时同一下标会被并发修改，这个前提就不成立了。",
      },
      {
        q: "环形缓冲区满了，你会选择拒绝还是覆盖？",
        a: "取决于数据语义。命令、事务、日志这类不能丢的记录必须拒绝写入并把背压传回上游；传感器最新值、画面帧这类只关心当前状态的场景可以覆盖旧值。无论选哪种，都要把策略写进接口并统计拒绝或覆盖次数，否则故障会从明确的失败变成难以定位的数据缺失。",
      },
    ],
    exercise: {
      title: "统计环形缓冲区的进出",
      brief:
        "读取容量与操作序列，模拟固定容量的环形缓冲区，输出每次 POP 的结果与最终统计。",
      requirements: [
        "第一行容量 capacity 与操作数 m，随后 m 行是 PUSH x 或 POP",
        "PUSH 在未满时写入队尾；已满时拒绝写入并计入 rejected，不覆盖旧数据",
        "POP 在非空时输出队首元素；为空时输出 empty 并计入 empty_pops",
        "写入位置必须用 head 与 size 推导，保证跨越数组末尾后顺序仍然正确",
        "最后依次输出 pushed、popped、rejected、empty_pops、size 五行统计",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

class RingBuffer {
public:
    explicit RingBuffer(int capacity) : slots_(capacity > 0 ? capacity : 1) {}

    bool push(int value) {
        (void)value;
        // TODO: 满时拒绝并计数，否则写入 (head + size) % capacity
        return false;
    }

    bool pop(int& value) {
        (void)value;
        // TODO: 空时计数并返回 false，否则取出队首并前移 head
        return false;
    }

    int capacity() const { return static_cast<int>(slots_.size()); }
    int size() const { return size_; }
    int pushed() const { return pushed_; }
    int popped() const { return popped_; }
    int rejected() const { return rejected_; }
    int emptyPops() const { return emptyPops_; }

private:
    std::vector<int> slots_;
    int head_ = 0;
    int size_ = 0;
    int pushed_ = 0;
    int popped_ = 0;
    int rejected_ = 0;
    int emptyPops_ = 0;
};

int main() {
    int capacity = 0;
    int operations = 0;
    if (!(std::cin >> capacity >> operations)) return 0;

    RingBuffer buffer(capacity);
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "PUSH") {
            int value = 0;
            std::cin >> value;
            buffer.push(value);
        } else if (op == "POP") {
            int value = 0;
            if (buffer.pop(value)) {
                std::cout << value << '\\n';
            } else {
                std::cout << "empty\\n";
            }
        }
    }

    std::cout << "pushed: " << buffer.pushed() << '\\n';
    std::cout << "popped: " << buffer.popped() << '\\n';
    std::cout << "rejected: " << buffer.rejected() << '\\n';
    std::cout << "empty_pops: " << buffer.emptyPops() << '\\n';
    std::cout << "size: " << buffer.size() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

class RingBuffer {
public:
    explicit RingBuffer(int capacity) : slots_(capacity > 0 ? capacity : 1) {}

    bool push(int value) {
        if (size_ == capacity()) {
            ++rejected_;
            return false;
        }
        slots_[(head_ + size_) % capacity()] = value;
        ++size_;
        ++pushed_;
        return true;
    }

    bool pop(int& value) {
        if (size_ == 0) {
            ++emptyPops_;
            return false;
        }
        value = slots_[head_];
        head_ = (head_ + 1) % capacity();
        --size_;
        ++popped_;
        return true;
    }

    int capacity() const { return static_cast<int>(slots_.size()); }
    int size() const { return size_; }
    int pushed() const { return pushed_; }
    int popped() const { return popped_; }
    int rejected() const { return rejected_; }
    int emptyPops() const { return emptyPops_; }

private:
    std::vector<int> slots_;
    int head_ = 0;
    int size_ = 0;
    int pushed_ = 0;
    int popped_ = 0;
    int rejected_ = 0;
    int emptyPops_ = 0;
};

int main() {
    int capacity = 0;
    int operations = 0;
    if (!(std::cin >> capacity >> operations)) return 0;

    RingBuffer buffer(capacity);
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "PUSH") {
            int value = 0;
            std::cin >> value;
            buffer.push(value);
        } else if (op == "POP") {
            int value = 0;
            if (buffer.pop(value)) {
                std::cout << value << '\\n';
            } else {
                std::cout << "empty\\n";
            }
        }
    }

    std::cout << "pushed: " << buffer.pushed() << '\\n';
    std::cout << "popped: " << buffer.popped() << '\\n';
    std::cout << "rejected: " << buffer.rejected() << '\\n';
    std::cout << "empty_pops: " << buffer.emptyPops() << '\\n';
    std::cout << "size: " << buffer.size() << '\\n';
    return 0;
}`,
      hint: "写入位置永远是 (head + size) % capacity，不要另外维护 tail，否则回绕时两个变量容易不一致。容量为 0 时内部至少保留一个槽位，但所有操作都应按容量 0 拒绝。",
      success: "你让队列在不搬动任何元素的情况下循环起来了。下一关转向字符串，用前缀函数消除重复比较。",
      tests: [
        {
          name: "跨越末尾的回绕",
          stdin:
            "3\n10\nPUSH 1\nPUSH 2\nPOP\nPOP\nPUSH 3\nPUSH 4\nPUSH 5\nPOP\nPOP\nPOP\n",
          expected: "1\n2\n3\n4\n5\npushed: 5\npopped: 5\nrejected: 0\nempty_pops: 0\nsize: 0\n",
        },
        {
          name: "满队列拒绝写入",
          stdin:
            "2\n7\nPUSH 5\nPUSH 6\nPUSH 7\nPOP\nPUSH 8\nPOP\nPOP\n",
          expected: "5\n6\n8\npushed: 3\npopped: 3\nrejected: 1\nempty_pops: 0\nsize: 0\n",
        },
        {
          name: "容量为一与空弹出",
          stdin: "1\n6\nPUSH 9\nPOP\nPUSH 10\nPUSH 11\nPOP\nPOP\n",
          expected:
            "9\n10\nempty\npushed: 2\npopped: 2\nrejected: 1\nempty_pops: 1\nsize: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-string-algo",
    trackId: "capstone",
    module: "语言与算法挑战",
    title: "挑战：KMP 前缀函数与重叠匹配",
    subtitle: "把已经匹配的前缀留下来，让每次失配都跳到位而不是从头再来。",
    difficulty: 3,
    minutes: 40,
    tags: ["KMP", "string", "prefix-function", "matching", "complexity"],
    objectives: [
      "构造模式串的前缀函数并解释每一项的含义",
      "用失配跳转把匹配复杂度降到线性",
      "正确处理重叠匹配与模式长于文本的边界",
      "比较朴素匹配与 KMP 的最坏情况代价",
    ],
    concepts: [
      { type: "h", text: "朴素匹配为什么会退化" },
      {
        type: "p",
        text: "朴素匹配在每个起点逐字符比较，失配后只把起点右移一位。文本是大量重复字符、模式又几乎匹配时，每一轮都要比较接近模式长度次，最坏复杂度是文本长度乘模式长度。KMP 的观察是：失配发生时，已经读过的这一段文本其实包含信息，可以据此决定模式最多能右移多少，而不必回退文本指针。",
      },
      {
        type: "code",
        title: "前缀函数：自己和自己匹配",
        code: `std::vector<int> prefixFunction(const std::string& pattern) {
    std::vector<int> pi(pattern.size(), 0);
    for (std::size_t i = 1; i < pattern.size(); ++i) {
        int j = pi[i - 1];
        while (j > 0 && pattern[i] != pattern[j]) j = pi[j - 1];
        if (pattern[i] == pattern[j]) ++j;
        pi[i] = j;
    }
    return pi;
}`,
      },
      {
        type: "p",
        text: "pi[i] 的定义是：子串 pattern[0..i] 的最长真前缀，同时也是它的后缀，这个前缀的长度就是 pi[i]。真前缀不能等于整个子串，所以 pi[0] 永远是 0。构造时复用前一项：新字符能接上长度为 j 的前缀就加一；接不上就沿 pi[j 减一] 回退，直到接上或退到 0。整个过程 i 只前进，j 的总回退量不超过总前进量，所以是线性的。",
      },
      {
        type: "table",
        headers: ["模式", "pi 数组", "含义"],
        rows: [
          ["aba", "0 0 1", "前缀 a 同时是后缀 a"],
          ["abab", "0 0 1 2", "前缀 ab 同时是后缀 ab"],
          ["aaaa", "0 1 2 3", "每多一个 a，可复用长度加一"],
          ["abc", "0 0 0", "没有任何非空真前缀等于后缀"],
        ],
      },
      {
        type: "p",
        text: "匹配阶段维护一个指针 j 表示当前已匹配的模式前缀长度。读入文本字符后，若与 pattern[j] 相等就推进 j；若 j 达到模式长度，说明找到一个匹配，记录起点为 i 减模式长度加一，然后令 j 等于 pi[j 减一]，继续寻找可能的重叠匹配。这一步是重叠匹配的关键：不重置为 0，而是保留最长的可行前缀。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "重叠匹配不是重复计数",
        text: "文本 aaaa 中模式 aa 出现在下标 0、1、2，三个位置互相重叠但都是合法匹配。若找到一次就把 j 清零，会漏掉后两个。竞赛题与日志脱敏都经常要求输出全部起点，必须用 pi 回退而不是直接归零。",
      },
      {
        type: "p",
        text: "边界条件决定实现是否健壮：模式为空时前缀函数为空，匹配结果也为空；模式比文本长时不可能匹配，但仍应输出按模式计算出的 pi；文本或模式包含空格时不能用 operator>> 直接读，需要 getline。这些分支不复杂，却最容易在测试里漏掉，写代码前先把它们列成检查表。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "与 KMP 并列的还有 Z 函数：z[i] 表示从 i 开始的后缀与整个串的最长公共前缀长度。Z 函数同样线性，且在某些拼接类问题上更直观，例如把模式、分隔符、文本拼成一个串，所有 z 值等于模式长度的位置就是匹配点。两者可以互相转换，选哪个取决于问题里「前缀」与「后缀」哪个概念更自然。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "分隔符必须不会出现在输入里",
        text: "拼接法要选一个不在字符集内的分隔符。如果文本是任意字节，任何字节都可能出现，拼接会制造跨边界的假匹配。此时应改用带边界检查的匹配，或选择字符集之外的编码方式。",
      },
      {
        type: "p",
        text: "流式场景下 KMP 还有个天然优势：它只需要保留模式与当前匹配长度，文本可以边读边处理，不必一次性放进内存。处理超大日志或网络流时，这比需要随机访问的算法更实用。代价是每次只能前进一个字符，无法利用 SIMD 做多字符并行比较，工业级实现往往先用 memchr 找到首字符候选，再用 KMP 或 Boyer-Moore 验证。",
      },
      {
        type: "p",
        text: "复杂度要分开看：预处理是模式长度的线性时间，匹配是文本长度的线性时间，额外空间是模式长度的数组。朴素算法在最好情况下反而是线性的，随机文本上平均也很快，KMP 的价值在于最坏情况可预测。标准库的 find 实现更复杂、常数更小，只有当需要自己控制预处理或流式处理时，手写 KMP 才更合适。",
      },
    ],
    quiz: [
      {
        q: "模式串 aba 的前缀函数 pi 是？",
        options: ["0 1 0", "0 1 1", "1 0 0", "0 0 1"],
        answer: 3,
        explanation:
          "pi[0] 为 0；ab 没有相等的真前缀后缀，pi[1] 为 0；aba 的前缀 a 等于后缀 a，pi[2] 为 1。",
      },
      {
        q: "匹配成功一次后，为了继续找重叠匹配，j 应该怎么更新？",
        options: [
          "j 清零，从下一个字符重新开始",
          "j 设为 pi[j 减一]，保留最长可行前缀",
          "j 设为模式长度减一",
          "文本指针回退模式长度个字符",
        ],
        answer: 1,
        explanation:
          "令 j 等于 pi[j 减一] 可以保留仍可能匹配的最长前缀，从而发现紧邻的重叠匹配；清零会漏掉重叠位置，回退文本指针则破坏线性复杂度。",
      },
    ],
    interview: [
      {
        q: "请解释前缀函数的递推为什么是线性的。",
        a: "构造时 i 从 1 走到 n 减一，每次循环 j 至多加一，而 while 里每次回退都会让 j 严格减小。j 的总增量不超过 n，总回退量也就不超过 n，因此 while 的总执行次数是线性的。匹配阶段同理：i 只前进，j 的增量由 i 的推进提供，回退总量受增量约束。两个阶段合起来是 O(n + m)。",
      },
      {
        q: "KMP 与 Boyer-Moore 各适合什么场景？",
        a: "KMP 适合需要流式处理、最坏情况可预测、或要复用前缀信息的场景，预处理只依赖模式，额外空间是 O(m)。Boyer-Moore 从模式尾部比较并利用坏字符与好后缀规则大跨度跳转，在自然语言等字符集较大的文本上平均性能更好，但最坏情况需要额外保证。工程里常先按首字符过滤候选，再在小候选集上做精确匹配。",
      },
    ],
    exercise: {
      title: "前缀函数与全部匹配位置",
      brief:
        "读取文本与模式，输出模式的前缀函数、所有匹配起点与匹配总数。",
      requirements: [
        "第一行读取文本，第二行读取模式，两者都是不含空格的字符串",
        "构造模式的前缀函数，按顺序输出为一行，格式为 pi: 后跟空格分隔的数值",
        "从左到右找出全部匹配起点，包含相互重叠的匹配，格式为 match: 后跟起点列表",
        "没有任何匹配时输出 match: none，但 pi 行仍要正常输出",
        "最后输出 count: 匹配总数",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

std::vector<int> buildPrefix(const std::string& pattern) {
    std::vector<int> pi(pattern.size(), 0);
    (void)pattern;
    // TODO: 用 pi[i - 1] 递推每个位置的最长相等前后缀长度
    return pi;
}

std::vector<int> search(const std::string& text, const std::string& pattern) {
    std::vector<int> matches;
    (void)text;
    (void)pattern;
    // TODO: 用前缀函数做失配跳转，记录所有重叠匹配的起点
    return matches;
}

int main() {
    std::string text;
    std::string pattern;
    if (!(std::cin >> text >> pattern)) return 0;

    const std::vector<int> pi = buildPrefix(pattern);
    const std::vector<int> matches = search(text, pattern);

    std::cout << "pi:";
    for (const int value : pi) std::cout << ' ' << value;
    std::cout << '\\n';

    std::cout << "match:";
    if (matches.empty()) {
        std::cout << " none";
    } else {
        for (const int position : matches) std::cout << ' ' << position;
    }
    std::cout << '\\n';
    std::cout << "count: " << matches.size() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

std::vector<int> buildPrefix(const std::string& pattern) {
    std::vector<int> pi(pattern.size(), 0);
    for (std::size_t i = 1; i < pattern.size(); ++i) {
        int j = pi[i - 1];
        while (j > 0 && pattern[i] != pattern[static_cast<std::size_t>(j)]) {
            j = pi[static_cast<std::size_t>(j - 1)];
        }
        if (pattern[i] == pattern[static_cast<std::size_t>(j)]) ++j;
        pi[i] = j;
    }
    return pi;
}

std::vector<int> search(const std::string& text, const std::string& pattern) {
    std::vector<int> matches;
    if (pattern.empty() || pattern.size() > text.size()) return matches;
    const std::vector<int> pi = buildPrefix(pattern);
    int j = 0;
    for (std::size_t i = 0; i < text.size(); ++i) {
        while (j > 0 && text[i] != pattern[static_cast<std::size_t>(j)]) {
            j = pi[static_cast<std::size_t>(j - 1)];
        }
        if (text[i] == pattern[static_cast<std::size_t>(j)]) ++j;
        if (static_cast<std::size_t>(j) == pattern.size()) {
            matches.push_back(static_cast<int>(i) - static_cast<int>(pattern.size()) + 1);
            j = pi[static_cast<std::size_t>(j - 1)];
        }
    }
    return matches;
}

int main() {
    std::string text;
    std::string pattern;
    if (!(std::cin >> text >> pattern)) return 0;

    const std::vector<int> pi = buildPrefix(pattern);
    const std::vector<int> matches = search(text, pattern);

    std::cout << "pi:";
    for (const int value : pi) std::cout << ' ' << value;
    std::cout << '\\n';

    std::cout << "match:";
    if (matches.empty()) {
        std::cout << " none";
    } else {
        for (const int position : matches) std::cout << ' ' << position;
    }
    std::cout << '\\n';
    std::cout << "count: " << matches.size() << '\\n';
    return 0;
}`,
      hint: "先写 buildPrefix：j 从 pi[i 减一] 开始，能接上就加一，接不上就沿 pi[j 减一] 回退。搜索时匹配成功不要清零 j，而是令 j 等于 pi[j 减一]。",
      success: "你掌握了用预处理换取确定性的经典套路。下一关把比较单位从字符换成二进制位。",
      tests: [
        {
          name: "重叠匹配",
          stdin: "ababababa\naba\n",
          expected: "pi: 0 0 1\nmatch: 0 2 4 6\ncount: 4\n",
        },
        {
          name: "全部重叠",
          stdin: "aaaa\naa\n",
          expected: "pi: 0 1\nmatch: 0 1 2\ncount: 3\n",
        },
        {
          name: "没有匹配",
          stdin: "hello\nxyz\n",
          expected: "pi: 0 0 0\nmatch: none\ncount: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-bitmap",
    trackId: "capstone",
    module: "语言与算法挑战",
    title: "挑战：位图、排名与位运算边界",
    subtitle: "用 64 位字压缩一亿个布尔值，同时回答存在性与前缀计数。",
    difficulty: 3,
    minutes: 42,
    tags: ["bitmap", "bitset", "popcount", "rank", "uint64"],
    objectives: [
      "用 64 位字把布尔集合压缩成连续位",
      "实现置位、清位、查询与小于 x 的排名",
      "避开移位 64 位与符号扩展的未定义行为",
      "用 popcount 与位扫描回答首尾元素位置",
    ],
    concepts: [
      { type: "h", text: "一位当一位用" },
      {
        type: "p",
        text: "布尔集合最直白的表示是一个字节存一个 bool，一亿个元素就要一百兆字节。位图把每个元素压成一位，同样规模只需十二点五兆字节，而且能整字读入缓存。下标 i 落在第 i 除 64 个字、第 i 取模 64 位上，置位就是按位或，清位就是按位与非，查询就是判断按位与是否为零。三类操作都是常数时间，没有分支，也没有指针追逐。",
      },
      {
        type: "code",
        title: "三个基本操作",
        code: `void set(int index)   { words_[index / 64] |= (1ULL << (index % 64)); }
void clear(int index) { words_[index / 64] &= ~(1ULL << (index % 64)); }
bool test(int index) const {
    return (words_[index / 64] & (1ULL << (index % 64))) != 0;
}`,
      },
      {
        type: "p",
        text: "排名 rank(x) 问的是小于 x 的元素里有多少个已被置位。它不能逐位累加，否则单次查询就退化成 O(n)。正确的做法是按字求和：先累加所有完整字的 popcount，最后一个不完整的字用低位掩码截断后再计数。掩码是 1 左移 rest 位再减一，rest 等于 0 时不能构造这个掩码，必须单独跳过，否则 1 左移 64 位是未定义行为。",
      },
      {
        type: "table",
        headers: ["操作", "实现要点", "代价"],
        rows: [
          ["SET", "目标字按位或掩码", "O(1)"],
          ["CLEAR", "目标字按位与非掩码", "O(1)"],
          ["TEST", "目标字按位与掩码后判零", "O(1)"],
          ["RANK", "整字 popcount 加末字掩码计数", "O(n / 64)"],
          ["FIRST/LAST", "扫描非零字再用位指令定位", "O(n / 64)"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "移位宽度是硬边界",
        text: "对 64 位无符号数左移 64 位是未定义行为，不是得到 0。所有掩码构造前都要确认位移量在 1 到 63 之间；下标取模 64 天然满足，但按 x 截断的掩码必须额外判断 rest 是否为零。",
      },
      {
        type: "p",
        text: "首元素与末元素位置可以借助标准位运算。首元素：找到第一个非零字，用 countr_zero 数出低位连续零的个数，加上字下标乘 64。末元素：从后往前找第一个非零字，用 bit_width 得到最高有效位的位置再减一。这两个函数在 C++20 的 bit 头文件里，编译器会映射到 rbit、clz 或 lzcnt 一类指令，比手写循环快得多，也更不容易写错。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "std::vector<bool> 是标准库里的特殊化容器，它把元素压成位，却也因此不能取元素地址，返回的是代理对象。代理对象在 auto 推导、范围 for 与模板泛型里经常出问题，例如 auto 拿到的是代理而不是 bool，绑定引用会编译失败。需要位级压缩又想要清晰语义时，自己封装一个字数组往往比使用 vector<bool> 更可控，接口可以显式提供 test、set、reset 与 count。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "popcount 通常是一条指令",
        text: "现代 x86 与 ARM 都提供单指令人口计数，编译器在开启对应目标特性后会直接生成。逐位循环不仅慢几十倍，还会阻止向量化。写完后用编译器资源管理器确认生成的指令，比凭感觉优化更可靠。",
      },
      {
        type: "p",
        text: "数据库与搜索引擎里的位图索引还会维护分层结构：每 64 位字之上再存每 512 位的计数，形成两级甚至三级前缀和，把 rank 从 O(n / 64) 降到接近 O(1)。更新时只需递增受影响的后缀计数，代价是写放大。压缩位图则把连续的 0 或 1 合并成容器，稀疏时用有序数组、稠密时用位图，查询时按容器类型分派，这就是 Roaring Bitmap 的基本思路。",
      },
      {
        type: "p",
        text: "位图还常被用作存在性过滤器：布隆过滤器用多个哈希位表示集合，允许假阳性但不允许假阴性，适合在磁盘或网络查询前挡掉绝大多数不存在。它和普通位图的区别在于一位对应多个哈希，删除困难，且无法枚举元素。理解这两类结构的取舍，才能在缓存穿透、去重和大规模集合交并里选对工具。",
      },
    ],
    quiz: [
      {
        q: "在 64 位字上构造低 rest 位掩码时，rest 等于 0 必须特殊处理，原因是？",
        options: [
          "0 会让按位与结果恒为 1",
          "rest 为 0 时字下标越界",
          "1 左移 64 位是未定义行为",
          "编译器会拒绝常量 1",
        ],
        answer: 2,
        explanation:
          "移位量必须小于类型宽度，1 左移 64 位在 C++ 中是未定义行为，可能得到原值或任意结果；rest 为 0 时应直接跳过末字计数。",
      },
      {
        q: "rank(x) 的高效实现依赖什么？",
        options: [
          "逐位检查每个下标",
          "按字累加 popcount，并对末字用掩码截断",
          "对集合做一次完整排序",
          "用哈希表记录每个元素",
        ],
        answer: 1,
        explanation:
          "整字直接 popcount 可以一次处理 64 位，末字只统计小于 x 的低位部分，因此单次 rank 是 O(n / 64) 而不是 O(n)。",
      },
    ],
    interview: [
      {
        q: "位图、哈希集合与有序数组分别适合什么场景？",
        a: "位图适合值域可控且较稠密的集合，内存是值域除以 8，查询与集合运算都极快，但值域大而稀疏时浪费严重。例如值域是一百亿而实际只有十万个元素，位图需要约一点二五吉字节，哈希集合只需几兆，却要为范围查询额外建结构。哈希集合适合稀疏、只关心存在性的场景，平均 O(1) 但常数和内存开销较大；有序数组适合需要范围查询、前驱后继或顺序遍历的场景，查询 O(log n)。选择时先看值域、基数与访问模式，折中方案是分块位图加有序索引，或者压缩位图。",
      },
      {
        q: "rank 查询能否做到近似常数时间？",
        a: "可以。在字级 popcount 之上再建一层前缀计数：每 512 位记录一次累计值，查询时先取粗粒度前缀，再对最多 8 个 64 位字做 popcount，复杂度就从 O(n / 64) 降到常数项很小。更新时需要同步维护上层计数，写放大与内存占用都会增加。读多写少时分层前缀和非常划算，写密集时则要权衡。",
      },
    ],
    exercise: {
      title: "位图集合与排名",
      brief:
        "读取值域大小与操作序列，用 64 位字维护位图，输出查询结果与最终统计。",
      requirements: [
        "第一行读取值域大小 n 与操作数 m，随后 m 行是 SET x、CLEAR x、TEST x 或 RANK x",
        "TEST 输出 1 或 0，RANK 输出严格小于 x 的已置位元素个数",
        "所有下标满足 0 小于等于 x 且 x 小于 n，内部按 64 位字分块",
        "操作结束后依次输出 count、words、first、last，其中 words 是非零字数，first 与 last 是首末置位下标，空集合输出 -1",
        "RANK 的边界必须正确：x 为 0 时结果为 0，x 等于 n 时统计全部元素",
      ],
      starter: `#include <bit>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

class Bitmap {
public:
    explicit Bitmap(int size) : size_(size), words_((size + 63) / 64, 0) {}

    void set(int index) { (void)index; /* TODO: 目标字按位或掩码 */ }
    void clear(int index) { (void)index; /* TODO: 目标字按位与非掩码 */ }
    bool test(int index) const {
        (void)index;
        return false; // TODO: 判断目标位是否为一
    }

    int rank(int index) const {
        (void)index;
        return 0; // TODO: 整字 popcount 加末字掩码计数
    }

    int count() const { return 0; }
    int nonzeroWords() const { return 0; }
    int first() const { return -1; }
    int last() const { return -1; }

private:
    static std::uint64_t mask(int index) {
        return std::uint64_t{1} << (index % 64);
    }

    int size_;
    std::vector<std::uint64_t> words_;
};

int main() {
    int size = 0;
    int operations = 0;
    if (!(std::cin >> size >> operations)) return 0;

    Bitmap bitmap(size);
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        int index = 0;
        std::cin >> index;
        if (op == "SET") {
            bitmap.set(index);
        } else if (op == "CLEAR") {
            bitmap.clear(index);
        } else if (op == "TEST") {
            std::cout << (bitmap.test(index) ? 1 : 0) << '\\n';
        } else if (op == "RANK") {
            std::cout << bitmap.rank(index) << '\\n';
        }
    }

    std::cout << "count: " << bitmap.count() << '\\n';
    std::cout << "words: " << bitmap.nonzeroWords() << '\\n';
    std::cout << "first: " << bitmap.first() << '\\n';
    std::cout << "last: " << bitmap.last() << '\\n';
    return 0;
}`,
      solution: `#include <bit>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

class Bitmap {
public:
    explicit Bitmap(int size) : size_(size), words_((size + 63) / 64, 0) {}

    void set(int index) { words_[static_cast<std::size_t>(index / 64)] |= mask(index); }
    void clear(int index) { words_[static_cast<std::size_t>(index / 64)] &= ~mask(index); }
    bool test(int index) const {
        return (words_[static_cast<std::size_t>(index / 64)] & mask(index)) != 0;
    }

    int rank(int index) const {
        if (index <= 0) return 0;
        if (index > size_) index = size_;
        const int full = index / 64;
        const int rest = index % 64;
        int total = 0;
        for (int word = 0; word < full; ++word) {
            total += std::popcount(words_[static_cast<std::size_t>(word)]);
        }
        if (rest > 0) {
            const std::uint64_t low = (std::uint64_t{1} << rest) - 1;
            total += std::popcount(words_[static_cast<std::size_t>(full)] & low);
        }
        return total;
    }

    int count() const {
        int total = 0;
        for (const std::uint64_t word : words_) total += std::popcount(word);
        return total;
    }

    int nonzeroWords() const {
        int total = 0;
        for (const std::uint64_t word : words_) total += word != 0 ? 1 : 0;
        return total;
    }

    int first() const {
        for (std::size_t i = 0; i < words_.size(); ++i) {
            if (words_[i] != 0) {
                return static_cast<int>(i) * 64 + std::countr_zero(words_[i]);
            }
        }
        return -1;
    }

    int last() const {
        for (std::size_t i = words_.size(); i > 0; --i) {
            if (words_[i - 1] != 0) {
                return static_cast<int>(i - 1) * 64 +
                       std::bit_width(words_[i - 1]) - 1;
            }
        }
        return -1;
    }

private:
    static std::uint64_t mask(int index) {
        return std::uint64_t{1} << (index % 64);
    }

    int size_;
    std::vector<std::uint64_t> words_;
};

int main() {
    int size = 0;
    int operations = 0;
    if (!(std::cin >> size >> operations)) return 0;

    Bitmap bitmap(size);
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        int index = 0;
        std::cin >> index;
        if (op == "SET") {
            bitmap.set(index);
        } else if (op == "CLEAR") {
            bitmap.clear(index);
        } else if (op == "TEST") {
            std::cout << (bitmap.test(index) ? 1 : 0) << '\\n';
        } else if (op == "RANK") {
            std::cout << bitmap.rank(index) << '\\n';
        }
    }

    std::cout << "count: " << bitmap.count() << '\\n';
    std::cout << "words: " << bitmap.nonzeroWords() << '\\n';
    std::cout << "first: " << bitmap.first() << '\\n';
    std::cout << "last: " << bitmap.last() << '\\n';
    return 0;
}`,
      hint: "rank 先处理 index 为 0 和超过值域的情况，再把完整字逐个 popcount，末字只统计低 rest 位。first 用 countr_zero，last 用 bit_width 减一，注意空集合返回 -1。",
      success: "你把布尔集合压进了缓存行，也处理了位运算最容易出错的边界。下一关进入跨语言边界。",
      tests: [
        {
          name: "基本增删与排名",
          stdin:
            "8\n7\nSET 1\nSET 3\nTEST 3\nTEST 2\nRANK 4\nCLEAR 1\nTEST 3\n",
          expected: "1\n0\n2\n1\ncount: 1\nwords: 1\nfirst: 3\nlast: 3\n",
        },
        {
          name: "跨字边界",
          stdin:
            "130\n7\nSET 0\nSET 64\nSET 129\nRANK 65\nTEST 129\nRANK 130\nCLEAR 0\n",
          expected: "2\n1\n3\ncount: 2\nwords: 2\nfirst: 64\nlast: 129\n",
        },
        {
          name: "单字与空集合",
          stdin: "64\n5\nSET 63\nRANK 63\nRANK 64\nCLEAR 63\nTEST 63\n",
          expected:
            "0\n1\n0\ncount: 0\nwords: 0\nfirst: -1\nlast: -1\n",
        },
      ],
    },
  },
  {
    id: "capstone-jni-callback",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：JNI 回调注册表与分发预算",
    subtitle: "给每次跨语言回调设定预算，让顺序可复现、越界可观测。",
    difficulty: 3,
    minutes: 45,
    tags: ["JNI", "callback", "registry", "budget", "determinism"],
    objectives: [
      "用注册表描述 native 到 Java 的回调目标",
      "按优先级与名字实现确定性的分发顺序",
      "用每次事件的预算限制回调数量并统计跳过",
      "处理重复注册、缺失注销与预算为零的边界",
    ],
    concepts: [
      { type: "h", text: "回调是一次跨语言调用" },
      {
        type: "p",
        text: "JNI 回调从 native 代码发起，目标是 Java 层的一个对象和方法。native 侧通常保存一个全局引用和 jmethodID，调用 CallVoidMethod 之类的函数完成跳转。每一次调用都可能创建局部引用，也可能在 Java 侧抛异常；方法返回后必须检查 ExceptionCheck，否则后续 JNI 调用会在未清理的异常状态下继续执行，行为不可预期。注册表就是把名字、方法与优先级组织起来的结构。",
      },
      {
        type: "code",
        title: "确定性的分发顺序",
        code: `std::vector<const Listener*> ordered;
for (const auto& entry : listeners_) ordered.push_back(&entry.second);

std::sort(ordered.begin(), ordered.end(),
          [](const Listener* a, const Listener* b) {
              if (a->priority != b->priority) return a->priority < b->priority;
              return a->name < b->name;
          });

const int invoked = std::min(budget, static_cast<int>(ordered.size()));`,
      },
      {
        type: "p",
        text: "分发顺序必须完全确定，否则同一份事件在不同设备上会得到不同结果，问题也难以复现。只按优先级排序不够，相同优先级之间的顺序取决于容器遍历顺序，哈希表尤其不稳定。把名字作为第二关键字，顺序就只由注册内容决定，与插入历史无关。这种全序在日志、测试与回放里价值很高，代价只是一次字符串比较。",
      },
      {
        type: "table",
        headers: ["操作", "条件", "输出与计数"],
        rows: [
          ["REG", "名字已存在", "输出 duplicate，duplicates 加一"],
          ["REG", "名字不存在", "插入并输出 ok"],
          ["UNREG", "名字不存在", "输出 missing，missing 加一"],
          ["UNREG", "名字存在", "删除并输出 ok"],
          ["EVENT", "预算小于人数", "调用前 budget 个，其余计入 skipped"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "预算耗尽在真实 JNI 里是 abort",
        text: "局部引用表满时没有可捕获的 C++ 异常，进程直接终止并打印 local reference table overflow。回调分发若在循环里创建引用却不释放，几百次调用就足以把表撑爆。预算不是性能优化，而是正确性约束。",
      },
      {
        type: "p",
        text: "本挑战用 budget 表示一次事件最多允许的回调数，超出部分直接跳过并累计。真实系统里对应的做法是限制单帧局部引用数量，或用 PushLocalFrame 设定上限后逐轮 Pop。预算为零也是合法配置，此时事件输出空名单，全部计入 skipped，程序不能崩溃。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "JNIEnv 与线程绑定，不能在 A 线程取得后拿到 B 线程使用。如果回调来自 native 工作线程，必须先通过 JavaVM 的 AttachCurrentThread 取得当前线程的 JNIEnv，用完再 Detach，否则线程无法正常退出。把 Attach 与 Detach 封装成 RAII 对象，能避免异常路径漏掉清理。全局引用则相反，它跨线程有效，但会阻止对象被回收，必须与 DeleteGlobalRef 配对。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "回调里抛出的异常不会自动跨回来",
        text: "Java 方法抛出异常后，native 侧不会收到 C++ 异常，只会看到挂起状态。必须调用 ExceptionCheck，必要时 ExceptionDescribe 与 ExceptionClear，再决定返回错误码还是继续。忽略这个状态，后续 JNI 调用可能直接失败或中止进程。",
      },
      {
        type: "p",
        text: "高频回调还要考虑批处理。每次跨越 JNI 边界都有固定开销，逐条上报在每秒数万事件时会把 CPU 耗在切换上。常见做法是在 native 侧聚合一个小批次，再一次性传给 Java；批次大小要兼顾延迟与吞吐，并设置超时，避免低流量时数据一直不发送。批处理也会改变异常语义：一条失败是否回滚整批，需要提前定义清楚。",
      },
      {
        type: "p",
        text: "注册表的并发访问可以用读写锁，但回调执行时间不可控，长时间持读锁会阻塞注销，甚至死锁。更稳妥的做法是分发前拷贝一份监听器快照，锁只保护拷贝，回调在锁外执行。注销立即影响下一次事件，当前事件使用旧快照，语义清晰且不会阻塞。代价是一次小规模分配，通常可以接受。",
      },
    ],
    quiz: [
      {
        q: "为什么分发顺序要在优先级之后再用名字排序？",
        options: [
          "名字排序能提高缓存命中率",
          "相同优先级的顺序若依赖容器遍历会不稳定，加入名字可形成全序",
          "JNI 规范要求按名字调用",
          "这样可以减少回调次数",
        ],
        answer: 1,
        explanation:
          "哈希表或无序容器的遍历顺序不确定，只按优先级排序会让同优先级回调的顺序随实现变化；名字作为第二关键字能形成确定的全序。",
      },
      {
        q: "一次事件的预算被用尽时，正确的处理是？",
        options: [
          "跳过剩余监听器并累计 skipped，事件照常结束",
          "自动扩大预算直到全部调用完",
          "直接终止进程",
          "把剩余监听器挪到下一次事件且不记录",
        ],
        answer: 0,
        explanation:
          "预算是硬约束，超出部分必须跳过并显式统计，既不能静默扩容，也不能把未通知的监听器悄悄延后，否则调用方无法判断谁收到了事件。",
      },
    ],
    interview: [
      {
        q: "native 回调 Java 时，局部引用应该怎么管理？",
        a: "单次回调内的临时对象用完立即 DeleteLocalRef；循环里创建大量引用时，每轮释放或用 PushLocalFrame 与 PopLocalFrame 包住固定预算。跨调用存活的对象要转成全局引用并配对删除，弱全局引用使用前需检查是否已被回收。还要检查 Java 异常状态，避免在异常挂起时继续调用 JNI。回调线程必须先 Attach 到 VM，结束后 Detach。",
      },
      {
        q: "如果回调注册表需要在运行时频繁增删，你会怎么保证分发安全？",
        a: "分发前在锁内复制一份监听器快照，回调在锁外执行，避免长时间持锁和重入死锁。注销立即影响后续事件，当前事件使用旧快照，语义明确。若回调可能重入注册接口，快照还能防止迭代器失效。对性能敏感时可用分片或读写锁优化复制成本，但要保证顺序仍然确定。",
      },
    ],
    exercise: {
      title: "回调注册表与预算分发",
      brief:
        "读取初始监听器与事件序列，按优先级分发回调，输出调用名单与预算统计。",
      requirements: [
        "第一行读取初始监听器数 n 与每次事件预算 budget，随后 n 行是 name priority，初始注册不输出",
        "随后读取操作数 q，操作包括 REG name priority、UNREG name 与 EVENT id",
        "EVENT 按 priority 升序、同优先级按名字升序调用至多 budget 个，输出 event id: 逗号分隔名单，无人调用输出 event id: -",
        "重复 REG 输出 reg name: duplicate，UNREG 不存在的名字输出 unreg name: missing，成功时分别输出 ok",
        "最后输出 invoked、skipped、duplicates、missing 四行累计统计",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <map>
#include <string>
#include <vector>

struct Listener {
    std::string name;
    int priority = 0;
};

class Dispatcher {
public:
    explicit Dispatcher(int budget) : budget_(budget) {}

    void add(const std::string& name, int priority, bool announce = true) {
        if (listeners_.count(name) != 0) {
            ++duplicates_;
            if (announce) std::cout << "reg " << name << ": duplicate\\n";
            return;
        }
        listeners_.emplace(name, Listener{name, priority});
        if (announce) std::cout << "reg " << name << ": ok\\n";
    }

    void remove(const std::string& name) {
        if (listeners_.erase(name) == 0) {
            ++missing_;
            std::cout << "unreg " << name << ": missing\\n";
            return;
        }
        std::cout << "unreg " << name << ": ok\\n";
    }

    void dispatch(int eventId) {
        (void)eventId;
        // TODO: 复制快照，按优先级与名字排序，按预算输出并累计统计
    }

    int invoked() const { return invoked_; }
    int skipped() const { return skipped_; }
    int duplicates() const { return duplicates_; }
    int missing() const { return missing_; }

private:
    int budget_;
    std::map<std::string, Listener> listeners_;
    int invoked_ = 0;
    int skipped_ = 0;
    int duplicates_ = 0;
    int missing_ = 0;
};

int main() {
    int initial = 0;
    int budget = 0;
    if (!(std::cin >> initial >> budget)) return 0;

    Dispatcher dispatcher(budget);
    for (int i = 0; i < initial; ++i) {
        std::string name;
        int priority = 0;
        std::cin >> name >> priority;
        dispatcher.add(name, priority, false);
    }

    int operations = 0;
    std::cin >> operations;
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "EVENT") {
            int eventId = 0;
            std::cin >> eventId;
            dispatcher.dispatch(eventId);
        } else if (op == "REG") {
            std::string name;
            int priority = 0;
            std::cin >> name >> priority;
            dispatcher.add(name, priority);
        } else if (op == "UNREG") {
            std::string name;
            std::cin >> name;
            dispatcher.remove(name);
        }
    }

    std::cout << "invoked: " << dispatcher.invoked() << '\\n';
    std::cout << "skipped: " << dispatcher.skipped() << '\\n';
    std::cout << "duplicates: " << dispatcher.duplicates() << '\\n';
    std::cout << "missing: " << dispatcher.missing() << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <map>
#include <string>
#include <vector>

struct Listener {
    std::string name;
    int priority = 0;
};

class Dispatcher {
public:
    explicit Dispatcher(int budget) : budget_(budget) {}

    void add(const std::string& name, int priority, bool announce = true) {
        if (listeners_.count(name) != 0) {
            ++duplicates_;
            if (announce) std::cout << "reg " << name << ": duplicate\\n";
            return;
        }
        listeners_.emplace(name, Listener{name, priority});
        if (announce) std::cout << "reg " << name << ": ok\\n";
    }

    void remove(const std::string& name) {
        if (listeners_.erase(name) == 0) {
            ++missing_;
            std::cout << "unreg " << name << ": missing\\n";
            return;
        }
        std::cout << "unreg " << name << ": ok\\n";
    }

    void dispatch(int eventId) {
        std::vector<const Listener*> ordered;
        ordered.reserve(listeners_.size());
        for (const auto& entry : listeners_) ordered.push_back(&entry.second);

        std::sort(ordered.begin(), ordered.end(),
                  [](const Listener* a, const Listener* b) {
                      if (a->priority != b->priority) return a->priority < b->priority;
                      return a->name < b->name;
                  });

        const int invoked = std::min<int>(budget_, static_cast<int>(ordered.size()));
        const int skipped = static_cast<int>(ordered.size()) - invoked;
        std::cout << "event " << eventId << ": ";
        if (invoked == 0) {
            std::cout << "-\\n";
        } else {
            for (int i = 0; i < invoked; ++i) {
                if (i != 0) std::cout << ',';
                std::cout << ordered[static_cast<std::size_t>(i)]->name;
            }
            std::cout << '\\n';
        }
        invoked_ += invoked;
        skipped_ += skipped;
    }

    int invoked() const { return invoked_; }
    int skipped() const { return skipped_; }
    int duplicates() const { return duplicates_; }
    int missing() const { return missing_; }

private:
    int budget_;
    std::map<std::string, Listener> listeners_;
    int invoked_ = 0;
    int skipped_ = 0;
    int duplicates_ = 0;
    int missing_ = 0;
};

int main() {
    int initial = 0;
    int budget = 0;
    if (!(std::cin >> initial >> budget)) return 0;

    Dispatcher dispatcher(budget);
    for (int i = 0; i < initial; ++i) {
        std::string name;
        int priority = 0;
        std::cin >> name >> priority;
        dispatcher.add(name, priority, false);
    }

    int operations = 0;
    std::cin >> operations;
    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "EVENT") {
            int eventId = 0;
            std::cin >> eventId;
            dispatcher.dispatch(eventId);
        } else if (op == "REG") {
            std::string name;
            int priority = 0;
            std::cin >> name >> priority;
            dispatcher.add(name, priority);
        } else if (op == "UNREG") {
            std::string name;
            std::cin >> name;
            dispatcher.remove(name);
        }
    }

    std::cout << "invoked: " << dispatcher.invoked() << '\\n';
    std::cout << "skipped: " << dispatcher.skipped() << '\\n';
    std::cout << "duplicates: " << dispatcher.duplicates() << '\\n';
    std::cout << "missing: " << dispatcher.missing() << '\\n';
    return 0;
}`,
      hint: "用 map 保存监听器保证名字唯一，dispatch 时先把指针复制到 vector，再按 priority 与 name 排序。invoked 取 budget 与人数的最小值，skipped 是人数减去 invoked。",
      success: "你能把跨语言回调的顺序、预算与失效都变成可观测的统计。最后一关从地址还原崩溃现场。",
      tests: [
        {
          name: "预算截断与注销",
          stdin:
            "3 2\nalpha 2\nbeta 1\ngamma 2\n4\nEVENT 7\nEVENT 8\nUNREG beta\nEVENT 9\n",
          expected:
            "event 7: beta,alpha\nevent 8: beta,alpha\nunreg beta: ok\nevent 9: alpha,gamma\ninvoked: 6\nskipped: 2\nduplicates: 0\nmissing: 0\n",
        },
        {
          name: "重复注册与缺失注销",
          stdin:
            "2 5\nworker 5\nlogger 5\n3\nREG worker 1\nUNREG cache\nEVENT 1\n",
          expected:
            "reg worker: duplicate\nunreg cache: missing\nevent 1: logger,worker\ninvoked: 2\nskipped: 0\nduplicates: 1\nmissing: 1\n",
        },
        {
          name: "预算为零",
          stdin: "1 0\nonly 3\n3\nEVENT 5\nUNREG only\nEVENT 6\n",
          expected:
            "event 5: -\nunreg only: ok\nevent 6: -\ninvoked: 0\nskipped: 1\nduplicates: 0\nmissing: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-crash-parser",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：崩溃帧解析与符号化",
    subtitle: "把一串十六进制地址还原成函数名与偏移，定位崩溃点。",
    difficulty: 3,
    minutes: 40,
    tags: ["crash", "symbol", "backtrace", "binary-search", "ELF"],
    objectives: [
      "理解符号区间、模块基址与帧偏移的关系",
      "用半开区间与二分查找完成地址到符号的映射",
      "处理模块外地址、边界地址与缺失符号",
      "用偏移量判断问题落在函数的哪个位置",
    ],
    concepts: [
      { type: "h", text: "崩溃现场只有地址" },
      {
        type: "p",
        text: "进程崩溃时，调用栈里拿到的是返回地址或程序计数器，都是运行时地址。符号表记录函数名与地址区间，但地址随机化让运行时地址每次都不同，不能直接比较。工具链先用模块基址把运行时地址减去，得到模块内偏移，再用偏移查符号区间。理解这条减法链，才能看懂 tombstone 与 backtrace。",
      },
      {
        type: "code",
        title: "半开区间上的二分查找",
        code: `const auto it = std::upper_bound(
    symbols.begin(), symbols.end(), address,
    [](std::uint64_t value, const Symbol& symbol) {
        return value < symbol.start;
    });

if (it == symbols.begin()) return nullptr;
const Symbol& candidate = *(it - 1);
return address < candidate.end ? &candidate : nullptr;`,
      },
      {
        type: "p",
        text: "符号区间采用左闭右开，即 start 属于本函数，end 属于下一个函数或填充区域。查找时先用 upper_bound 找到第一个 start 大于地址的符号，再回退一个，就是最后一个 start 小于等于地址的候选，最后检查地址是否小于它的 end。这个顺序不能颠倒，否则边界地址会被归到相邻函数。",
      },
      {
        type: "table",
        headers: ["字段", "含义", "常见错误"],
        rows: [
          ["start", "函数起始地址，包含", "把基址加进了符号表"],
          ["end", "函数结束地址，不包含", "用闭区间导致相邻函数重叠"],
          ["offset", "地址减起始地址", "忘了减模块基址"],
          ["name", "符号名", "只保留调试符号，发布包被裁剪"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "没有符号不是没有地址",
        text: "发布包通常会剥离符号表，只能得到一串地址。此时应先保留原始地址与构建 ID，上传到符号服务器或使用未剥离的 so 才能还原。把 ?? 当成函数名，会让排查停在第一步。",
      },
      {
        type: "p",
        text: "偏移量比函数名更有诊断价值。同一个函数可能因为内联、尾调用或编译器优化被拆成多段，地址落在不同的偏移区间往往对应不同的分支或源码行。如果同时有带调试信息的版本，可以用 addr2line 把偏移继续映射到文件与行号；没有调试信息时，至少能比较多个崩溃是否落在同一偏移，从而判断是同一个 bug 还是多个入口。",
      },
      {
        type: "p",
        text: "地址落在模块外也是常见情况。跳转到空指针、函数指针被破坏、栈溢出覆盖返回地址，都会产生不指向任何已知符号的帧。解析器应如实输出未解析计数，而不是归到最近的函数。未解析比例很低通常是普通业务崩溃，很高则更像内存破坏或 ABI 不匹配。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "真实符号化还要处理地址随机化与模块列表。先读取进程映射，确定每个模块的加载基址与文件偏移，再把运行时地址换算成文件内虚拟地址。ELF 的符号表、动态符号表与调试信息三者的覆盖范围不同，动态符号只包含导出函数，调试信息才包含局部符号与行号。Android 的 tombstone 会记录 build ID，用来匹配对应版本的未剥离库，避免用错版本导致偏移全错。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先对齐版本，再对齐符号",
        text: "同一个函数在不同构建里偏移会漂移。签名、加固、编译器版本变化都会让地址失效。定位前先确认崩溃包的 build ID 与符号文件一致，否则再精确的二分查找也只会给出错误答案。",
      },
      {
        type: "p",
        text: "栈展开本身也可能失败。缺少帧指针、汇编函数没有 CFI 信息、栈被破坏，都会让展开器提前停止或跳帧。遇到可疑的短栈，不要急着相信帧数，先看栈顶地址是否在栈区间内、返回地址是否可执行。Android 的 unwind 表与 x86 的 DWARF CFI 都是为这种情况准备的，但它们的覆盖依赖编译选项，发布构建要确认没有被裁剪。",
      },
    ],
    quiz: [
      {
        q: "符号区间采用左闭右开时，判断地址命中的正确条件是？",
        options: [
          "start 小于等于地址且地址小于等于 end",
          "start 小于地址且地址小于 end",
          "地址等于 start 或等于 end",
          "start 小于等于地址且地址小于 end",
        ],
        answer: 3,
        explanation:
          "start 包含、end 不包含，因此命中条件是 start 小于等于 address 且 address 小于 end；把 end 算进去会让相邻函数重叠。",
      },
      {
        q: "崩溃帧显示地址位于模块外，最可能的原因不包括？",
        options: [
          "调用了虚函数",
          "函数指针被破坏后跳转",
          "栈溢出覆盖返回地址",
          "符号文件版本与崩溃包不一致",
        ],
        answer: 0,
        explanation:
          "正常虚函数调用仍会落在某个模块的代码区间内；地址完全在模块外通常意味着控制流被破坏，或符号与构建版本不匹配，而不是虚函数本身。",
      },
    ],
    interview: [
      {
        q: "拿到一份崩溃日志，你会怎样从地址走到源码行？",
        a: "先确认构建 ID 与符号文件版本一致，再根据进程映射把运行时地址减去模块基址得到模块内偏移。用符号表区间定位函数，算出函数内偏移；若有调试信息，用 addr2line 或 llvm-symbolizer 映射到文件与行号。最后结合反汇编与调用链验证，排除内联与尾调用造成的帧缺失。没有符号时保留原始地址与构建 ID，交给符号服务器处理。",
      },
      {
        q: "为什么符号表用半开区间，而不是闭区间？",
        a: "函数在内存里连续排列，一个函数的结束地址就是下一个函数的开始地址。若两端都包含，相邻函数会在边界处重叠，同一个地址可能命中两个符号，结果取决于查找顺序。半开区间让每个地址恰好属于一个符号，也便于用 upper_bound 加回退的标准写法。",
      },
    ],
    exercise: {
      title: "地址区间符号化",
      brief:
        "读取符号区间与崩溃帧地址，输出每帧对应的函数名与偏移，并统计解析结果。",
      requirements: [
        "第一行读取符号数 n，随后 n 行是 start end name，地址为十六进制且区间左闭右开",
        "随后读取帧数 m，再读取 m 个十六进制帧地址",
        "帧地址落在某个区间内时输出 0x地址 函数名+0x偏移，地址与偏移都用小写十六进制",
        "没有任何区间包含该地址时输出 0x地址 ??，并计入 unresolved",
        "最后输出 resolved 与 unresolved 两行统计",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct Symbol {
    std::uint64_t start = 0;
    std::uint64_t end = 0;
    std::string name;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

const Symbol* findSymbol(const std::vector<Symbol>& symbols, std::uint64_t address) {
    (void)symbols;
    (void)address;
    // TODO: 在按 start 排序的区间上二分，检查半开区间是否包含 address
    return nullptr;
}

int main() {
    int symbolCount = 0;
    if (!(std::cin >> symbolCount)) return 0;

    std::vector<Symbol> symbols;
    symbols.reserve(static_cast<std::size_t>(symbolCount));
    for (int i = 0; i < symbolCount; ++i) {
        std::string start;
        std::string end;
        std::string name;
        std::cin >> start >> end >> name;
        symbols.push_back(Symbol{parseHex(start), parseHex(end), name});
    }

    std::sort(symbols.begin(), symbols.end(),
              [](const Symbol& a, const Symbol& b) { return a.start < b.start; });

    int frameCount = 0;
    std::cin >> frameCount;
    int resolved = 0;
    int unresolved = 0;

    for (int i = 0; i < frameCount; ++i) {
        std::string text;
        std::cin >> text;
        const std::uint64_t address = parseHex(text);
        const Symbol* hit = findSymbol(symbols, address);

        std::cout << "0x" << std::hex << address;
        if (hit != nullptr) {
            std::cout << ' ' << hit->name << "+0x" << (address - hit->start) << '\\n';
            ++resolved;
        } else {
            std::cout << " ??\\n";
            ++unresolved;
        }
    }

    std::cout << std::dec;
    std::cout << "resolved: " << resolved << '\\n';
    std::cout << "unresolved: " << unresolved << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct Symbol {
    std::uint64_t start = 0;
    std::uint64_t end = 0;
    std::string name;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

const Symbol* findSymbol(const std::vector<Symbol>& symbols, std::uint64_t address) {
    const auto it = std::upper_bound(
        symbols.begin(), symbols.end(), address,
        [](std::uint64_t value, const Symbol& symbol) { return value < symbol.start; });
    if (it == symbols.begin()) return nullptr;
    const Symbol& candidate = *(it - 1);
    return address < candidate.end ? &candidate : nullptr;
}

int main() {
    int symbolCount = 0;
    if (!(std::cin >> symbolCount)) return 0;

    std::vector<Symbol> symbols;
    symbols.reserve(static_cast<std::size_t>(symbolCount));
    for (int i = 0; i < symbolCount; ++i) {
        std::string start;
        std::string end;
        std::string name;
        std::cin >> start >> end >> name;
        symbols.push_back(Symbol{parseHex(start), parseHex(end), name});
    }

    std::sort(symbols.begin(), symbols.end(),
              [](const Symbol& a, const Symbol& b) { return a.start < b.start; });

    int frameCount = 0;
    std::cin >> frameCount;
    int resolved = 0;
    int unresolved = 0;

    for (int i = 0; i < frameCount; ++i) {
        std::string text;
        std::cin >> text;
        const std::uint64_t address = parseHex(text);
        const Symbol* hit = findSymbol(symbols, address);

        std::cout << "0x" << std::hex << address;
        if (hit != nullptr) {
            std::cout << ' ' << hit->name << "+0x" << (address - hit->start) << '\\n';
            ++resolved;
        } else {
            std::cout << " ??\\n";
            ++unresolved;
        }
    }

    std::cout << std::dec;
    std::cout << "resolved: " << resolved << '\\n';
    std::cout << "unresolved: " << unresolved << '\\n';
    return 0;
}`,
      hint: "先按 start 排序。用 upper_bound 找第一个 start 大于地址的符号，回退一个得到候选，再检查地址是否严格小于候选的 end。地址小于第一个 start 或等于 end 时都算未解析。",
      success: "你能把裸地址还原成函数与偏移，也能如实报告解析失败。至此六关全部完成。",
      tests: [
        {
          name: "跨函数与区间外",
          stdin:
            "3\n1000 1100 main\n1100 1200 compute\n2000 2100 helper\n4\n1050\n1100\n1200\n2050\n",
          expected:
            "0x1050 main+0x50\n0x1100 compute+0x0\n0x1200 ??\n0x2050 helper+0x50\nresolved: 3\nunresolved: 1\n",
        },
        {
          name: "零基址与小地址",
          stdin: "1\n0 a init\n3\n0\n9\na\n",
          expected:
            "0x0 init+0x0\n0x9 init+0x9\n0xa ??\nresolved: 2\nunresolved: 1\n",
        },
        {
          name: "相邻区间边界",
          stdin: "2\n100 200 alpha\n200 300 beta\n3\n1ff\n200\n2ff\n",
          expected:
            "0x1ff alpha+0xff\n0x200 beta+0x0\n0x2ff beta+0xff\nresolved: 3\nunresolved: 0\n",
        },
      ],
    },
  },
];
