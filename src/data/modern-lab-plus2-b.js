// Native Atlas · 现代 C++ 对象模型补充（Native Lab Plus 2 B）
// 与 modern.js 共用同一套 schema：concepts 只使用 p / h / code / callout / table / list。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖第三方库，也不访问文件系统。

export const MODERN_LAB_PLUS2_B_LESSONS = [
  {
    id: "move-constructor",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M07 / 移动构造",
    title: "移动构造与移动赋值：把资源接管过来",
    subtitle: "std::move 只是把左值转成右值，真正的转移发生在你自己写的移动操作里。",
    difficulty: 3,
    minutes: 30,
    tags: ["移动构造", "右值引用", "noexcept", "五法则", "moved-from"],
    objectives: [
      "写出接管堆资源、清空源对象且可安全自赋值的移动构造与移动赋值",
      "解释 noexcept 为什么决定 vector 扩容时选择移动还是拷贝",
      "区分 std::move 的静态转换语义与真正的资源转移，并正确处理 moved-from 对象",
    ],
    concepts: [
      {
        type: "p",
        text: "拷贝一个 Buffer 意味着重新分配同样大的内存，再把每个元素复制过去；移动一个 Buffer 只应该转移那块内存的所有权。区别不在语法，而在成本模型：拷贝是 O(n) 且可能抛异常，移动应当是 O(1) 且不分配新内存。C++11 引入右值引用，让编译器能区分「这个对象即将销毁，可以把资源拿走」与「这个对象还要继续用，必须复制」。移动构造和移动赋值就是接收右值引用的两个特殊成员函数。",
      },
      {
        type: "code",
        title: "五法则的最小完整版本",
        code: `class Buffer {
public:
    Buffer() = default;

    Buffer(const Buffer& other) : data_(other.data_) {}

    Buffer(Buffer&& other) noexcept : data_(std::move(other.data_)) {
        other.data_.clear();
    }

    Buffer& operator=(const Buffer& other) {
        if (this != &other) {
            data_ = other.data_;
        }
        return *this;
    }

    Buffer& operator=(Buffer&& other) noexcept {
        if (this != &other) {
            data_ = std::move(other.data_);
            other.data_.clear();
        }
        return *this;
    }

private:
    std::vector<int> data_;
};`,
      },
      {
        type: "p",
        text: "标准对 moved-from 只承诺「有效但未指定」：对象仍然可以析构、可以赋值，也可以调用不依赖具体值的不变量操作，但不保证为空。std::vector 被移动后通常为空，std::string 则可能保留一块已经搬走内容的内存。不要把「移动后一定为空」写进业务逻辑。本课的 Buffer 在移动后清空源对象，那是这个类自己更强的契约，不是语言规则；换成一个只把指针置空的实现，同样合法。",
      },
      {
        type: "h",
        text: "noexcept 不是装饰，是类型系统的一部分",
      },
      {
        type: "p",
        text: "移动构造如果声明为 noexcept，vector 在扩容时才能放心地把旧元素逐个移动过去：移动不会抛异常，扩容失败只剩「分配新内存失败」一种情况，容器可以保持强异常保证。如果移动可能抛异常而拷贝构造可用，std::move_if_noexcept 会选择拷贝，它宁可付出 O(n) 的复制成本，也不愿在搬了一半时抛异常、把旧容器留在半移动状态。拷贝构造被删除时没有退路，容器只能移动，此时异常安全退化为基本保证。",
      },
      {
        type: "code",
        title: "让编译器替你检查 noexcept",
        code: `#include <memory>
#include <type_traits>
#include <utility>
#include <vector>

static_assert(std::is_nothrow_move_constructible_v<Buffer>);
static_assert(std::is_nothrow_move_assignable_v<Buffer>);
static_assert(!std::is_copy_constructible_v<std::unique_ptr<int>>);

std::vector<Buffer> buffers;
buffers.reserve(4);
buffers.push_back(Buffer());
buffers.push_back(Buffer());
buffers.push_back(Buffer());
buffers.push_back(Buffer());
buffers.push_back(Buffer());   // 第 5 次触发扩容，旧元素被 noexcept 移动`,
      },
      {
        type: "table",
        headers: ["你声明了什么", "拷贝构造", "移动构造", "结果"],
        rows: [
          ["什么都没写", "按成员能力生成或删除", "按成员能力生成或删除", "逐成员拷贝或移动"],
          ["析构函数", "仍然生成", "不生成", "移动退化为拷贝"],
          ["拷贝构造或拷贝赋值", "生成", "不生成", "移动退化为拷贝"],
          ["移动构造或移动赋值", "被删除", "生成", "类型变为只可移动"],
          ["拷贝和移动都 = default", "生成", "生成", "按成员能力决定"],
        ],
      },
      {
        type: "p",
        text: "一旦类需要手写析构、拷贝或移动中的任何一个，通常五个都要重新审视，这就是五法则。更现代的做法是零法则：把资源交给 std::vector、std::string、std::unique_ptr，让编译器生成的特殊成员函数逐成员完成正确的事。手写移动只在包装裸资源、文件描述符或第三方句柄时才有必要，而且最好把裸资源收进一个只负责所有权的 RAII 小类型，外层继续享受零法则。",
      },
      {
        type: "p",
        text: "std::move 本身不移动任何东西，它只是一个到右值引用的 static_cast。真正决定资源是否转移的，是目标类型有没有接收右值引用的构造函数或赋值运算符。对 const 对象调用 std::move 得到 const T&&，它无法绑定到 T&&；若拷贝构造可用，只会匹配拷贝构造，于是代码看起来在移动，实际仍在深拷贝，若拷贝也被删除则直接编译失败。同理，对内置类型使用 std::move 没有任何收益，int 的移动就是拷贝。",
      },
      {
        type: "code",
        title: "按值接收，把移动留给调用方",
        code: `void consume(std::vector<int> values);   // 按值接收

std::vector<int> data(1024, 7);
consume(std::move(data));                // 调用方决定是移动还是拷贝

class Task {
public:
    Task() = default;
    Task(const Task&) = delete;
    Task& operator=(const Task&) = delete;
    Task(Task&&) noexcept = default;
    Task& operator=(Task&&) noexcept = default;
};`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "自移动赋值必须先判断",
        text: "x = std::move(x) 在语法上完全合法。如果移动赋值先释放自己的资源、再从同一个对象偷指针，资源已经被释放，偷回来的就是悬空指针。标准库容器通常能容忍自移动，但你自己写的类未必。移动赋值的第一行应当是 if (this != &other)，自赋值时直接返回。",
      },
      {
        type: "p",
        text: "返回值优化（RVO）让函数直接在被调用方预留的空间里构造返回值，连一次移动都不需要。C++17 起，返回纯右值时复制消除是强制的。对具名局部变量，编译器也普遍执行 NRVO；即使不执行，return local; 会自动把 local 当成右值，触发隐式移动。写成 return std::move(local); 反而会阻止 NRVO，把一个可能零成本的返回变成至少一次移动，是常见的负优化。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "默认先写零法则",
        text: "能交给标准容器和智能指针的资源，就不要自己管理；确实要手写移动时，把移动构造和移动赋值都标成 noexcept，并在移动后让源对象处于可析构、可重新赋值的状态。若一个类只可移动不可拷贝，明确把拷贝操作 = delete，让错误在编译期暴露，而不是留到运行期。",
      },
      {
        type: "p",
        text: "移动语义也会影响算法与容器接口。std::sort 在交换元素时优先使用移动，std::vector::push_back 对右值实参调用移动构造，std::make_unique 把参数完美转发给构造函数。理解这些接口的共同点：它们都接受 T&& 或按值接收，然后在内部分配或重排时把资源搬走。你写的类型只要正确实现移动，就能免费获得这些优化。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么移动构造通常要清空源对象" },
      {
        type: "p",
        text: "把指针成员置空不是语言要求，而是为了让源对象析构时不释放已经交出去的内存。以 unique_ptr 为例，移动后源指针必须为空，否则两个对象会在析构时 delete 同一块内存。手写 Buffer 时，vector 的移动已经保证源处于有效状态，额外 clear 只是让「源为空」成为可观察的契约。若类里有裸指针，必须在移动构造里把源指针设为 nullptr，并让析构函数容忍空指针；这两件事要一起做，缺一个就会双删。",
      },
      {
        type: "code",
        title: "moved-from 对象可以重新赋值后再使用",
        code: `std::vector<int> a(4096, 7);
std::vector<int> b(std::move(a));   // b 接管资源，a 变为空

a = std::vector<int>(128, 7);       // moved-from 对象可以重新赋值
std::cout << a.size() << '\\n';   // 128

// 不要依赖 a 在重新赋值前的具体内容
// 只应依赖：a 可以析构、可以赋值、可以安全地销毁`,
      },
    ],
    exercise: {
      title: "移动语义的所有权账本",
      brief:
        "实现一个带拷贝与移动计数的 Buffer，按命令模拟拷贝赋值、移动赋值、移动构造和自移动赋值，最后输出每一步的缓冲区大小与累计计数。",
      requirements: [
        "第一行是整数 n（1 ≤ n ≤ 100），随后 n 条命令",
        "create NAME COUNT VALUE 用 COUNT 个 VALUE 重置缓冲区，输出 created NAME COUNT",
        "copy FROM TO 执行拷贝赋值，输出 copied TO SIZE；move FROM TO 执行移动赋值，输出 moved TO SIZE from=SOURCE_SIZE",
        "construct FROM TO 用移动构造在 TO 处新建缓冲区（TO 尚不存在），输出 constructed TO SIZE from=SOURCE_SIZE；self NAME 对自身执行移动赋值，输出 self NAME SIZE",
        "移动之后源缓冲区必须为空；每次真正执行的拷贝或移动让对应计数加一，自赋值不计；count 输出 copies=X moves=Y，sum 输出 sum NAME TOTAL",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <map>
#include <string>
#include <utility>
#include <vector>

class Buffer {
public:
    Buffer() = default;

    Buffer(const Buffer& other) : data_(other.data_) {
        // 补全：拷贝计数
    }

    Buffer(Buffer&& other) noexcept : data_(std::move(other.data_)) {
        // 补全：移动计数与清空源对象
    }

    Buffer& operator=(const Buffer& other) {
        // 补全：自赋值检查与拷贝计数
        return *this;
    }

    Buffer& operator=(Buffer&& other) noexcept {
        // 补全：自赋值检查、移动计数与清空源对象
        return *this;
    }

    void fill(int count, int value) {
        data_.assign(static_cast<std::size_t>(count), value);
    }

    long long sum() const {
        // 补全：返回所有元素之和
        return 0;
    }

    std::size_t size() const { return data_.size(); }

    static int copies() { return copies_; }
    static int moves() { return moves_; }

private:
    std::vector<int> data_;
    inline static int copies_ = 0;
    inline static int moves_ = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::map<std::string, Buffer> buffers;
    for (int i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;
        // 补全：解析 create / copy / move / construct / self / sum / count
    }
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <map>
#include <string>
#include <utility>
#include <vector>

class Buffer {
public:
    Buffer() = default;

    Buffer(const Buffer& other) : data_(other.data_) { ++copies_; }

    Buffer(Buffer&& other) noexcept : data_(std::move(other.data_)) {
        ++moves_;
        other.data_.clear();
    }

    Buffer& operator=(const Buffer& other) {
        if (this != &other) {
            data_ = other.data_;
            ++copies_;
        }
        return *this;
    }

    Buffer& operator=(Buffer&& other) noexcept {
        if (this != &other) {
            data_ = std::move(other.data_);
            ++moves_;
            other.data_.clear();
        }
        return *this;
    }

    ~Buffer() = default;

    void fill(int count, int value) {
        data_.assign(static_cast<std::size_t>(count), value);
    }

    long long sum() const {
        long long total = 0;
        for (int value : data_) {
            total += value;
        }
        return total;
    }

    std::size_t size() const { return data_.size(); }

    static int copies() { return copies_; }
    static int moves() { return moves_; }

private:
    std::vector<int> data_;
    inline static int copies_ = 0;
    inline static int moves_ = 0;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::map<std::string, Buffer> buffers;

    for (int i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;

        if (command == "create") {
            std::string name;
            int count = 0;
            int value = 0;
            std::cin >> name >> count >> value;
            buffers[name].fill(count, value);
            std::cout << "created " << name << ' ' << count << '\\n';
        } else if (command == "copy") {
            std::string from;
            std::string to;
            std::cin >> from >> to;
            buffers[to] = buffers[from];
            std::cout << "copied " << to << ' ' << buffers[to].size() << '\\n';
        } else if (command == "move") {
            std::string from;
            std::string to;
            std::cin >> from >> to;
            buffers[to] = std::move(buffers[from]);
            std::cout << "moved " << to << ' ' << buffers[to].size()
                      << " from=" << buffers[from].size() << '\\n';
        } else if (command == "construct") {
            std::string from;
            std::string to;
            std::cin >> from >> to;
            buffers.try_emplace(to, std::move(buffers.at(from)));
            std::cout << "constructed " << to << ' ' << buffers[to].size()
                      << " from=" << buffers[from].size() << '\\n';
        } else if (command == "self") {
            std::string name;
            std::cin >> name;
            buffers[name] = std::move(buffers[name]);
            std::cout << "self " << name << ' ' << buffers[name].size() << '\\n';
        } else if (command == "sum") {
            std::string name;
            std::cin >> name;
            std::cout << "sum " << name << ' ' << buffers[name].sum() << '\\n';
        } else if (command == "count") {
            std::cout << "copies=" << Buffer::copies()
                      << " moves=" << Buffer::moves() << '\\n';
        }
    }
    return 0;
}`,
      hint: "移动赋值先判断 this != &other，再转移 vector 并 clear 源对象。construct 用 try_emplace 直接在 map 节点里移动构造，避免产生临时对象而多计一次移动。计数只在真正执行拷贝或移动时加一；self 命令走的是自己的移动赋值，自赋值分支应当不计数。",
      success: "你让移动构造、移动赋值、自赋值和 moved-from 复用都落到了可观察的输出上。下一步要回答的是：编译器怎么知道该调用哪个函数？带着这个问题进入虚函数与虚表。",
      tests: [
        {
          name: "基础：创建与移动",
          stdin: "5\ncreate a 3 7\nmove a b\nsum b\nsum a\ncount\n",
          expected:
            "created a 3\nmoved b 3 from=0\nsum b 21\nsum a 0\ncopies=0 moves=1\n",
        },
        {
          name: "基础：拷贝后互不影响",
          stdin: "5\ncreate a 2 5\ncopy a b\ncreate a 1 9\nsum b\ncount\n",
          expected:
            "created a 2\ncopied b 2\ncreated a 1\nsum b 10\ncopies=1 moves=0\n",
        },
        {
          name: "自移动赋值不改变内容",
          stdin: "4\ncreate a 4 2\nself a\nsum a\ncount\n",
          expected: "created a 4\nself a 4\nsum a 8\ncopies=0 moves=0\n",
        },
        {
          name: "综合：覆盖旧资源与多步转移",
          stdin:
            "9\ncreate a 3 2\ncreate b 2 10\nmove a b\ncopy b c\nconstruct c d\nsum d\nsum b\nsum c\ncount\n",
          expected:
            "created a 3\ncreated b 2\nmoved b 3 from=0\ncopied c 3\nconstructed d 3 from=0\nsum d 6\nsum b 6\nsum c 0\ncopies=1 moves=2\n",
        },
        {
          name: "综合：moved-from 重用与计数",
          stdin:
            "10\ncreate x 5 -1\ncreate y 1 4\ncopy x y\nself y\nmove y z\ncreate y 2 3\nsum z\nsum y\nsum x\ncount\n",
          expected:
            "created x 5\ncreated y 1\ncopied y 5\nself y 5\nmoved z 5 from=0\ncreated y 2\nsum z -5\nsum y 6\nsum x -5\ncopies=1 moves=1\n",
        },
      ],
    },
    quiz: [
      {
        q: "执行 Buffer b = std::move(a); 之后，标准对 a 的状态保证是什么？",
        options: [
          "a 一定变成空缓冲区",
          "a 有效但内容未指定，可以析构和重新赋值",
          "a 已经被销毁，不能再访问",
          "编译错误，移动构造不能这样调用",
        ],
        answer: 1,
        explanation:
          "标准只保证 moved-from 对象处于有效但未指定的状态，不保证为空。本课的 Buffer 清空源对象是类自己更强的契约；换成 std::string 时，源对象可能仍保留一块已搬走内容的内存。",
      },
      {
        q: "一个类型的移动构造没有标 noexcept，但有可用的拷贝构造。std::vector 扩容时通常会怎么做？",
        options: [
          "一定逐个移动旧元素",
          "退回逐个拷贝旧元素，以维持强异常保证",
          "直接编译失败",
          "调用 std::terminate 终止程序",
        ],
        answer: 1,
        explanation:
          "vector 通过 std::move_if_noexcept 选择：移动可能抛异常时，为了在异常发生时旧容器仍然完整，它会选择拷贝。只有拷贝不可用或移动被证明不会抛异常时，才放心移动。",
      },
    ],
    interview: [
      {
        q: "移动构造为什么通常要标成 noexcept？它对容器和算法分别意味着什么？",
        a: "标成 noexcept 等于向标准库承诺转移资源不会失败，于是 vector 扩容可以放心移动而不是拷贝，强异常保证也更容易维持。std::move_if_noexcept 会检查这个属性；没有它，容器在拷贝可用时退回拷贝，移动语义的性能收益就丢了。对算法来说，noexcept 移动让 swap、sort 和容器重排可以无条件使用移动，异常路径也不必回滚已经搬走的元素。注意只有确实不抛异常时才标，谎报会让异常直接触发 std::terminate。",
      },
      {
        q: "std::move 到底做了什么？moved-from 对象还能怎么用？",
        a: "std::move 只是一个到 T&& 的 static_cast，它不移动任何资源；真正的转移由目标类型的移动构造或移动赋值完成。moved-from 对象处于有效但未指定的状态，标准保证它可以析构、可以重新赋值，也可以调用不依赖具体值的不变量操作，但不保证为空或等于某个确定值。工程上只应依赖这些保证，不要读取它的内容做业务判断；需要复用时先重新赋值，再使用。",
      },
    ],
  },
  {
    id: "inheritance-vtable",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M08 / 继承与虚表",
    title: "继承、虚表与动态派发",
    subtitle: "虚函数不是魔法：每个对象带一个表指针，每次调用多一次间接寻址。",
    difficulty: 3,
    minutes: 32,
    tags: ["继承", "虚函数", "vtable", "虚析构", "override"],
    objectives: [
      "从对象布局与两次解引用的角度解释一次虚调用真实发生了什么",
      "写出带虚析构的抽象基类，并说明通过基类指针删除时析构如何派发",
      "区分虚调用、限定名调用与对象切片，避免在构造和析构中依赖动态类型",
    ],
    concepts: [
      {
        type: "p",
        text: "继承让派生类对象内嵌一个基类子对象，派生类指针可以隐式转换为基类指针，转换时编译器负责把地址调整到基类子对象的起始位置。public 继承表达 is-a：凡是接受 Shape& 的函数，都应该能接受 Circle。基类定义接口与公共状态，派生类只补充差异；如果派生类并不满足基类的全部契约，就应该改用组合，而不是为了复用几行代码而继承。",
      },
      {
        type: "code",
        title: "抽象基类定义接口，派生类只补差异",
        code: `class Shape {
public:
    virtual ~Shape() = default;
    virtual double area() const = 0;
    virtual std::string describe() const { return "shape"; }
};

class Circle : public Shape {
public:
    explicit Circle(double radius) : radius_(radius) {}

    double area() const override {
        return 3.141592653589793 * radius_ * radius_;
    }

    std::string describe() const override { return "circle"; }

private:
    double radius_;
};`,
      },
      {
        type: "p",
        text: "主流实现（Itanium C++ ABI）给每个多态类生成一张静态虚函数表，表里按固定顺序存放：offset-to-top、type_info 指针、若干虚函数槽位；每个对象在偏移 0 处放一个 vptr 指向这张表。派生类覆盖某个虚函数时，只是把表里对应槽位换成自己的函数地址；没有覆盖就沿用基类地址。同一类的所有对象共享一张表，因此 vptr 是每个对象固定几字节的开销，而表本身每个类只有一份。",
      },
      {
        type: "code",
        title: "虚表的概念模型（不是标准规定的内存布局）",
        code: `struct ShapeVTable {
    long offset_to_top;
    const void* type_info;
    void (*destroy)(Shape*);
    double (*area)(const Shape*);
    std::string (*describe)(const Shape*);
};

// 每个 Shape 对象里有一个指向 ShapeVTable 的隐藏指针
// Circle 的覆盖函数地址被写进 Circle 自己的那张表`,
      },
      {
        type: "p",
        text: "一次 p->area() 在机器层面是：从对象头部取出 vptr，按固定偏移取出函数地址，把 p 作为第一个参数传入，再间接调用。相比普通函数调用，多了一次内存加载和一次间接跳转；真正的代价还包括编译器无法内联、无法跨调用做常量传播，以及间接跳转对分支预测器不友好。热循环里成千上万次虚调用，开销会从几个周期累积成可观的数字。",
      },
      {
        type: "table",
        headers: ["写法", "绑定时机", "是否查表", "说明"],
        rows: [
          ["p->area()", "运行期", "是", "按动态类型派发"],
          ["p->Shape::describe()", "编译期", "否", "显式调用基类实现"],
          ["shape.area()（具体对象）", "编译期", "通常否", "编译器可直接去虚化"],
          ["p->area() 且签名标 final", "编译期可去虚化", "可能否", "封闭层次，便于内联"],
        ],
      },
      {
        type: "p",
        text: "override 让编译器检查签名是否真的覆盖了基类虚函数：参数类型、const、引用限定符任一不同，都会报错，而不是悄悄变成一个无关的新函数。final 表示这个虚函数或这个类不再被覆盖，编译器因此可以把通过该类型发起的调用去虚化。C++ 还允许协变返回类型：派生类覆盖函数可以返回指向更派生类型的指针或引用，但返回类型必须与基类版本兼容。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "非虚析构加基类指针删除就是未定义行为",
        text: "通过基类指针 delete 一个派生类对象时，如果基类析构函数不是 virtual，行为未定义。典型后果是只调用基类析构、派生类的成员没有释放；更糟的是 operator delete 可能用错误的大小。规则很简单：只要一个类打算被多态使用，析构函数就写成 virtual；如果不打算通过基类指针删除，可以把析构函数写成 protected 且非 virtual，让误用变成编译错误。",
      },
      {
        type: "code",
        title: "虚析构保证派生类资源被释放",
        code: `class Base {
public:
    virtual ~Base() = default;
    virtual void run() = 0;
};

class Derived : public Base {
public:
    ~Derived() override {
        // 释放 Derived 自己持有的资源
    }
    void run() override {}
};

std::unique_ptr<Base> task = std::make_unique<Derived>();
// 离开作用域时先执行 ~Derived，再执行 ~Base`,
      },
      {
        type: "p",
        text: "构造期间，对象的动态类型是「当前正在构造的类」。基类构造函数先把 vptr 指向基类虚表，派生类构造函数体开始前再改成派生类虚表；析构时顺序相反。因此在构造函数或析构函数里调用虚函数，只会派发到当前类，绝不会到更派生的类。若在基类构造期间调用纯虚函数，行为未定义，常见表现是运行时输出 pure virtual function call 并终止。",
      },
      {
        type: "code",
        title: "构造函数里的虚调用不会到达派生类",
        code: `struct Base {
    Base() { init(); }          // 调用的是 Base::init
    virtual void init() { std::cout << "base\\n"; }
    virtual ~Base() = default;
};

struct Derived : Base {
    void init() override { std::cout << "derived\\n"; }
};

int main() {
    Derived d;   // 只输出 base
}`,
      },
      {
        type: "p",
        text: "dynamic_cast 和 typeid 依赖虚表里的 type_info。dynamic_cast 在运行期沿继承图查找，成功时返回调整后的指针，失败时对指针返回 nullptr、对引用抛 std::bad_cast。向下转型、交叉转型都需要它；static_cast 只做编译期偏移计算，不检查真实类型，转错就是未定义行为。RTTI 让这些检查成为可能，代价是每个多态类多一份类型信息，转换本身也有运行期开销。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把能封闭的层次封闭起来",
        text: "接口用抽象基类加虚析构；能标 final 的类尽量标 final，帮助编译器去虚化；不要把虚函数塞进每纳秒都要跑的紧密循环，除非已经测量过去虚化确实发生。构造和析构中不要调用虚函数，也不要把 this 交给别的线程。设计阶段先问：这个层次未来真的需要开放扩展吗？答案是否定时，final 和模板往往比虚函数更合适。",
      },
      {
        type: "p",
        text: "对象切片是另一个常见事故：把派生类对象按值赋给基类对象时，只复制基类子对象，派生类部分被切掉，vptr 也变成基类的。函数参数写成 void f(Shape s) 时，任何派生类实参都会发生切片。正确写法是接收 Shape&、Shape* 或 std::unique_ptr<Shape>。只要看到按值传递多态基类，就应该立刻警觉。",
      },
    ],
    deepDive: [
      { type: "h", text: "删除析构为什么在虚表里占两个槽位" },
      {
        type: "p",
        text: "Itanium ABI 为每个虚析构准备两个入口：complete object destructor 只析构对象本身，deleting destructor 在析构后调用 operator delete。delete p 时编译器调用 deleting destructor，这样即使 p 的静态类型是基类，也能先正确调用派生类析构，再用最派生对象的地址释放内存。手写等价代码时，先显式调用派生析构再 operator delete，很容易漏掉虚基类或大小细节，所以不要自己模拟这套机制。",
      },
      {
        type: "code",
        title: "两个入口的分工",
        code: `struct Base {
    virtual ~Base() = default;
};

struct Derived : Base {
    ~Derived() override = default;
};

Base* p = new Derived;
delete p;
// 1. 通过 vptr 找到 Derived 的 deleting destructor
// 2. 调用 ~Derived，再调用 ~Base
// 3. 用最派生对象的地址执行 operator delete`,
      },
    ],
    exercise: {
      title: "多态图形与析构顺序",
      brief:
        "实现抽象基类 Shape 与圆、矩形、三角形三个派生类。程序按命令创建图形，通过基类指针计算面积与描述，用限定名调用展示静态绑定，最后按逆序观察虚析构的执行。",
      requirements: [
        "第一行是整数 n（1 ≤ n ≤ 100），随后 n 条命令",
        "circle NAME R、rect NAME W H、triangle NAME BASE HEIGHT 创建图形，输出 kind NAME area=面积 desc=派生类描述",
        "base NAME 通过限定名调用 Shape::describe()，输出 base NAME desc=shape NAME；该调用不得派发到派生类",
        "面积与总面积使用定点格式保留两位小数；所有命令结束后输出 total area=总面积",
        "程序退出时按创建逆序析构：先输出 ~circle NAME 等派生类析构，再输出 ~shape NAME；名字唯一，base 只引用已存在的图形",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

class Shape {
public:
    explicit Shape(std::string name) : name_(std::move(name)) {}
    virtual ~Shape() { /* 补全：输出基类析构标记 */ }

    virtual double area() const = 0;
    virtual std::string describe() const { return "shape " + name_; }

    const std::string& name() const { return name_; }

protected:
    std::string name_;
};

class Circle : public Shape {
public:
    Circle(std::string name, double radius)
        : Shape(std::move(name)), radius_(radius) {}

    // 补全：析构、area 与 describe
private:
    double radius_;
};

// 补全：Rect 与 Triangle

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::unique_ptr<Shape>> shapes;
    // 补全：设置两位小数，解析 circle / rect / triangle / base
    // 补全：输出每个图形的面积与描述，最后输出总面积
    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace {
constexpr double kPi = 3.14159265358979323846;
}

class Shape {
public:
    explicit Shape(std::string name) : name_(std::move(name)) {}
    virtual ~Shape() { std::cout << "~shape " << name_ << '\\n'; }

    virtual double area() const = 0;
    virtual std::string describe() const { return "shape " + name_; }

    const std::string& name() const { return name_; }

protected:
    std::string name_;
};

class Circle final : public Shape {
public:
    Circle(std::string name, double radius)
        : Shape(std::move(name)), radius_(radius) {}

    ~Circle() override { std::cout << "~circle " << name_ << '\\n'; }

    double area() const override { return kPi * radius_ * radius_; }
    std::string describe() const override { return "circle " + name_; }

private:
    double radius_;
};

class Rect : public Shape {
public:
    Rect(std::string name, double width, double height)
        : Shape(std::move(name)), width_(width), height_(height) {}

    ~Rect() override { std::cout << "~rect " << name_ << '\\n'; }

    double area() const override { return width_ * height_; }
    std::string describe() const override { return "rect " + name_; }

private:
    double width_;
    double height_;
};

class Triangle : public Shape {
public:
    Triangle(std::string name, double base, double height)
        : Shape(std::move(name)), base_(base), height_(height) {}

    ~Triangle() override { std::cout << "~triangle " << name_ << '\\n'; }

    double area() const override { return 0.5 * base_ * height_; }
    std::string describe() const override { return "triangle " + name_; }

private:
    double base_;
    double height_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::unique_ptr<Shape>> shapes;
    std::cout << std::fixed << std::setprecision(2);

    for (int i = 0; i < n; ++i) {
        std::string kind;
        std::cin >> kind;

        if (kind == "base") {
            std::string name;
            std::cin >> name;
            const Shape* found = nullptr;
            for (const auto& shape : shapes) {
                if (shape->name() == name) {
                    found = shape.get();
                    break;
                }
            }
            if (found != nullptr) {
                std::cout << "base " << name << " desc="
                          << found->Shape::describe() << '\\n';
            }
            continue;
        }

        std::string name;
        std::cin >> name;
        if (kind == "circle") {
            double radius = 0.0;
            std::cin >> radius;
            shapes.push_back(std::make_unique<Circle>(name, radius));
        } else if (kind == "rect") {
            double width = 0.0;
            double height = 0.0;
            std::cin >> width >> height;
            shapes.push_back(std::make_unique<Rect>(name, width, height));
        } else {
            double base = 0.0;
            double height = 0.0;
            std::cin >> base >> height;
            shapes.push_back(std::make_unique<Triangle>(name, base, height));
        }

        const Shape& shape = *shapes.back();
        std::cout << kind << ' ' << name << " area=" << shape.area()
                  << " desc=" << shape.describe() << '\\n';
    }

    double total = 0.0;
    for (const auto& shape : shapes) {
        total += shape->area();
    }
    std::cout << "total area=" << total << '\\n';
    return 0;
}`,
      hint: "基类析构写虚函数并在函数体里输出 ~shape；每个派生类析构输出自己的标记，这样能直接观察到先派生后基类。base 命令必须写成 found->Shape::describe()，限定名调用在编译期绑定，不会查虚表。总面积用基类指针再调一次 area()，正是虚派发。",
      success: "你看到了动态派发、限定名静态绑定与虚析构顺序在同一份输出里各自的样子。接下来把继承图从一条链扩成多张网：一个对象可以有多个基类子对象，指针也会随之调整。",
      tests: [
        {
          name: "基础：圆与矩形",
          stdin: "3\ncircle c1 2.0\nrect r1 3.0 4.0\nbase c1\n",
          expected:
            "circle c1 area=12.57 desc=circle c1\nrect r1 area=12.00 desc=rect r1\nbase c1 desc=shape c1\ntotal area=24.57\n~rect r1\n~shape r1\n~circle c1\n~shape c1\n",
        },
        {
          name: "基础：三角形与限定名调用",
          stdin: "2\ntriangle t1 4 5\nrect r0 1.5 2\n",
          expected:
            "triangle t1 area=10.00 desc=triangle t1\nrect r0 area=3.00 desc=rect r0\ntotal area=13.00\n~rect r0\n~shape r0\n~triangle t1\n~shape t1\n",
        },
        {
          name: "圆的面积与两位小数",
          stdin: "3\ncircle c 1\ncircle d 2\ncircle e 3\n",
          expected:
            "circle c area=3.14 desc=circle c\ncircle d area=12.57 desc=circle d\ncircle e area=28.27 desc=circle e\ntotal area=43.98\n~circle e\n~shape e\n~circle d\n~shape d\n~circle c\n~shape c\n",
        },
        {
          name: "综合：混合图形、限定调用与总面积",
          stdin:
            "5\nrect r1 2 3\ncircle c1 1\nbase r1\ntriangle t1 6 2.5\nbase t1\n",
          expected:
            "rect r1 area=6.00 desc=rect r1\ncircle c1 area=3.14 desc=circle c1\nbase r1 desc=shape r1\ntriangle t1 area=7.50 desc=triangle t1\nbase t1 desc=shape t1\ntotal area=16.64\n~triangle t1\n~shape t1\n~circle c1\n~shape c1\n~rect r1\n~shape r1\n",
        },
        {
          name: "综合：小数值与析构逆序",
          stdin:
            "4\ntriangle t1 0.4 0.5\ncircle c1 0.5\ntriangle t2 3 3\ncircle c2 10\n",
          expected:
            "triangle t1 area=0.10 desc=triangle t1\ncircle c1 area=0.79 desc=circle c1\ntriangle t2 area=4.50 desc=triangle t2\ncircle c2 area=314.16 desc=circle c2\ntotal area=319.54\n~circle c2\n~shape c2\n~triangle t2\n~shape t2\n~circle c1\n~shape c1\n~triangle t1\n~shape t1\n",
        },
      ],
    },
    quiz: [
      {
        q: "基类没有虚析构函数，执行 delete base_ptr;（base_ptr 实际指向派生类对象）会发生什么？",
        options: [
          "只调用基类析构，派生类部分泄漏",
          "行为未定义，可能只调用基类析构，也可能用错误的大小释放内存",
          "编译错误，delete 要求虚析构",
          "自动调用派生类析构，C++ 会补齐",
        ],
        answer: 1,
        explanation:
          "标准明确规定这是未定义行为。常见实现只调用基类析构，派生类资源泄漏；如果派生类布局不同，operator delete 还可能拿到错误的地址或大小。只要类会被多态删除，析构就必须 virtual。",
      },
      {
        q: "在基类构造函数中调用一个虚函数，最终执行的是哪个版本？",
        options: [
          "派生类覆盖后的版本",
          "当前正在构造的基类版本",
          "编译错误，构造函数中不能调用虚函数",
          "抛出 std::bad_cast",
        ],
        answer: 1,
        explanation:
          "构造基类子对象时 vptr 还指向基类的虚表，派生类部分尚未构造，因此只可能派发到当前类。若调用的是纯虚函数，行为未定义，常见表现是运行时终止。",
      },
    ],
    interview: [
      {
        q: "一次虚函数调用在机器层面发生了什么？它为什么可能比普通调用慢很多？",
        a: "对象头部存有 vptr，调用时先加载 vptr，再按固定槽位取出函数地址，最后以对象地址作为第一个参数间接调用。相比直接调用，它多了一次内存加载和一次间接跳转，更关键的是编译器无法内联、无法做跨调用优化，间接跳转还可能让分支预测失败。实测中一次虚调用通常是几个周期，但在热循环或缓存不友好时，vptr 所在的缓存行和表项的加载会成为主要成本。final、LTO 和已知具体类型时，编译器可以去虚化。",
      },
      {
        q: "为什么多态基类的析构函数必须是 virtual？什么情况下可以不是？",
        a: "当派生类对象通过基类指针 delete 时，如果析构不是 virtual，标准规定行为未定义：通常只调用基类析构，派生类成员不释放，释放内存时还可能使用错误的地址或大小。只要类型打算被多态使用并可能通过基类指针删除，析构就必须 virtual。若设计上禁止通过基类指针删除，可以把基类析构写成 protected 且非 virtual，这样误用会在编译期被拒绝，同时避免给每个对象增加虚表开销。",
      },
    ],
  },
  {
    id: "multiple-inheritance",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M09 / 多重继承",
    title: "多重继承、指针调整与虚继承",
    subtitle: "一个对象可以有多个基类子对象，每个子对象的地址都可能不同。",
    difficulty: 4,
    minutes: 35,
    tags: ["多重继承", "虚继承", "指针调整", "dynamic_cast", "接口"],
    objectives: [
      "解释多重继承下不同基类指针指向同一对象的不同子对象，以及转换时的地址调整",
      "用虚继承消除菱形继承中的重复基类子对象，并说明其构造与访问代价",
      "用 dynamic_cast 做跨基类转换与对象身份判定，区分它与 static_cast 的边界",
    ],
    concepts: [
      {
        type: "p",
        text: "多重继承让一个类同时拥有多个基类子对象。对象里通常按基类声明顺序依次排布，每个子对象有自己的成员，多态基类还各自带一个 vptr。派生类指针转换成某个基类指针时，编译器加上该子对象的偏移；转换回来时再减掉。这个偏移在编译期已知，所以普通转换没有运行期开销，但也意味着转换结果不能靠 reinterpret_cast 去猜。",
      },
      {
        type: "code",
        title: "一个实现基类加多个无数据接口",
        code: `class Device {
public:
    explicit Device(std::string name) : name_(std::move(name)) {}
    virtual ~Device() = default;
    virtual const char* kind() const = 0;
private:
    std::string name_;
};

class IPower {
public:
    virtual ~IPower() = default;
    virtual int power_mw() const = 0;
};

class IChannel {
public:
    virtual ~IChannel() = default;
    virtual int channels() const = 0;
};

class Sensor : public Device, public IPower, public IChannel {
public:
    Sensor(std::string name, int power, int channels)
        : Device(std::move(name)), power_(power), channels_(channels) {}

    const char* kind() const override { return "sensor"; }
    int power_mw() const override { return power_; }
    int channels() const override { return channels_; }

private:
    int power_;
    int channels_;
};`,
      },
      {
        type: "p",
        text: "所有基类指针都指向同一个完整对象，但数值地址可能不同。把某个基类指针转成 void* 再转成另一个基类指针是错的：void* 丢掉了偏移信息，reinterpret_cast 不会帮你调整。正确做法是用 static_cast 沿继承关系转换（前提是类型确实正确），或者用 dynamic_cast 在运行期检查。判断两个基类指针是否指向同一对象，dynamic_cast<void*> 给出最派生对象的地址，这是标准保证的手段。",
      },
      {
        type: "code",
        title: "基类指针的数值可能不同",
        code: `struct A { int a = 1; };
struct B { int b = 2; };
struct C : A, B { int c = 3; };

C obj;
A* pa = &obj;
B* pb = &obj;
// pa 与 pb 的数值通常不同，但都指向 obj 的某个子对象
C* back = static_cast<C*>(pb);   // 正确：减掉 B 子对象的偏移
// void* raw = pb; C* bad = static_cast<C*>(raw);  // 错误：丢失了偏移`,
      },
      {
        type: "p",
        text: "如果两个基类有同名成员，派生类里直接写 d.value 会产生歧义，编译器不会替你选一个。解决办法是写限定名 d.A::value、d.B::value，或者在派生类里用 using A::value; 把其中一个引入当前作用域。注意 using 只解决名字查找，不会合并两个子对象；两个 value 依然独立存在，修改一个不会影响另一个。",
      },
      {
        type: "code",
        title: "用 using 声明消解名字歧义",
        code: `struct A { int value = 1; };
struct B { int value = 2; };
struct C : A, B {
    using A::value;      // 让 c.value 明确指向 A::value
};

C c;
std::cout << c.value << '\\n';      // 1
std::cout << c.B::value << '\\n';   // 2`,
      },
      {
        type: "p",
        text: "菱形继承是多重继承最典型的陷阱：Left 和 Right 都继承 Base，Both 同时继承 Left 和 Right，于是 Both 里有两份 Base 子对象。访问 both.id 有歧义，修改其中一个也不会影响另一个。多数情况下这并不是想要的结果：共享的状态被复制了两份，对象变大，语义也变得难以解释。更隐蔽的问题是，把 Both* 转成 Left* 和 Right* 后分别调用继承来的 Base 方法，两份状态会各自演化。",
      },
      {
        type: "code",
        title: "菱形继承产生两份 Base",
        code: `struct Base { int id = 0; };
struct Left : Base {};
struct Right : Base {};
struct Both : Left, Right {};

Both both;
both.Left::id = 1;
both.Right::id = 2;   // 两份独立的 id

// both.id = 3;        // 错误：有歧义`,
      },
      {
        type: "p",
        text: "虚继承让最派生类只保留一份虚基类子对象，Left 与 Right 通过虚基类指针间接访问它。代价是布局更复杂：对象里通常多出虚基类偏移信息，访问虚基类成员需要多一次间接寻址，构造顺序也变了——虚基类由最派生类负责初始化，中间类的初始化列表会被忽略。虚继承适合「接口 + 共享基类状态」的少数场景，不应作为默认设计。",
      },
      {
        type: "code",
        title: "虚继承只保留一份共享基类",
        code: `struct Base {
    explicit Base(int value) : id(value) {}
    int id;
};

struct Left : virtual Base { Left() : Base(1) {} };
struct Right : virtual Base { Right() : Base(2) {} };
struct Both : Left, Right {
    Both() : Base(3) {}   // 真正初始化虚基类的是最派生类
};

Both both;
std::cout << both.id << '\\n';   // 3`,
      },
      {
        type: "table",
        headers: ["场景", "普通继承", "虚继承"],
        rows: [
          ["Base 子对象数量", "每条继承路径一份", "整个对象共享一份"],
          ["both.id", "有歧义，必须限定", "唯一，可直接访问"],
          ["访问成本", "直接偏移", "通常多一次间接寻址"],
          ["构造责任", "直接基类各自初始化", "最派生类初始化虚基类"],
          ["典型用途", "表达 is-a", "接口菱形或共享基类状态"],
        ],
      },
      {
        type: "p",
        text: "dynamic_cast 能做向下转型、交叉转型和侧向转型：从 IPower* 转到 IChannel* 时，它会在运行期查继承图，找到同一完整对象里的另一个子对象并调整地址。要求源类型是多态类型，也就是至少有一个虚函数；失败时指针得到 nullptr，引用抛 std::bad_cast。dynamic_cast<void*> 返回最派生对象的地址，是判断两个基类指针是否指向同一对象的标准手段。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "static_cast 向下转型不做检查",
        text: "把基类指针 static_cast 成错误的派生类型再使用，是未定义行为；reinterpret_cast 更危险，它在多重继承下不会调整偏移，得到的是一个指向错误子对象的指针。只有在你百分之百确定动态类型时，才用 static_cast；否则用 dynamic_cast 并检查结果。对引用做 dynamic_cast 失败会抛异常，捕获成本更高，能用指针就用指针。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "多重继承留给接口，状态留给组合",
        text: "多重继承最适合「一个实现基类 + 若干无数据接口」。接口只含纯虚函数和虚析构，不携带状态，就不会有菱形和歧义；实现复用优先用组合。若确实需要共享状态，先问清楚是否真的需要虚继承，多数情况下把共享部分抽成成员对象更简单，也更容易测试。接口基类没有数据成员时，布局仍然要为 vptr 留出空间，但不会引入状态歧义；真正空的标记基类才可能享受空基类优化。",
      },
    ],
    deepDive: [
      { type: "h", text: "虚继承的构造顺序" },
      {
        type: "p",
        text: "虚基类在普通直接基类之前构造，且由最派生类负责；析构顺序相反。Left 和 Right 的初始化列表中写 Base(1)、Base(2) 在构造 Both 时会被忽略，只有 Both 的 Base(3) 生效。如果 Both 没有显式初始化虚基类，而 Base 又没有默认构造函数，编译会失败。这个规则保证了共享的 Base 子对象只被构造一次，也解释了为什么虚继承的构造函数必须知道整条继承链。",
      },
      {
        type: "code",
        title: "只有最派生类的虚基类初始化生效",
        code: `struct Base {
    explicit Base(int value) : id(value) {
        std::cout << "Base " << value << '\\n';
    }
    int id;
};

struct Left : virtual Base { Left() : Base(1) {} };
struct Right : virtual Base { Right() : Base(2) {} };
struct Both : Left, Right { Both() : Base(3) {} };

int main() {
    Both both;   // 只输出 Base 3
    std::cout << both.id << '\\n';
}`,
      },
    ],
    exercise: {
      title: "多接口设备台账",
      brief:
        "用 Device 基类加 IPower、IChannel、ITemperature 三个接口构造传感器、摄像头与温控器，通过 dynamic_cast 做跨基类查询，汇总功耗与能力，并用 dynamic_cast<void*> 验证对象身份。",
      requirements: [
        "第一行是整数 n（1 ≤ n ≤ 100），随后 n 条命令",
        "sensor NAME P C T、camera NAME P C、thermostat NAME P T 分别创建三种设备，功耗、通道数、温度为整数",
        "按创建顺序输出每个设备：kind NAME power=P，若实现 IChannel 追加 channels=C，若实现 ITemperature 追加 temp=T",
        "最后输出 total_power=总功耗 channel_devices=带通道设备数 temp_devices=带温度设备数",
        "用 dynamic_cast<void*> 比较 Device* 与 IPower* 的最派生地址，全部一致输出 identity=ok，否则输出 identity=broken",
      ],
      starter: `#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

class Device {
public:
    explicit Device(std::string name) : name_(std::move(name)) {}
    virtual ~Device() = default;

    const std::string& name() const { return name_; }
    virtual const char* kind() const = 0;

private:
    std::string name_;
};

class IPower {
public:
    virtual ~IPower() = default;
    virtual int power_mw() const = 0;
};

class IChannel {
public:
    virtual ~IChannel() = default;
    virtual int channels() const = 0;
};

class ITemperature {
public:
    virtual ~ITemperature() = default;
    virtual int celsius() const = 0;
};

// 补全：Sensor、Camera、Thermostat 三个具体设备

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::unique_ptr<Device>> devices;
    // 补全：解析命令并创建设备
    // 补全：跨基类查询、聚合与身份校验
    return 0;
}`,
      solution: `#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

class Device {
public:
    explicit Device(std::string name) : name_(std::move(name)) {}
    virtual ~Device() = default;

    const std::string& name() const { return name_; }
    virtual const char* kind() const = 0;

private:
    std::string name_;
};

class IPower {
public:
    virtual ~IPower() = default;
    virtual int power_mw() const = 0;
};

class IChannel {
public:
    virtual ~IChannel() = default;
    virtual int channels() const = 0;
};

class ITemperature {
public:
    virtual ~ITemperature() = default;
    virtual int celsius() const = 0;
};

class Sensor : public Device, public IPower, public IChannel, public ITemperature {
public:
    Sensor(std::string name, int power, int channels, int celsius)
        : Device(std::move(name)), power_(power), channels_(channels), celsius_(celsius) {}

    const char* kind() const override { return "sensor"; }
    int power_mw() const override { return power_; }
    int channels() const override { return channels_; }
    int celsius() const override { return celsius_; }

private:
    int power_;
    int channels_;
    int celsius_;
};

class Camera : public Device, public IPower, public IChannel {
public:
    Camera(std::string name, int power, int channels)
        : Device(std::move(name)), power_(power), channels_(channels) {}

    const char* kind() const override { return "camera"; }
    int power_mw() const override { return power_; }
    int channels() const override { return channels_; }

private:
    int power_;
    int channels_;
};

class Thermostat : public Device, public IPower, public ITemperature {
public:
    Thermostat(std::string name, int power, int celsius)
        : Device(std::move(name)), power_(power), celsius_(celsius) {}

    const char* kind() const override { return "thermostat"; }
    int power_mw() const override { return power_; }
    int celsius() const override { return celsius_; }

private:
    int power_;
    int celsius_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::unique_ptr<Device>> devices;

    for (int i = 0; i < n; ++i) {
        std::string kind;
        std::string name;
        std::cin >> kind >> name;

        if (kind == "sensor") {
            int power = 0;
            int channels = 0;
            int celsius = 0;
            std::cin >> power >> channels >> celsius;
            devices.push_back(std::make_unique<Sensor>(name, power, channels, celsius));
        } else if (kind == "camera") {
            int power = 0;
            int channels = 0;
            std::cin >> power >> channels;
            devices.push_back(std::make_unique<Camera>(name, power, channels));
        } else {
            int power = 0;
            int celsius = 0;
            std::cin >> power >> celsius;
            devices.push_back(std::make_unique<Thermostat>(name, power, celsius));
        }
    }

    long long total_power = 0;
    int channel_devices = 0;
    int temperature_devices = 0;
    bool identity = true;

    for (const auto& device : devices) {
        auto* power = dynamic_cast<IPower*>(device.get());
        total_power += power->power_mw();

        std::cout << device->kind() << ' ' << device->name()
                  << " power=" << power->power_mw();

        if (auto* channels = dynamic_cast<IChannel*>(device.get())) {
            std::cout << " channels=" << channels->channels();
            ++channel_devices;
        }
        if (auto* celsius = dynamic_cast<ITemperature*>(device.get())) {
            std::cout << " temp=" << celsius->celsius();
            ++temperature_devices;
        }
        std::cout << '\\n';

        if (dynamic_cast<void*>(device.get()) != dynamic_cast<void*>(power)) {
            identity = false;
        }
    }

    std::cout << "total_power=" << total_power
              << " channel_devices=" << channel_devices
              << " temp_devices=" << temperature_devices << '\\n';
    std::cout << "identity=" << (identity ? "ok" : "broken") << '\\n';
    return 0;
}`,
      hint: "每个具体设备只覆盖自己实现的接口。主循环里从 Device* 用 dynamic_cast 交叉转型到 IPower*、IChannel*、ITemperature*：转型成功说明该接口存在，同时地址已经被调整到正确的子对象。身份校验比较 dynamic_cast<void*>(device.get()) 与 dynamic_cast<void*>(power)，它们都应指向最派生对象。",
      success: "你让一个对象同时出现在三条接口视角下，并亲手验证了地址调整与最派生身份。记住这条经验：跨基类指针不能靠数值猜，用 dynamic_cast 让类型系统替你确认。",
      tests: [
        {
          name: "基础：单个传感器",
          stdin: "1\nsensor s1 120 4 25\n",
          expected:
            "sensor s1 power=120 channels=4 temp=25\ntotal_power=120 channel_devices=1 temp_devices=1\nidentity=ok\n",
        },
        {
          name: "基础：摄像头与温控器",
          stdin: "2\ncamera c1 80 2\nthermostat t1 45 -5\n",
          expected:
            "camera c1 power=80 channels=2\nthermostat t1 power=45 temp=-5\ntotal_power=125 channel_devices=1 temp_devices=1\nidentity=ok\n",
        },
        {
          name: "三种设备各自的能力",
          stdin:
            "3\nsensor s1 10 1 20\ncamera c1 20 2\nthermostat t1 30 -10\n",
          expected:
            "sensor s1 power=10 channels=1 temp=20\ncamera c1 power=20 channels=2\nthermostat t1 power=30 temp=-10\ntotal_power=60 channel_devices=2 temp_devices=2\nidentity=ok\n",
        },
        {
          name: "综合：多设备聚合与跨基类转换",
          stdin:
            "5\nsensor s1 120 4 25\ncamera c1 80 2\nthermostat t1 45 -5\nsensor s2 60 8 30\ncamera c2 15 1\n",
          expected:
            "sensor s1 power=120 channels=4 temp=25\ncamera c1 power=80 channels=2\nthermostat t1 power=45 temp=-5\nsensor s2 power=60 channels=8 temp=30\ncamera c2 power=15 channels=1\ntotal_power=320 channel_devices=4 temp_devices=3\nidentity=ok\n",
        },
        {
          name: "综合：只有温度的设备",
          stdin: "1\nthermostat t9 7 -40\n",
          expected:
            "thermostat t9 power=7 temp=-40\ntotal_power=7 channel_devices=0 temp_devices=1\nidentity=ok\n",
        },
      ],
    },
    quiz: [
      {
        q: "Left 与 Right 都普通继承 Base，Both 同时继承 Left 和 Right。执行 both.id 会怎样？",
        options: [
          "访问 Left::id",
          "访问 Right::id",
          "编译错误，因为有两份 Base 子对象，名字有歧义",
          "运行时随机选择一份",
        ],
        answer: 2,
        explanation:
          "普通继承下 Both 里有两份 Base 子对象，id 在两条路径上都可见，直接访问产生歧义。必须写成 both.Left::id 或 both.Right::id；若希望只有一份 Base，应改用虚继承。",
      },
      {
        q: "dynamic_cast<void*>(base_ptr) 返回的是什么？",
        options: [
          "base_ptr 指向的基类子对象地址",
          "最派生对象的地址",
          "总是 nullptr",
          "编译错误，void* 不能作为 dynamic_cast 的目标",
        ],
        answer: 1,
        explanation:
          "dynamic_cast<void*> 会沿继承图找到完整对象并返回最派生对象的地址，因此可以比较两个不同基类指针是否指向同一对象。要求源类型是多态类型。",
      },
    ],
    interview: [
      {
        q: "多重继承下，派生类指针转换成基类指针时发生了什么？为什么不能 reinterpret_cast？",
        a: "编译器按基类子对象在完整对象中的偏移调整地址，转换结果指向该子对象的起始位置；多个基类的偏移可能不同，所以不同基类指针的数值通常不相等。reinterpret_cast 只重新解释地址，不做任何偏移调整，得到的指针可能指向错误位置，解引用就是未定义行为。正确做法是使用隐式转换或 static_cast（类型确定时），需要运行期检查时用 dynamic_cast；如果只关心完整对象身份，用 dynamic_cast<void*>。",
      },
      {
        q: "什么时候应该用多重继承？虚继承的代价是什么？",
        a: "多重继承最适合组合多个无数据接口：一个实现基类负责状态，若干纯虚接口表达能力，接口带虚析构、不带成员，因此不会产生菱形和状态歧义，还能享受空基类优化。虚继承用于真的需要共享同一份基类状态且继承图成菱形时，它保证只保留一份虚基类子对象，但代价是布局更复杂、访问虚基类成员多一次间接寻址、构造函数必须由最派生类初始化虚基类，而且对象里可能多出偏移信息。多数场景应优先用组合替代虚继承。",
      },
    ],
  },
];
