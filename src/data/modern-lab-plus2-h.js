// Native Lab · 现代 C++ 扩建 H 卷
// 资源与泛型补完：弱引用破环、concepts 重载与 if constexpr 三个主题。
// 全部为纯 C++20 stdin/stdout 实验，每课五组自动测试，后两组为综合测试。

export const MODERN_LAB_PLUS2_H_LESSONS = [
  {
    id: "weak-ptr-cycle",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M15 / 弱引用",
    title: "shared_ptr 循环与 weak_ptr 破环",
    subtitle: "强引用决定生死，弱引用只提供一张随时可能失效的观察票。",
    difficulty: 3,
    minutes: 32,
    tags: ["weak_ptr", "shared_ptr", "循环引用", "观察者", "生命周期"],
    objectives: [
      "画出 shared_ptr 强计数与 weak_ptr 控制块的关系，判断对象何时析构",
      "用 weak_ptr::lock 安全访问可能失效的对象，并说清为什么必须立刻保存返回值",
      "在父子、观察者与缓存结构里用弱边打破循环，并评估弱引用的成本",
    ],
    concepts: [
      {
        type: "p",
        text: "shared_ptr 用强引用计数表达所有权：拷贝一次加一，销毁一次减一，减到零才析构对象。这个模型对树、DAG 和单向所有权都很好用，但一旦两个对象互相持有 shared_ptr，计数就永远回不到零，析构函数不会执行，形成真正的内存泄漏。",
      },
      {
        type: "h",
        text: "一个经典的环",
      },
      {
        type: "code",
        title: "父子互持强引用",
        code: `struct Child;

struct Parent {
    std::shared_ptr<Child> child;
};

struct Child {
    std::shared_ptr<Parent> parent;
};

void build() {
    auto parent = std::make_shared<Parent>();
    parent->child = std::make_shared<Child>();
    parent->child->parent = parent;
}`,
      },
      {
        type: "p",
        text: "build 结束时，局部变量 parent 被销毁，但 Child::parent 仍然强引用着 Parent；同理 Parent::child 也强引用着 Child。两个对象的强计数都停在 1，谁也不会先析构。即使程序继续运行，这块内存也无法再被访问，除非还有别的弱引用能拿到它。",
      },
      {
        type: "h",
        text: "weak_ptr 只观察，不拥有",
      },
      {
        type: "p",
        text: "把回边改成 weak_ptr 就能破环：weak_ptr 不增加强计数，因此 Parent 的强计数归零时照常析构，Child 也随之释放。代价是 weak_ptr 不能被直接解引用，访问前必须用 lock() 提升成 shared_ptr。提升失败说明对象已经销毁，这条路径必须显式处理。",
      },
      {
        type: "code",
        title: "lock 提升成临时强引用",
        code: `struct Child {
    std::weak_ptr<Parent> parent;   // 只观察，不延长 Parent 的生命
};

void use(const std::shared_ptr<Child>& child) {
    if (const auto parent = child->parent.lock()) {
        parent->greet();            // parent 存活期间安全访问
    }
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "lock 的结果要马上接住",
        text: "先 expired() 再 lock() 再解引用是典型竞态：两次调用之间对象可能已经被另一个线程释放。正确写法是一次 lock()，把返回的 shared_ptr 保存在局部变量里，整个使用期间都持有它。临时 shared_ptr 一旦销毁，强计数就掉回去，对象可能当场析构。",
      },
      {
        type: "table",
        headers: ["智能指针", "所有权", "可拷贝", "失效方式", "典型用途"],
        rows: [
          ["std::unique_ptr<T>", "独占", "否，只能移动", "随持有者析构", "工厂返回值、对象树"],
          ["std::shared_ptr<T>", "共享强引用", "是", "最后一个强引用销毁", "跨模块共享、缓存条目"],
          ["std::weak_ptr<T>", "不拥有", "是", "lock 返回空", "观察者、回边、弱缓存"],
        ],
      },
      {
        type: "p",
        text: "控制块是 shared_ptr 与 weak_ptr 共享的元数据，里面至少有两个计数：强计数决定对象何时析构，弱计数决定控制块何时释放。强计数归零时对象析构，但控制块要等弱计数也归零才回收，所以 weak_ptr 在对象销毁后仍然可以安全地判断 expired()。lock 通常是一次原子操作：强计数非零就加一，否则返回空。",
      },
      {
        type: "code",
        title: "观察者列表里清理失效项",
        code: `class Subject {
public:
    void subscribe(const std::shared_ptr<Observer>& observer) {
        observers_.push_back(observer);
    }

    void notify() {
        for (auto it = observers_.begin(); it != observers_.end();) {
            if (const auto observer = it->lock()) {
                observer->update();
                ++it;
            } else {
                it = observers_.erase(it);
            }
        }
    }

private:
    std::vector<std::weak_ptr<Observer>> observers_;
};`,
      },
      {
        type: "p",
        text: "观察者、缓存和反向索引是 weak_ptr 的主场。观察者不应该影响被观察者的生命周期；弱缓存不应该因为缓存条目而让对象无法释放；子节点回指父节点时，回边也不应该参与所有权。弱引用并不免费：每个 weak_ptr 都要维护控制块，lock 有原子操作成本，频繁提升还会让对象生命周期变长，使用时要想清楚这把票到底要观察多久。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把 weak_ptr 放进关联容器",
        text: "weak_ptr 没有大小比较语义，直接拿它当 std::map 的键编译不过。需要按控制块身份排序时用 std::owner_less：std::map<std::weak_ptr<T>, V, std::owner_less<std::weak_ptr<T>>>。owner_before 比较的是控制块地址，不是对象地址，两个空 weak_ptr 也能稳定比较。",
      },
      {
        type: "p",
        text: "设计所有权图时，先问「谁负责让这个对象活着」。答案指向的边用 shared_ptr，反向导航、事件回调和缓存索引用 weak_ptr。如果业务上确实需要双向强引用，就必须在某个明确时点手动打断其中一条边，例如会话关闭时清空回调，否则再多的 weak_ptr 也救不了这组对象。",
      },
    ],
    exercise: {
      title: "强边与弱边：可达性与存活集合",
      brief:
        "读入 n 个节点、m 条有向边和起点，边分为强边（shared_ptr）与弱边（weak_ptr）。输出从起点沿强边可达的节点，以及释放全部外部所有权后仍然存活的节点。",
      requirements: [
        "Node 用 vector<shared_ptr<Node>> 保存强边，用 vector<weak_ptr<Node>> 保存弱边",
        "可达集合只沿强边遍历，弱边不参与可达性",
        "释放外部 owners 之后，用 weak_ptr::lock 判断每个节点是否还活着",
        "reachable 与 alive 都按 id 升序输出，空集合输出 none",
        "强引用环以及被环间接持有的节点会留在 alive 里，这是需要显式打破的泄漏",
      ],
      starter: `#include <iostream>
#include <memory>
#include <vector>

struct Node {
    explicit Node(int nodeId) : id(nodeId) {}
    int id = 0;
    std::vector<std::shared_ptr<Node>> strong;
    std::vector<std::weak_ptr<Node>> weak;
};

void walk(int id,
          const std::vector<std::shared_ptr<Node>>& owners,
          std::vector<char>& seen) {
    // TODO: 标记当前节点，并沿 strong 边继续遍历
    (void)id;
    (void)owners;
    (void)seen;
}

int main() {
    int n = 0;
    int m = 0;
    int start = 0;
    if (!(std::cin >> n >> m >> start)) return 0;

    std::vector<std::shared_ptr<Node>> owners(static_cast<std::size_t>(n) + 1);
    for (int i = 1; i <= n; ++i) {
        owners[static_cast<std::size_t>(i)] = std::make_shared<Node>(i);
    }

    for (int i = 0; i < m; ++i) {
        int from = 0;
        int to = 0;
        char kind = 'W';
        std::cin >> from >> to >> kind;
        if (kind == 'S') {
            owners[static_cast<std::size_t>(from)]->strong.push_back(
                owners[static_cast<std::size_t>(to)]);
        } else {
            owners[static_cast<std::size_t>(from)]->weak.push_back(
                owners[static_cast<std::size_t>(to)]);
        }
    }

    std::vector<char> seen(static_cast<std::size_t>(n) + 1, 0);
    walk(start, owners, seen);

    std::vector<std::weak_ptr<Node>> watch;
    watch.reserve(owners.size());
    for (const auto& owner : owners) watch.push_back(owner);

    owners.clear();

    std::vector<int> reachable;
    std::vector<int> alive;
    for (int i = 1; i <= n; ++i) {
        if (seen[static_cast<std::size_t>(i)]) reachable.push_back(i);
        // TODO: 用 watch 判断节点是否还活着
    }

    std::cout << "reachable:";
    if (reachable.empty()) std::cout << " none";
    for (const int id : reachable) std::cout << ' ' << id;
    std::cout << '\\n';

    std::cout << "alive:";
    if (alive.empty()) std::cout << " none";
    for (const int id : alive) std::cout << ' ' << id;
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <memory>
#include <vector>

struct Node {
    explicit Node(int nodeId) : id(nodeId) {}
    int id = 0;
    std::vector<std::shared_ptr<Node>> strong;
    std::vector<std::weak_ptr<Node>> weak;
};

void walk(int id,
          const std::vector<std::shared_ptr<Node>>& owners,
          std::vector<char>& seen) {
    const std::size_t index = static_cast<std::size_t>(id);
    if (seen[index]) return;
    seen[index] = 1;
    for (const auto& child : owners[index]->strong) {
        walk(child->id, owners, seen);
    }
}

int main() {
    int n = 0;
    int m = 0;
    int start = 0;
    if (!(std::cin >> n >> m >> start)) return 0;

    std::vector<std::shared_ptr<Node>> owners(static_cast<std::size_t>(n) + 1);
    for (int i = 1; i <= n; ++i) {
        owners[static_cast<std::size_t>(i)] = std::make_shared<Node>(i);
    }

    for (int i = 0; i < m; ++i) {
        int from = 0;
        int to = 0;
        char kind = 'W';
        std::cin >> from >> to >> kind;
        if (kind == 'S') {
            owners[static_cast<std::size_t>(from)]->strong.push_back(
                owners[static_cast<std::size_t>(to)]);
        } else {
            owners[static_cast<std::size_t>(from)]->weak.push_back(
                owners[static_cast<std::size_t>(to)]);
        }
    }

    std::vector<char> seen(static_cast<std::size_t>(n) + 1, 0);
    walk(start, owners, seen);

    std::vector<std::weak_ptr<Node>> watch;
    watch.reserve(owners.size());
    for (const auto& owner : owners) watch.push_back(owner);

    owners.clear();

    std::vector<int> reachable;
    std::vector<int> alive;
    for (int i = 1; i <= n; ++i) {
        if (seen[static_cast<std::size_t>(i)]) reachable.push_back(i);
        if (watch[static_cast<std::size_t>(i)].lock()) alive.push_back(i);
    }

    std::cout << "reachable:";
    if (reachable.empty()) std::cout << " none";
    for (const int id : reachable) std::cout << ' ' << id;
    std::cout << '\\n';

    std::cout << "alive:";
    if (alive.empty()) std::cout << " none";
    for (const int id : alive) std::cout << ' ' << id;
    std::cout << '\\n';
    return 0;
}`,
      hint:
        "先创建全部节点，再遍历边连引用；如果边先于节点建立，会出现空 shared_ptr。walk 只递归 strong，weak 完全不参与。统计 alive 前一定要 owners.clear()，否则外部引用还活着，所有节点都会显示存活。",
      success:
        "你把「所有权」和「可访问性」拆成了两种边。弱引用不是观察者模式的装饰，而是让生命周期重新可计算的关键。",
      tests: [
        {
          name: "链式强引用全部释放",
          stdin: "3\n2 1\n1 2 S\n2 3 S\n",
          expected: "reachable: 1 2 3\nalive: none\n",
        },
        {
          name: "双节点强环",
          stdin: "2\n2 1\n1 2 S\n2 1 S\n",
          expected: "reachable: 1 2\nalive: 1 2\n",
        },
        {
          name: "弱回边不续命",
          stdin: "2\n2 1\n1 2 S\n2 1 W\n",
          expected: "reachable: 1 2\nalive: none\n",
        },
        {
          name: "综合：环加分支与弱观察",
          stdin: "4\n5 1\n1 2 S\n2 1 S\n1 3 S\n3 4 S\n4 2 W\n",
          expected: "reachable: 1 2 3 4\nalive: 1 2 3 4\n",
        },
        {
          name: "综合：不可达的环仍然存活",
          stdin: "6\n6 3\n1 2 S\n2 1 S\n3 4 S\n4 3 S\n5 1 W\n6 5 W\n",
          expected: "reachable: 3 4\nalive: 1 2 3 4\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "控制块的生命周期比对象更长",
      },
      {
        type: "p",
        text: "shared_ptr 和 weak_ptr 的强计数归零之后，对象析构，但控制块还要等弱计数归零。weak_ptr 之所以能在对象死后回答 expired()，靠的就是这块还在的元数据。标准库实现通常把强计数与弱计数打包成原子变量，用一次 compare-exchange 同时完成判断与加一；这也是 lock 在热路径上有成本的原因。不要在高频循环里反复 lock 同一个 weak_ptr，能提升一次就提升一次。",
      },
      {
        type: "code",
        title: "一次 lock，多次使用",
        code: `std::weak_ptr<Session> weak = session;
if (const auto locked = weak.lock()) {
    for (const auto& request : requests) {
        locked->handle(request);   // 整个循环期间都持有强引用
    }
}`,
      },
    ],
    quiz: [
      {
        q: "两个对象用 shared_ptr 互相持有，作用域结束后为什么都不会析构？",
        options: [
          "shared_ptr 的析构函数被循环引用禁用了",
          "两个对象的强计数都至少为 1，谁也不会先归零",
          "weak_ptr 会自动延长对象生命周期",
          "shared_ptr 不允许跨对象赋值",
        ],
        answer: 1,
        explanation:
          "离开作用域只销毁了外部的 shared_ptr，两个对象内部的强引用还在：A 的计数来自 B，B 的计数来自 A，二者都停在 1，所以析构永远不触发。把其中一条边改成 weak_ptr，强计数才能归零。",
      },
      {
        q: "关于 weak_ptr::lock 的使用，哪项正确？",
        options: [
          "lock 返回的 shared_ptr 可以立即丢弃，后续解引用仍然安全",
          "expired 返回 false 后就可以放心解引用，不需要 lock",
          "应把 lock 的结果保存在局部变量里，在整个访问期间持有",
          "weak_ptr 可以直接用 operator-> 访问对象",
        ],
        answer: 2,
        explanation:
          "lock 返回的 shared_ptr 是唯一的强引用凭证，临时对象一销毁强计数就掉回去，对象可能当场析构。expired 与解引用之间存在竞态，weak_ptr 也没有 operator->。正确做法是一次 lock，保存结果，用完再释放。",
      },
    ],
    interview: [
      {
        q: "线上服务出现内存持续上涨，你怀疑是 shared_ptr 循环引用。如何定位并修复？",
        a: "先确认增长与请求量相关还是与时间相关，排除容器只增不减。然后用 AddressSanitizer 的 LeakSanitizer 或 heaptrack 抓泄漏栈，看对象由哪条 make_shared 路径创建；如果泄漏对象成对出现、且析构函数从未执行，基本可以确认是环。代码层面画出所有权图，找出互相强引用的边，把回边、观察者、缓存索引改成 weak_ptr；对于确实需要双向强引用的结构，在生命周期结束点显式 reset 一条边，或引入会话关闭钩子统一清理。最后补一个回归测试：构造对象、释放外部引用、断言 weak_ptr 已 expired。",
      },
      {
        q: "shared_ptr 和 weak_ptr 的线程安全边界在哪里？多线程下如何安全地共享一个对象？",
        a: "控制块里的强计数与弱计数是原子的，因此不同线程可以同时拷贝、销毁各自的 shared_ptr，也可以同时对同一个 weak_ptr 调用 lock。但这只保护计数，不保护对象本身：多个线程同时读写同一个对象仍然需要锁或其他同步。另一个常见误区是把 shared_ptr 的拷贝当成对指针变量的同步，多个线程读写同一个 shared_ptr 变量依旧有数据竞争，需要 mutex 或 C++20 的 std::atomic<std::shared_ptr<T>>。跨线程传递对象时，先 lock 或拷贝出一个局部 shared_ptr，再在局部引用上操作，是更稳妥的写法。",
      },
    ],
  },
  {
    id: "concept-overload",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M16 / 约束重载",
    title: "concepts 与重载：让约束参与选择",
    subtitle: "把「这个类型能做什么」写进签名，让重载解析在编译期给出唯一答案。",
    difficulty: 3,
    minutes: 34,
    tags: ["concepts", "重载解析", "requires", "偏序", "C++20"],
    objectives: [
      "用 concept 与 requires 子句约束函数模板，并解释约束满足与重载解析的关系",
      "利用约束的包含关系让更具体的重载胜出，而不是继续堆 enable_if",
      "用 requires 表达式描述结构化接口，并判断约束该放在接口还是实现里",
    ],
    concepts: [
      {
        type: "p",
        text: "C++20 之前，限制模板参数只能靠 enable_if、void_t 和一堆 SFINAE 技巧。代码能跑，但错误信息埋在替换失败里，接口要求也看不出来。concepts 把这些约束变成有名字的编译期谓词：它参与重载解析，失败时给出「T 不满足某概念」这样的诊断，而不是几百行模板回溯。",
      },
      {
        type: "code",
        title: "两个互斥的约束重载",
        code: `template <std::integral T>
std::string render(T value) {
    return "integral:" + std::to_string(value);
}

template <std::floating_point T>
std::string render(T value) {
    std::ostringstream out;
    out << std::fixed << std::setprecision(2) << value;
    return "real:" + out.str();
}`,
      },
      {
        type: "h",
        text: "约束是编译期谓词",
      },
      {
        type: "p",
        text: "concept 的本质是一个返回 bool 的常量表达式，只在编译期求值，运行期没有任何残留。std::integral、std::floating_point、std::same_as 都是标准库预定义的概念，也可以自己用 requires 表达式组合。约束满足只说明这个候选可以参与重载，并不保证它是最终被选中的那个；转换序列、非模板优先等规则仍然同时生效。",
      },
      {
        type: "h",
        text: "偏序：更具体的约束胜出",
      },
      {
        type: "p",
        text: "当多个函数模板都可行时，编译器会比较约束的包含关系：如果 A 的约束蕴含 B 的约束，A 就更具体，优先选中。这种关系叫偏序，依据是原子约束的合取与析取结构，而不是文本长短。std::integral<T> && std::same_as<T, long long> 蕴含 std::integral<T>，所以 64 位重载会赢过通用整型重载；如果两个约束互不蕴含，即使都能满足，调用也会歧义。",
      },
      {
        type: "code",
        title: "用合取约束做更细的分派",
        code: `template <std::integral T>
std::string render(T value) {
    return "integral:" + std::to_string(value);
}

template <std::integral T>
    requires (sizeof(T) >= 8)
std::string render(T value) {
    return "integral64:" + std::to_string(value);
}

render(42);      // integral:42
render(42LL);    // integral64:42`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "约束不会推翻基本重载规则",
        text: "非模板函数只要参数完全匹配，仍然优先于模板；约束只负责筛选模板候选与比较模板之间的具体程度。另一个坑是 bool 与 char 都属于 integral，写 std::integral<T> 时它们会一起进来。约束要表达语义要求，而不是「我猜调用方只会传 int」。",
      },
      {
        type: "h",
        text: "requires 表达式：描述能做什么",
      },
      {
        type: "p",
        text: "requires 表达式用来检查一组表达式是否合法，分为简单要求、类型要求、复合要求和嵌套要求。复合要求还能检查返回类型与 noexcept，例如要求 size() 可调用且结果能转成 std::size_t。它检查的是语法层面的可用性，不会验证语义是否正确：一个返回随机数的 size() 也能满足约束。",
      },
      {
        type: "code",
        title: "用 requires 描述结构化接口",
        code: `template <typename T>
concept Sized = requires(const T& value) {
    { value.size() } -> std::convertible_to<std::size_t>;
};

template <Sized T>
std::size_t length(const T& value) {
    return static_cast<std::size_t>(value.size());
}

length(std::string("atlas"));      // 5
length(std::vector<int>{1, 2});    // 2`,
      },
      {
        type: "table",
        headers: ["机制", "约束写在哪", "失败时机", "适合场景"],
        rows: [
          ["enable_if / SFINAE", "返回类型或模板参数", "替换失败，错误信息深", "兼容 C++17 的旧代码"],
          ["concepts 约束", "template-head 或参数", "重载解析阶段，诊断清晰", "模板库接口、算法约束"],
          ["if constexpr", "函数体内部", "实例化阶段", "实现差异，不改变接口"],
          ["虚函数", "基类接口", "运行期派发", "开放类型集合、插件边界"],
        ],
      },
      {
        type: "p",
        text: "C++20 还支持简写函数模板：void log(std::integral auto value) 等价于带约束的模板。它适合短小的工具函数，接口一目了然；但约束一多，显式的 template-head 更容易排版，也方便复用同一个 concept。类模板同样可以约束，例如 template <std::integral T> class Counter，此时 T 不满足约束会在实例化前就报错。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "概念要窄，语义要清",
        text: "概念过宽等于没约束，过窄则把实现细节焊死在接口上。比较不同概念时，问一句：调用方真的需要这个操作，还是只是当前实现碰巧用了它？测试里可以用 static_assert(Concept<T>) 直接验证约束边界，比等模板报错快得多。",
      },
    ],
    exercise: {
      title: "按类型选择渲染重载",
      brief:
        "读取 n 个带标签的字段，调用同一组 render 重载并输出结果。整型、64 位整型、浮点、字符串与 bool 必须落到不同的重载上。",
      requirements: [
        "用 std::integral 约束整型重载，用 std::floating_point 约束浮点重载",
        "额外提供 bool 与 std::string 的非模板重载，bool 必须命中非模板版本",
        "long long 命中 64 位重载，int 命中 32 位重载，二者靠约束偏序区分",
        "浮点固定两位小数；字符串原样输出；bool 输出 true 或 false",
        "输入 n 行 tag value，tag 为 i、l、d、s、b，按行输出 render 结果",
      ],
      starter: `#include <concepts>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

std::string render(bool value) {
    return std::string("flag:") + (value ? "true" : "false");
}

std::string render(const std::string& value) {
    return "text:" + value;
}

template <std::integral T>
std::string render(T value) {
    return "integral:" + std::to_string(value);
}

template <std::integral T>
    requires (sizeof(T) >= 8)
std::string render(T value) {
    // TODO: 与 32 位重载区分，输出 integral64 前缀
    return "integral:" + std::to_string(value);
}

template <std::floating_point T>
std::string render(T value) {
    // TODO: 固定两位小数，输出 real 前缀
    (void)value;
    return "real:";
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    for (int i = 0; i < n; ++i) {
        char tag = 'i';
        std::cin >> tag;
        if (tag == 'i') {
            int value = 0;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else if (tag == 'l') {
            long long value = 0;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else if (tag == 'd') {
            double value = 0.0;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else if (tag == 's') {
            std::string value;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else {
            int raw = 0;
            std::cin >> raw;
            std::cout << render(raw != 0) << '\\n';
        }
    }
    return 0;
}`,
      solution: `#include <concepts>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

std::string render(bool value) {
    return std::string("flag:") + (value ? "true" : "false");
}

std::string render(const std::string& value) {
    return "text:" + value;
}

template <std::integral T>
std::string render(T value) {
    return "integral:" + std::to_string(value);
}

template <std::integral T>
    requires (sizeof(T) >= 8)
std::string render(T value) {
    return "integral64:" + std::to_string(value);
}

template <std::floating_point T>
std::string render(T value) {
    std::ostringstream out;
    out << std::fixed << std::setprecision(2) << value;
    return "real:" + out.str();
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    for (int i = 0; i < n; ++i) {
        char tag = 'i';
        std::cin >> tag;
        if (tag == 'i') {
            int value = 0;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else if (tag == 'l') {
            long long value = 0;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else if (tag == 'd') {
            double value = 0.0;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else if (tag == 's') {
            std::string value;
            std::cin >> value;
            std::cout << render(value) << '\\n';
        } else {
            int raw = 0;
            std::cin >> raw;
            std::cout << render(raw != 0) << '\\n';
        }
    }
    return 0;
}`,
      hint:
        "64 位重载的 requires 子句要直接写在 std::integral 之后，形成更具体的合取约束；如果写成两个互不相关的约束，编译器无法比较，调用会歧义。bool 不要走模板：非模板的 render(bool) 是精确匹配，会赢过 integral 模板。浮点用 ostringstream 才能保留两位小数。",
      success: "你让重载解析承担了类型分派，接口在编译期就完成了选择，运行期一次判断都没有。",
      tests: [
        {
          name: "五种类型各就各位",
          stdin: "5\ni 42\nl 9000000000\nd 3.5\ns atlas\nb 1\n",
          expected:
            "integral:42\nintegral64:9000000000\nreal:3.50\ntext:atlas\nflag:true\n",
        },
        {
          name: "负数与 false",
          stdin: "4\ni -7\nb 0\nd -2.25\ns cpp\n",
          expected: "integral:-7\nflag:false\nreal:-2.25\ntext:cpp\n",
        },
        {
          name: "int 与 long long 边界",
          stdin: "3\nl -9223372036854775808\nl 9223372036854775807\ni 2147483647\n",
          expected:
            "integral64:-9223372036854775808\nintegral64:9223372036854775807\nintegral:2147483647\n",
        },
        {
          name: "综合：极值与类型选择",
          stdin:
            "8\ni -2147483648\nl 2147483648\nd 1000000.5\nb 1\ni 0\nl 0\nd 0.005\ns Native\n",
          expected:
            "integral:-2147483648\nintegral64:2147483648\nreal:1000000.50\nflag:true\nintegral:0\nintegral64:0\nreal:0.01\ntext:Native\n",
        },
        {
          name: "综合：小数舍入与顺序",
          stdin:
            "7\nd 2.675\nd -1.25\nd 123456789.987\nl -9223372036854775808\ni -1\nb 0\ns atlas\n",
          expected:
            "real:2.67\nreal:-1.25\nreal:123456789.99\nintegral64:-9223372036854775808\nintegral:-1\nflag:false\ntext:atlas\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "原子约束与规范化",
      },
      {
        type: "p",
        text: "偏序比较的不是源码文本，而是规范化之后的原子约束。概念定义会被展开，别名模板会被替换，逻辑与或的括号结构会被保留，但同一个原子约束必须在两边以相同形式出现，才可能形成蕴含。这也是为什么自己写 std::same_as<T, int> 与 std::is_same_v<T, int> 不能互相蕴含：它们是两个不同的原子约束。想让重载稳定地选出更具体的版本，最好复用同一个概念，而不是在每处手写等价条件。",
      },
      {
        type: "code",
        title: "互不蕴含的约束会歧义",
        code: `template <typename T>
    requires std::integral<T>
void pick(T) {}

template <typename T>
    requires std::same_as<T, int>
void pick(T) {}

pick(1);   // 两个约束互不蕴含，调用歧义`,
      },
    ],
    quiz: [
      {
        q: "同时存在 integral 重载与 requires (sizeof(T) >= 8) 的 integral 重载时，render(42LL) 会选中哪个？",
        options: [
          "integral 重载，因为它是先声明的",
          "integral 重载，因为 long long 会被转换成 int",
          "64 位重载，因为它的约束更具体并蕴含 integral 约束",
          "两个都选中，编译器随机保留一个",
        ],
        answer: 2,
        explanation:
          "两个模板都可行，且参数类型与转换序列相同，于是进入约束偏序。64 位重载的约束是 integral 与 sizeof 条件的合取，蕴含 integral，因此更具体。先声明不会带来优先级，long long 也不会被窄化成 int 去匹配。",
      },
      {
        q: "关于 concepts 与 requires 子句，哪项描述正确？",
        options: [
          "约束在运行期求值，因此会带来一次分支判断",
          "约束满足就一定会选中该重载，不再看转换序列",
          "约束只影响编译期候选筛选与模板偏序，运行期没有残留",
          "concept 只能用于函数模板，不能用于类模板",
        ],
        answer: 2,
        explanation:
          "concept 是编译期常量表达式，满足与否只决定候选是否可行，并参与模板之间的偏序；最终选择仍然遵守转换序列、非模板优先等规则。类模板同样可以被 concept 约束。",
      },
    ],
    interview: [
      {
        q: "concepts 相比 enable_if 解决了什么问题？在接口设计上你会怎么用？",
        a: "enable_if 把约束藏进返回类型或模板参数，调用方能编译，但读接口的人看不出要求，失败时的错误信息也会展开成很深的替换失败链。concepts 把要求变成有名字、可复用的谓词，出现在签名里，重载解析失败时直接指出哪个约束不满足。接口设计上，我会把概念放在算法与容器的入口，用它表达「需要可哈希」「需要可比较」「需要可迭代」这类语义契约；实现内部的类型差异则用 if constexpr 处理。概念命名要描述能力而不是具体类型，并且尽量窄：过宽等于没约束，过窄会把某个实现细节变成永久接口。",
      },
      {
        q: "约束偏序是如何工作的？什么情况下两个受约束的重载会产生歧义？",
        a: "编译器先做常规重载解析，筛出可行候选；当多个函数模板同样好时，比较它们的约束。若候选 A 的约束由若干原子约束的合取组成，且这些原子约束蕴含候选 B 的约束，A 就更具体。这个过程基于规范化后的原子约束，与源码顺序无关。两个约束互不蕴含时，即使实参同时满足两者，编译器也无法排序，调用会歧义。解决方法通常是让其中一个约束显式包含另一个，例如把公共部分抽成一个概念再与额外条件合取，而不是写两个毫不相关的 requires 子句。",
      },
    ],
  },
  {
    id: "compile-time-if",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M17 / 编译期分支",
    title: "if constexpr：让分支在编译期消失",
    subtitle: "未选中的分支不会被实例化，泛型代码终于可以安全地谈论类型专属成员。",
    difficulty: 2,
    minutes: 30,
    tags: ["if constexpr", "type_traits", "variant", "编译期", "C++20"],
    objectives: [
      "用 if constexpr 根据类型属性选择实现，并解释丢弃语句的实例化规则",
      "用 is_same_v、is_integral_v、is_floating_point_v 组织分支，避免非法表达式被实例化",
      "判断 if constexpr 与 concepts、虚函数、标签分派各自的边界",
    ],
    concepts: [
      {
        type: "p",
        text: "C++17 之前，模板里想按类型走不同路径，只能靠标签分派、函数重载或 SFINAE。分支写在函数体外，控制流被拆成好几个辅助函数。if constexpr 把条件放回函数体：条件必须是编译期常量，未选中的分支成为丢弃语句，不再实例化。",
      },
      {
        type: "code",
        title: "一个函数处理三种类型",
        code: `template <typename T>
std::string kind(const T& value) {
    if constexpr (std::is_same_v<T, std::string>) {
        return "text:" + value;
    } else if constexpr (std::is_arithmetic_v<T>) {
        return "number:" + std::to_string(value);
    } else {
        return "other";
    }
}`,
      },
      {
        type: "h",
        text: "丢弃的分支不实例化",
      },
      {
        type: "p",
        text: "丢弃语句仍然要能通过语法分析，但其中依赖模板参数的构造不会被实例化。这就是它比普通 if 强的地方：int 走进 arithmetic 分支时，text 分支里的 value.size() 根本不会被检查，哪怕 int 没有 size()。反过来说，不依赖模板参数的错误在定义时就会报出来，两个分支都得是语法合法的代码。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "在模板外，丢弃语句仍会被完整检查",
        text: "if constexpr 只有在模板里才有「不实例化」的待遇。写在普通函数里时，即使条件为 false，丢弃语句也会被完整检查，写错类型照样编译失败。它此时更接近编译期常量折叠，而不是条件编译。",
      },
      {
        type: "h",
        text: "traits 是条件表达式",
      },
      {
        type: "p",
        text: "标准库的 type traits 提供了一批编译期布尔常量：is_same_v、is_integral_v、is_floating_point_v、is_pointer_v、is_trivially_copyable_v。它们可以直接作为 if constexpr 的条件，也可以组合成更复杂的常量表达式。处理 cv 与引用时先用 std::decay_t 或 std::remove_cvref_t 归一化，否则 const int& 与 int 会被当成不同类型。",
      },
      {
        type: "code",
        title: "归一化之后再分派",
        code: `template <typename T>
void store(T&& value) {
    using U = std::remove_cvref_t<T>;
    if constexpr (std::is_integral_v<U>) {
        // 整数路径
    } else if constexpr (std::is_floating_point_v<U>) {
        // 浮点路径
    } else {
        static_assert(always_false<U>::value, "unsupported type");
    }
}`,
      },
      {
        type: "table",
        headers: ["机制", "决定时机", "类型集合", "典型场景"],
        rows: [
          ["if constexpr", "模板实例化时", "编译期封闭", "同一算法的类型专属实现"],
          ["concepts 重载", "重载解析时", "编译期封闭", "对外接口的约束与分派"],
          ["虚函数", "运行期", "运行期开放", "插件、异构容器、稳定 ABI"],
          ["标签分派", "重载解析时", "编译期封闭", "兼容旧标准或需要显式标签"],
        ],
      },
      {
        type: "p",
        text: "if constexpr 不应该替代接口约束。它解决的是「实现怎么写」，不是「哪些类型可以调用」。如果一个函数只对整数有意义，应该用 concept 把非整数挡在签名外，而不是在函数体最后写一个 static_assert。前者让调用方在重载解析阶段就得到清晰错误，后者要等实例化到函数体深处才失败。",
      },
      {
        type: "code",
        title: "编译期计算与立即函数",
        code: `consteval int square(int value) {
    return value * value;
}

constexpr int k = square(7);   // 49，编译期完成

template <typename T>
constexpr auto twice(T value) {
    if constexpr (std::is_integral_v<T>) {
        return value * 2;
    } else {
        return value + value;
    }
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 dependent false 兜底",
        text: "在模板的最后一个 else 里写 static_assert(false) 在 C++20 是非法的，因为编译器在解析阶段就能判定它失败。把条件做成依赖 T 的形式，例如 always_false<T>::value，才能保证只有真正实例化到这条分支时才触发。",
      },
      {
        type: "p",
        text: "std::variant 与 std::visit 是 if constexpr 的常见搭档：variant 在运行期保存索引，visit 把当前备选类型还原成静态类型，访问器内部再用 if constexpr 按类型分支。这样既有运行期的异构容器，又有编译期的零开销分支。代价是每个备选类型都会实例化一份访问器代码，类型越多，二进制越大。",
      },
    ],
    exercise: {
      title: "variant 字段的编译期分派",
      brief:
        "把 n 条带标签的字段存进 variant，用一次 std::visit 加 if constexpr 按类型输出，并汇总整数、浮点、字符数与真值计数。",
      requirements: [
        "用 std::variant<int, long long, double, std::string, bool> 保存字段",
        "在 std::visit 的泛型访问器里用 if constexpr 区分 bool、string、浮点与整型",
        "整型按宽度输出 int32 或 int64 前缀，浮点固定两位小数，字符串输出长度",
        "输出每条字段后，再输出 ints、reals、chars、flags 四行汇总",
        "汇总里整数累加到 long long，浮点累加到 double，字符串按字节长度累加",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <type_traits>
#include <variant>
#include <vector>

std::string format_real(double value) {
    std::ostringstream out;
    out << std::fixed << std::setprecision(2) << value;
    return out.str();
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    using Value = std::variant<int, long long, double, std::string, bool>;
    std::vector<Value> values;
    values.reserve(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        char tag = 'i';
        std::cin >> tag;
        if (tag == 'i') {
            int value = 0;
            std::cin >> value;
            values.emplace_back(value);
        } else if (tag == 'l') {
            long long value = 0;
            std::cin >> value;
            values.emplace_back(value);
        } else if (tag == 'd') {
            double value = 0.0;
            std::cin >> value;
            values.emplace_back(value);
        } else if (tag == 's') {
            std::string value;
            std::cin >> value;
            values.emplace_back(std::move(value));
        } else {
            int raw = 0;
            std::cin >> raw;
            values.emplace_back(raw != 0);
        }
    }

    long long int_sum = 0;
    double real_sum = 0.0;
    std::size_t chars = 0;
    int flag_count = 0;

    for (const Value& value : values) {
        std::visit([&](const auto& item) {
            using T = std::decay_t<decltype(item)>;
            (void)sizeof(T);
            // TODO: 用 if constexpr 按 T 输出，并更新四个汇总变量
            (void)item;
        }, value);
    }

    std::cout << "ints=" << int_sum << '\\n';
    std::cout << "reals=" << format_real(real_sum) << '\\n';
    std::cout << "chars=" << chars << '\\n';
    std::cout << "flags=" << flag_count << '\\n';
    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <type_traits>
#include <variant>
#include <vector>

std::string format_real(double value) {
    std::ostringstream out;
    out << std::fixed << std::setprecision(2) << value;
    return out.str();
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    using Value = std::variant<int, long long, double, std::string, bool>;
    std::vector<Value> values;
    values.reserve(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        char tag = 'i';
        std::cin >> tag;
        if (tag == 'i') {
            int value = 0;
            std::cin >> value;
            values.emplace_back(value);
        } else if (tag == 'l') {
            long long value = 0;
            std::cin >> value;
            values.emplace_back(value);
        } else if (tag == 'd') {
            double value = 0.0;
            std::cin >> value;
            values.emplace_back(value);
        } else if (tag == 's') {
            std::string value;
            std::cin >> value;
            values.emplace_back(std::move(value));
        } else {
            int raw = 0;
            std::cin >> raw;
            values.emplace_back(raw != 0);
        }
    }

    long long int_sum = 0;
    double real_sum = 0.0;
    std::size_t chars = 0;
    int flag_count = 0;

    for (const Value& value : values) {
        std::visit([&](const auto& item) {
            using T = std::decay_t<decltype(item)>;
            if constexpr (std::is_same_v<T, bool>) {
                std::cout << "flag:" << (item ? "true" : "false") << '\\n';
                if (item) ++flag_count;
            } else if constexpr (std::is_same_v<T, std::string>) {
                std::cout << "text(" << item.size() << "):" << item << '\\n';
                chars += item.size();
            } else if constexpr (std::is_floating_point_v<T>) {
                std::cout << "real:" << format_real(item) << '\\n';
                real_sum += item;
            } else if constexpr (std::is_integral_v<T>) {
                if constexpr (sizeof(T) >= 8) {
                    std::cout << "int64:" << item << '\\n';
                } else {
                    std::cout << "int32:" << item << '\\n';
                }
                int_sum += item;
            } else {
                static_assert(!sizeof(T), "unsupported type");
            }
        }, value);
    }

    std::cout << "ints=" << int_sum << '\\n';
    std::cout << "reals=" << format_real(real_sum) << '\\n';
    std::cout << "chars=" << chars << '\\n';
    std::cout << "flags=" << flag_count << '\\n';
    return 0;
}`,
      hint:
        "variant 的每个备选类型都会实例化一次访问器，所以分支里可以放心写 item.size() 或数值运算，只有当前类型的那条会被实例化。整数分支里再套一层 if constexpr (sizeof(T) >= 8) 区分宽度。sum 用 long long 接住 int，避免 32 位溢出。",
      success: "你把运行期的类型索引交给 variant，把类型差异留在编译期解决。分支没有虚表，也没有多余的运行期判断。",
      tests: [
        {
          name: "混合字段与汇总",
          stdin: "5\ni 10\nl 20\nd 1.5\ns abc\nb 1\n",
          expected:
            "int32:10\nint64:20\nreal:1.50\ntext(3):abc\nflag:true\nints=30\nreals=1.50\nchars=3\nflags=1\n",
        },
        {
          name: "负数、空真值与短文本",
          stdin: "4\ni -5\nd -2.25\ns x\nb 0\n",
          expected:
            "int32:-5\nreal:-2.25\ntext(1):x\nflag:false\nints=-5\nreals=-2.25\nchars=1\nflags=0\n",
        },
        {
          name: "64 位边界与累加",
          stdin: "3\nl 9223372036854775807\nl -9223372036854775808\ni 2147483647\n",
          expected:
            "int64:9223372036854775807\nint64:-9223372036854775808\nint32:2147483647\nints=2147483646\nreals=0.00\nchars=0\nflags=0\n",
        },
        {
          name: "综合：宽度、符号与累加",
          stdin:
            "8\ni -2147483648\nl 5000000000\nd 0.25\nd 0.75\ns native\nb 1\nl -3\ni 12\n",
          expected:
            "int32:-2147483648\nint64:5000000000\nreal:0.25\nreal:0.75\ntext(6):native\nflag:true\nint64:-3\nint32:12\nints=2852516361\nreals=1.00\nchars=6\nflags=1\n",
        },
        {
          name: "综合：浮点汇总与类型顺序",
          stdin: "7\nd 2.5\nd 0.25\nd -0.5\ni -1\nl -1\ns atlas\nb 0\n",
          expected:
            "real:2.50\nreal:0.25\nreal:-0.50\nint32:-1\nint64:-1\ntext(5):atlas\nflag:false\nints=-2\nreals=2.25\nchars=5\nflags=0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "两阶段查找与丢弃语句",
      },
      {
        type: "p",
        text: "模板在定义时检查不依赖模板参数的名字，在实例化时检查依赖名字。if constexpr 的丢弃只发生在实例化阶段，因此分支里依赖 T 的表达式不会被实例化，但分支本身仍要能解析。最常见的兜底写法是定义一个 dependent false，再在最后的 else 里 static_assert。直接写 static_assert(false) 在 C++20 里即使位于丢弃分支也可能被诊断，不能依赖它。",
      },
      {
        type: "code",
        title: "dependent false 的正确写法",
        code: `template <typename>
struct always_false : std::false_type {};

template <typename T>
void only_integral(T value) {
    if constexpr (std::is_integral_v<T>) {
        std::cout << value << '\\n';
    } else {
        static_assert(always_false<T>::value, "只支持整数类型");
    }
}`,
      },
    ],
    quiz: [
      {
        q: "在函数模板里，if constexpr 的未选中分支会怎样处理？",
        options: [
          "完全不解析，语法错误也会被忽略",
          "仍然解析，但其中依赖模板参数的构造不会被实例化",
          "像普通 if 一样在运行期跳过",
          "会被预处理器删除，不进入编译",
        ],
        answer: 1,
        explanation:
          "丢弃语句仍要能通过语法分析，不依赖模板参数的错误在定义时就会报出来；只有依赖 T 的表达式才等到实例化，并且未选中时不实例化。它不是预处理器指令，也不是运行期分支。",
      },
      {
        q: "把 if constexpr (false) 写在普通函数而不是模板里，会发生什么？",
        options: [
          "丢弃语句被完全忽略，里面的错误不会报",
          "编译器报错，因为普通函数里的丢弃语句仍会被完整检查",
          "函数被静默删除",
          "行为未定义",
        ],
        answer: 1,
        explanation:
          "if constexpr 的「不实例化」只适用于模板实例化。在非模板语境里，丢弃语句仍会被完整检查，写错类型照样编译失败；此时它更接近编译期常量折叠。",
      },
    ],
    interview: [
      {
        q: "if constexpr 与 concepts 都能在编译期做类型分派，你会如何划分它们的职责？",
        a: "concepts 管接口：它回答「哪些类型允许调用这个函数」，失败发生在重载解析阶段，调用方看到的是约束不满足，而不是函数体深处的模板错误。if constexpr 管实现：同一个函数对不同类型的处理细节不同，但接口对它们都成立，分支只在实例化时选择。实际写法是先用 concept 把非法类型挡在门外，再在函数体内用 if constexpr 处理合法类型之间的差异。如果一个分支只对某类类型有意义，且调用方不该看见其它类型，那它应该升级成受约束的重载，而不是藏在 if constexpr 里。",
      },
      {
        q: "if constexpr 会带来哪些编译期与二进制成本？在大型项目里如何控制？",
        a: "每个实例化都会生成一份函数代码，分支虽然被丢弃，但模板本身仍要为每个类型实例化一次；类型越多、分支越多，编译时间和二进制体积越大。控制手段包括：把与类型无关的逻辑抽到普通函数或非模板基类里，只让薄薄一层分派留在模板中；用 concept 收窄可接受类型，减少意外实例化；在边界处改用 variant 或虚函数，避免模板向整棵调用树扩散；对热点路径检查生成的汇编，确认分支确实消失，而不是被编译器保留成运行期判断。",
      },
    ],
  },
];
