// Native Lab · 现代 C++ 扩建 A 卷
// 对象模型（构造、拷贝控制、虚派发、const 与 friend）与资源管理（独占、共享、弱引用）两组共六节。
// 每节课包含可编译的 C++20 练习、深挖追问与两道自测，可直接接入 modern 轨道的模块顺序。

export const MODERN_PLUS_A_LESSONS = [
  {
    id: "constructors",
    trackId: "modern",
    module: "对象模型",
    title: "构造函数与初始化次序",
    subtitle: "对象的第一个状态由初始化列表决定，而不是由函数体里的赋值决定。",
    difficulty: 2,
    minutes: 35,
    tags: ["构造", "初始化列表", "explicit", "委托构造", "成员顺序"],
    objectives: [
      "区分初始化列表与函数体赋值的语义差异",
      "解释成员按声明顺序初始化带来的陷阱",
      "用 explicit 阻止单参构造函数的隐式转换",
      "用委托构造把默认值与校验收敛到唯一入口",
    ],
    concepts: [
      {
        type: "p",
        text: "构造函数不是「给成员赋初值」的语法糖，而是对象生命的起点：它把一块原始内存变成一个满足类不变量的对象。初始化列表在函数体执行之前完成成员的构造，函数体里的赋值则是先默认构造、再覆盖。对 const 成员、引用成员和没有默认构造函数的类类型成员，只有初始化列表能完成初始化，函数体里再赋值根本无法通过编译。写构造函数时先问一句：进入函数体之前，这个成员是否已经拥有有效值？",
      },
      {
        type: "code",
        title: "初始化列表与成员声明顺序",
        code: `class Connection {
public:
    Connection(std::string host, int port)
        : host_(std::move(host)), port_(port), timeout_ms_(port * 2) {}

private:
    std::string host_;
    int port_;
    int timeout_ms_;
};`,
      },
      {
        type: "p",
        text: "成员的真实初始化顺序只由声明顺序决定，与初始化列表的书写顺序无关。上面这个类先构造 host_，再构造 port_，最后构造 timeout_ms_，所以 timeout_ms_(port_ * 2) 是安全的。如果把 port_ 声明在 timeout_ms_ 之后，初始化列表写得再漂亮，读到的也是尚未初始化的 port_。开启 -Wreorder 能把这类问题变成编译期警告，但更可靠的习惯是让初始化列表与声明顺序保持一致，",
      },
      {
        type: "h",
        text: "explicit、委托与默认成员初始化",
      },
      {
        type: "p",
        text: "单参构造函数默认允许隐式转换，于是 open(Connection c) 可以被 open(\"host\") 这样的调用命中，字符串悄悄变成了连接对象。给单参构造函数加上 explicit，等于要求调用方把意图写出来。C++11 起还可以用委托构造把公共校验收敛到一个主构造函数：默认构造委托给带参版本，带参版本再委托给全参版本，不变量只在一个地方检查。默认成员初始化器则给出大多数情况下合理的初值。",
      },
      {
        type: "code",
        title: "委托构造让校验只有一份",
        code: `class RetryPolicy {
public:
    RetryPolicy() : RetryPolicy(3, 500) {}
    explicit RetryPolicy(int retries) : RetryPolicy(retries, 500) {}
    RetryPolicy(int retries, int delay_ms)
        : retries_(retries), delay_ms_(delay_ms) {
        if (retries_ < 0 || delay_ms_ <= 0) {
            throw std::invalid_argument("bad policy");
        }
    }

private:
    int retries_ = 0;
    int delay_ms_ = 0;
};`,
      },
      {
        type: "table",
        headers: ["写法", "实际发生的事", "适用场景"],
        rows: [
          ["成员初始化列表", "直接构造成员", "const、引用、无默认构造的成员"],
          ["函数体内赋值", "先默认构造再赋值", "需要复杂计算的少数场合"],
          ["默认成员初始化器", "未在列表出现时生效", "为常见路径提供合理初值"],
          ["= default / = delete", "请求生成或明确禁止", "配合 Rule of Zero 表达意图"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "默认初始化不等于零初始化",
        text: "只有静态存储期的对象才会被零初始化。局部对象的 int 成员在默认初始化后是 indeterminate 值，读了就是未定义行为。给成员写 int count_ = 0; 是最便宜的防御，也能让构造函数不必为每个成员重复赋值。",
      },
    ],
    exercise: {
      title: "构造一个永远合法的区间",
      brief:
        "实现 Range 类：默认构造委托出 [0, 0]，单值构造生成 [v, v]，双值构造在 lo 大于 hi 时抛出 std::invalid_argument。主程序逐个尝试构造并统计结果。",
      requirements: [
        "默认构造必须委托给 Range(0, 0)，不得重复写校验",
        "explicit 单值构造生成只含一个整数的闭区间",
        "双值构造在 lo > hi 时抛出 std::invalid_argument",
        "length 返回闭区间元素个数，shifted 返回平移后的新区间",
        "输出 accepted、rejected、total 与 default_length 四行",
      ],
      starter: `#include <iostream>
#include <stdexcept>

class Range {
public:
    Range() : Range(0, 0) {}
    explicit Range(int value) : Range(value, value) {}
    Range(int lo, int hi) : lo_(lo), hi_(hi) {
        // TODO: 校验 lo <= hi，否则抛出 std::invalid_argument
    }

    int length() const {
        // TODO: 返回闭区间元素个数
        return 0;
    }

    Range shifted(int delta) const {
        // TODO: 返回平移 delta 后的新区间
        return Range(0, 0);
    }

private:
    int lo_;
    int hi_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    int accepted = 0;
    int rejected = 0;
    int total = 0;

    for (int i = 0; i < n; ++i) {
        int lo = 0;
        int hi = 0;
        std::cin >> lo >> hi;
        try {
            const Range range(lo, hi);
            total += range.shifted(1).length();
            ++accepted;
        } catch (const std::invalid_argument&) {
            ++rejected;
        }
    }

    std::cout << "accepted: " << accepted << '\\n';
    std::cout << "rejected: " << rejected << '\\n';
    std::cout << "total: " << total << '\\n';
    std::cout << "default_length: " << Range().length() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <stdexcept>

class Range {
public:
    Range() : Range(0, 0) {}
    explicit Range(int value) : Range(value, value) {}
    Range(int lo, int hi) : lo_(lo), hi_(hi) {
        if (lo_ > hi_) {
            throw std::invalid_argument("lo > hi");
        }
    }

    int length() const { return hi_ - lo_ + 1; }

    Range shifted(int delta) const { return Range(lo_ + delta, hi_ + delta); }

private:
    int lo_;
    int hi_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    int accepted = 0;
    int rejected = 0;
    int total = 0;

    for (int i = 0; i < n; ++i) {
        int lo = 0;
        int hi = 0;
        std::cin >> lo >> hi;
        try {
            const Range range(lo, hi);
            total += range.shifted(1).length();
            ++accepted;
        } catch (const std::invalid_argument&) {
            ++rejected;
        }
    }

    std::cout << "accepted: " << accepted << '\\n';
    std::cout << "rejected: " << rejected << '\\n';
    std::cout << "total: " << total << '\\n';
    std::cout << "default_length: " << Range().length() << '\\n';
    return 0;
}`,
      hint: "先实现双值构造的检查，再让 length 写 hi_ - lo_ + 1。shifted 不要原地修改 this，而是返回一个新的 Range，这样不变量只需要在构造函数里守一次。",
      success: "你把校验放进了唯一的入口，默认构造和单值构造都只是委托。下一节会看到，当对象开始拥有堆资源时，编译器自动生成的拷贝会带来更危险的问题。",
      tests: [
        {
          name: "合法与非法混合",
          stdin: "5\n1 3\n5 2\n0 0\n10 12\n-2 2\n",
          expected: "accepted: 4\nrejected: 1\ntotal: 12\ndefault_length: 1\n",
        },
        {
          name: "单点与逆序",
          stdin: "2\n7 7\n9 4\n",
          expected: "accepted: 1\nrejected: 1\ntotal: 1\ndefault_length: 1\n",
        },
        {
          name: "负数与长区间",
          stdin: "4\n-5 -1\n3 3\n100 200\n2 100\n",
          expected: "accepted: 4\nrejected: 0\ntotal: 206\ndefault_length: 1\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "初始化列表是直接初始化，不是赋值" },
      {
        type: "p",
        text: "在初始化列表里，成员是用圆括号或花括号直接构造的，因此 explicit 构造函数可以正常使用；而拷贝初始化（T x = expr;）不允许 explicit 构造函数参与。这个区别在模板和工厂函数里尤其明显：按值返回一个禁止隐式转换的类型时，必须写成 return T(args); 而不是 return args;。另一条常被忽略的规则是，引用成员和 const 成员一旦绑定就不可重新绑定，编译器因此把含这类成员的类的拷贝赋值定义为删除。",
      },
      {
        type: "code",
        title: "explicit 在拷贝初始化中的边界",
        code: `struct Token {
    explicit Token(int id) : id_(id) {}
    int id_;
};

Token a(7);        // 直接初始化，OK
Token b = 7;       // 错误：explicit 构造函数不参与拷贝初始化
Token c = Token(7); // OK：先用 7 构造临时量，再拷贝初始化`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "让编译器替你检查顺序",
        text: "GCC 与 Clang 的 -Wreorder 会在初始化列表顺序与声明顺序不一致时告警。把告警当成错误（-Werror=reorder）能拦住大部分「看起来先算 A、其实先算 B」的构造函数，比在代码评审里靠肉眼检查可靠得多。",
      },
    ],
    quiz: [
      {
        q: "类的成员初始化顺序由什么决定？",
        options: [
          "初始化列表的书写顺序",
          "成员在类中的声明顺序",
          "构造函数的参数顺序",
          "编译器在每次编译时自由选择",
        ],
        answer: 1,
        explanation:
          "标准规定成员按声明顺序初始化，初始化列表只决定用哪个表达式初始化。书写顺序与声明顺序不一致时，实际顺序仍是声明顺序。",
      },
      {
        q: "给单参构造函数加上 explicit，最直接的效果是什么？",
        options: [
          "禁止该类被拷贝",
          "禁止该构造函数参与隐式转换",
          "让构造函数自动成为 noexcept",
          "允许该构造函数被委托调用",
        ],
        answer: 1,
        explanation:
          "explicit 只影响隐式转换和拷贝初始化，不改变拷贝构造、异常规格，也不影响委托构造的使用。",
      },
    ],
    interview: [
      {
        q: "为什么 const 成员和引用成员必须在初始化列表里初始化？",
        a: "const 成员和引用成员在构造完成后不允许重新绑定，函数体里的赋值在语义上是「修改一个已经绑定的对象」，因此编译器拒绝。初始化列表是在成员构造阶段直接给定初值，这也是唯一合法的时机。含引用成员的类通常因此失去拷贝赋值能力；如果确实需要可赋值的间接引用，应改用指针或 std::reference_wrapper。",
      },
      {
        q: "委托构造和「在函数体里调用另一个构造函数」有什么本质区别？",
        a: "C++ 不允许在函数体里调用另一个构造函数来「重新构造 this」，那样只会得到一个临时对象。委托构造是初始化列表中的特殊语法，它先完整执行目标构造函数，再执行委托者自己的函数体，此时对象已经构造完成。若目标构造函数抛出异常，委托者的函数体和析构函数都不会执行，只有已完成的成员会被逆序析构。",
      },
    ],
  },
  {
    id: "copy-control",
    trackId: "modern",
    module: "对象模型",
    title: "拷贝控制与三法则",
    subtitle: "当对象拥有资源时，默认的逐成员拷贝就是一份危险的浅拷贝。",
    difficulty: 3,
    minutes: 40,
    tags: ["拷贝构造", "拷贝赋值", "三法则", "copy-and-swap", "移动语义"],
    objectives: [
      "说清编译器生成的拷贝操作对指针成员做了什么",
      "用三法则或五法则接管资源的所有权",
      "用 copy-and-swap 同时解决自赋值与异常安全",
      "写出移动后仍然可析构、可赋值的源对象",
    ],
    concepts: [
      {
        type: "p",
        text: "编译器生成的拷贝构造和拷贝赋值是逐成员拷贝：对 int 复制值，对指针复制地址，对类类型调用它自己的拷贝操作。成员是裸指针时，两个对象于是指向同一块堆内存，谁都以为自己拥有它，析构时同一块内存被释放两次。这类错误不会在编译期暴露，往往在程序退出或容器扩容时才以崩溃的形式出现。",
      },
      {
        type: "code",
        title: "只写析构函数留下的坑",
        code: `class Buffer {
public:
    explicit Buffer(int n) : data_(new int[n]), size_(n) {}
    ~Buffer() { delete[] data_; }

private:
    int* data_;
    int size_;
};

// 编译器生成的拷贝构造只复制 data_ 指针：
// 两个 Buffer 指向同一块内存，析构时被 delete[] 两次。`,
      },
      {
        type: "p",
        text: "三法则说：如果需要自定义析构、拷贝构造、拷贝赋值中的任意一个，通常三个都需要重新考虑。C++11 之后扩展为五法则，再加上移动构造与移动赋值。更现代的选择是 Rule of Zero：把资源交给 std::vector、std::string、std::unique_ptr 这类已经正确实现五法则的成员，自己的类一个特殊成员都不写。两种做法没有高下之分，关键是不要停在「只写了一个析构函数」的中间状态。",
      },
      {
        type: "h",
        text: "拷贝赋值的自赋值与异常安全",
      },
      {
        type: "p",
        text: "手写拷贝赋值要同时处理三件事：释放旧资源、复制新资源、应对复制中途抛异常。如果先 delete 旧数据再 new，而 new 抛出 std::bad_alloc，对象就停留在「指针已释放、数据未到位」的破碎状态。如果调用方写出 a = a，先释放再读取源对象就是典型的 use-after-free。copy-and-swap 把这两件事一起解决：先在临时对象上完成可能失败的复制，成功后再用 noexcept 的 swap 无条件接管，旧资源随临时对象析构而释放。",
      },
      {
        type: "code",
        title: "copy-and-swap",
        code: `Buffer& operator=(const Buffer& other) {
    if (this != &other) {
        Buffer copy(other);   // 可能抛异常的工作先做完
        swap(copy);           // 再无条件接管，不涉及分配
    }
    return *this;
}

void swap(Buffer& other) noexcept {
    std::swap(data_, other.data_);
    std::swap(size_, other.size_);
}`,
      },
      {
        type: "table",
        headers: ["你声明了", "拷贝操作", "移动操作", "常见后果"],
        rows: [
          ["什么也没写", "逐成员拷贝", "逐成员移动", "Rule of Zero 的理想状态"],
          ["析构函数", "生成（已弃用）", "不生成", "移动请求退化为拷贝"],
          ["拷贝构造", "用户定义", "不生成", "需要显式补上移动"],
          ["移动构造", "被删除", "用户定义", "类型只能移动，不能拷贝"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "移动操作要标 noexcept",
        text: "vector 扩容时要在强异常安全与性能之间选择：如果元素的移动构造可能抛异常，标准库会退回拷贝。把移动构造与移动赋值标记为 noexcept，才能真正享受到「偷指针」而不是「复制整块数据」的收益。",
      },
    ],
    exercise: {
      title: "实现可复制的堆数组",
      brief:
        "IntArray 用裸指针持有堆数组。补全析构、拷贝构造、拷贝赋值、移动构造与移动赋值，让拷贝彼此独立、移动后源对象为空，并安全地处理自赋值。",
      requirements: [
        "构造函数按 size 分配数组并把元素清零",
        "拷贝构造完成深拷贝，修改副本不得影响原对象",
        "拷贝赋值使用 copy-and-swap，并能处理自赋值",
        "移动构造与移动赋值标记 noexcept，移动后源对象 size 为 0",
        "main 输出 original_sum、copy_sum、self_sum 与 source_size",
      ],
      starter: `#include <iostream>
#include <utility>

class IntArray {
public:
    IntArray() = default;

    explicit IntArray(int size)
        : size_(size), data_(size > 0 ? new int[size] : nullptr) {
        for (int i = 0; i < size_; ++i) data_[i] = 0;
    }

    IntArray(const IntArray& other) : size_(other.size_), data_(nullptr) {
        // TODO: 深拷贝 other 的元素
    }

    IntArray& operator=(const IntArray& other) {
        // TODO: 用 copy-and-swap 实现，并处理自赋值
        return *this;
    }

    IntArray(IntArray&& other) noexcept : size_(0), data_(nullptr) {
        // TODO: 接管 other 的资源，并把 other 置为空
    }

    IntArray& operator=(IntArray&& other) noexcept {
        // TODO: 释放旧资源，接管 other，并处理自赋值
        return *this;
    }

    ~IntArray() {
        // TODO: 释放数组
    }

    void swap(IntArray& other) noexcept {
        std::swap(size_, other.size_);
        std::swap(data_, other.data_);
    }

    void set(int index, int value) {
        if (index >= 0 && index < size_) data_[index] = value;
    }

    int get(int index) const {
        return (index >= 0 && index < size_) ? data_[index] : 0;
    }

    int size() const { return size_; }

    long long sum() const {
        long long total = 0;
        for (int i = 0; i < size_; ++i) total += data_[i];
        return total;
    }

private:
    int size_ = 0;
    int* data_ = nullptr;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    IntArray a(n);
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a.set(i, value);
    }

    IntArray b = a;
    b.set(0, 999);

    IntArray c;
    c = std::move(a);

    IntArray* alias = &b;
    b = *alias;
    alias = &c;
    c = *alias;

    std::cout << "original_sum: " << c.sum() << '\\n';
    std::cout << "copy_sum: " << b.sum() << '\\n';
    std::cout << "self_sum: " << b.sum() << '\\n';
    std::cout << "source_size: " << a.size() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <utility>

class IntArray {
public:
    IntArray() = default;

    explicit IntArray(int size)
        : size_(size), data_(size > 0 ? new int[size] : nullptr) {
        for (int i = 0; i < size_; ++i) data_[i] = 0;
    }

    IntArray(const IntArray& other)
        : size_(other.size_),
          data_(other.size_ > 0 ? new int[other.size_] : nullptr) {
        for (int i = 0; i < size_; ++i) data_[i] = other.data_[i];
    }

    IntArray& operator=(const IntArray& other) {
        if (this != &other) {
            IntArray copy(other);
            swap(copy);
        }
        return *this;
    }

    IntArray(IntArray&& other) noexcept
        : size_(other.size_), data_(other.data_) {
        other.size_ = 0;
        other.data_ = nullptr;
    }

    IntArray& operator=(IntArray&& other) noexcept {
        if (this != &other) {
            delete[] data_;
            size_ = other.size_;
            data_ = other.data_;
            other.size_ = 0;
            other.data_ = nullptr;
        }
        return *this;
    }

    ~IntArray() { delete[] data_; }

    void swap(IntArray& other) noexcept {
        std::swap(size_, other.size_);
        std::swap(data_, other.data_);
    }

    void set(int index, int value) {
        if (index >= 0 && index < size_) data_[index] = value;
    }

    int get(int index) const {
        return (index >= 0 && index < size_) ? data_[index] : 0;
    }

    int size() const { return size_; }

    long long sum() const {
        long long total = 0;
        for (int i = 0; i < size_; ++i) total += data_[i];
        return total;
    }

private:
    int size_ = 0;
    int* data_ = nullptr;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    IntArray a(n);
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a.set(i, value);
    }

    IntArray b = a;
    b.set(0, 999);

    IntArray c;
    c = std::move(a);

    IntArray* alias = &b;
    b = *alias;
    alias = &c;
    c = *alias;

    std::cout << "original_sum: " << c.sum() << '\\n';
    std::cout << "copy_sum: " << b.sum() << '\\n';
    std::cout << "self_sum: " << b.sum() << '\\n';
    std::cout << "source_size: " << a.size() << '\\n';
    return 0;
}`,
      hint: "拷贝构造按 other.size_ 分配并逐个复制；拷贝赋值先用临时对象完成复制再 swap。移动构造直接把指针和长度接过来，然后立刻把源对象置空，保证它析构时不会重复释放。",
      success: "你让一个持有裸指针的类型真正拥有了值语义。实际工程里更推荐把指针换成 unique_ptr 或 vector，让编译器替你生成这五个函数，这就是下一节所有权的起点。",
      tests: [
        {
          name: "三个元素",
          stdin: "3\n1 2 3\n",
          expected:
            "original_sum: 6\ncopy_sum: 1004\nself_sum: 1004\nsource_size: 0\n",
        },
        {
          name: "单个元素",
          stdin: "1\n42\n",
          expected:
            "original_sum: 42\ncopy_sum: 999\nself_sum: 999\nsource_size: 0\n",
        },
        {
          name: "负数与零",
          stdin: "4\n-5 10 0 7\n",
          expected:
            "original_sum: 12\ncopy_sum: 1016\nself_sum: 1016\nsource_size: 0\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "写时复制为什么从标准库退场" },
      {
        type: "p",
        text: "移动之后源对象处于「有效但未指定」的状态。标准只要求它能被安全析构、能重新赋值，并不要求它为空。对 vector 来说移动后通常为空，对 std::string 则可能是空串，也可能保留一块已搬走内容的内存。因此不要把「移动后为空」写进业务逻辑，只应依赖「可以析构、可以重新赋值」这两条保证。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "自赋值不一定长成 a = a",
        text: "通过引用、指针或代理对象间接赋值时，源与目标可能是同一个对象而不自知。copy-and-swap 在临时对象上完成复制，即使不做 this != &other 判断也天然安全；但移动赋值不同，必须先判断自赋值，否则会先 delete 掉自己的资源再把同一指针接回来。",
      },
      {
        type: "code",
        title: "移动赋值的自赋值检查",
        code: `IntArray& operator=(IntArray&& other) noexcept {
    if (this != &other) {      // 移动赋值必须先判断
        delete[] data_;
        data_ = other.data_;
        size_ = other.size_;
        other.data_ = nullptr;
        other.size_ = 0;
    }
    return *this;
}`,
      },
    ],
    quiz: [
      {
        q: "一个类只自定义了析构函数，编译器还会生成移动构造吗？",
        options: [
          "会，逐成员移动",
          "不会，移动请求退化为拷贝",
          "会，但只在 C++20 中生成",
          "会，且自动标记为 noexcept",
        ],
        answer: 1,
        explanation:
          "声明析构函数会抑制移动操作的隐式生成，移动请求于是匹配拷贝构造；若拷贝也被删除，对象将无法移动。这正是五法则要求成对声明的原因。",
      },
      {
        q: "copy-and-swap 相比「先 delete 再 new」的主要优势是什么？",
        options: [
          "运行速度一定更快",
          "同时获得自赋值安全与强异常安全",
          "可以省略析构函数",
          "让拷贝构造变成 noexcept",
        ],
        answer: 1,
        explanation:
          "复制在临时对象上完成，失败时原对象未被修改；成功后用 noexcept 的 swap 接管，旧资源随临时对象析构，因此自赋值也不会读到已释放的内存。",
      },
    ],
    interview: [
      {
        q: "三法则和五法则分别在说什么？现代工程里为什么更推荐 Rule of Zero？",
        a: "三法则指析构、拷贝构造、拷贝赋值三者要么都不写，要么都认真实现，因为它们共同描述资源的生命周期。五法则再加上移动构造与移动赋值，避免「只写了拷贝」导致移动退化为深拷贝。Rule of Zero 则把资源交给标准容器和智能指针，让编译器生成全部特殊成员，代码更短也更难写错。",
      },
      {
        q: "移动构造为什么应当标记 noexcept？什么情况下不能标？",
        a: "vector 扩容需要强异常安全：如果元素移动可能抛异常且中途失败，已搬走的元素无法恢复，容器只能退回拷贝。标记 noexcept 后标准库才敢使用移动。若移动过程确实可能失败（例如需要分配新资源或调用可能抛异常的自定义逻辑），就不应标 noexcept，此时应重新审视设计，把可能失败的部分放到构造之外。",
      },
    ],
  },
  {
    id: "virtual-dispatch",
    trackId: "modern",
    module: "对象模型",
    title: "虚函数派发与多态契约",
    subtitle: "virtual 只是入场券，真正的契约写在覆盖、析构与绑定规则里。",
    difficulty: 3,
    minutes: 40,
    tags: ["virtual", "override", "vtable", "多态", "虚析构"],
    objectives: [
      "描述一次虚函数调用从 vptr 到函数体的完整路径",
      "解释构造与析构期间虚调用为什么不会派发",
      "用 override、final 与虚析构表达正确的多态契约",
      "区分默认参数的静态绑定与函数体的动态绑定",
    ],
    concepts: [
      {
        type: "p",
        text: "虚函数把「调用哪个实现」从编译期推迟到运行期。编译器看到的是基类引用或指针，运行时才知道对象的动态类型；只要函数在基类中声明为 virtual，调用就会走动态派发，派生类用 override 覆盖它。代价是对象里多一个指针、调用多一次间接跳转，并且类型不再是平凡可复制的。",
      },
      {
        type: "code",
        title: "抽象基类定义接口",
        code: `struct Shape {
    virtual ~Shape() = default;
    virtual double area() const = 0;
    virtual const char* name() const = 0;
};

class Circle : public Shape {
public:
    explicit Circle(double r) : radius_(r) {}
    double area() const override {
        return 3.141592653589793 * radius_ * radius_;
    }
    const char* name() const override { return "circle"; }

private:
    double radius_;
};`,
      },
      {
        type: "h",
        text: "vptr 与一次派发的全过程",
      },
      {
        type: "p",
        text: "在 Itanium ABI 下，多态对象的起始位置放着一个 vptr，指向该类的虚函数表；表里依次是 offset-to-top、RTTI 指针和各个虚函数槽。调用 shape->area() 时，编译器生成三步：从对象读出 vptr，按固定偏移取出表项，再间接跳转。派生类覆盖虚函数是替换同一个槽位，而不是新增槽位，因此基类指针不需要知道派生类的布局。热点路径上这些间接跳转可能阻止内联，编译器只有在能证明动态类型时才会去虚化。",
      },
      {
        type: "p",
        text: "构造和析构期间的派发规则经常被误解：构造函数体执行时，对象的动态类型仍是当前正在构造的类，虚函数调用只会命中当前类的版本；析构期间同理。因此在基类构造函数里调用虚函数，永远不会进入派生类的覆盖版本。如果在构造过程中调用纯虚函数，行为是未定义的，常见表现是运行期以 pure virtual method called 终止。",
      },
      {
        type: "table",
        headers: ["调用形式", "绑定时机", "实际结果"],
        rows: [
          ["shape->area()", "运行期", "派生类覆盖版本"],
          ["shape->Shape::area()", "编译期", "显式调用基类版本"],
          ["虚函数的默认参数", "编译期", "基类声明的默认值"],
          ["delete base_ptr", "运行期", "基类析构为 virtual 才完整"],
          ["对 final 类的调用", "可去虚化", "编译器直接生成调用"],
        ],
      },
      {
        type: "p",
        text: "override 让「本想覆盖却写错签名」变成编译错误，final 则阻止进一步覆盖并给编译器去虚化的机会。多态基类的析构函数必须是 virtual：通过基类指针 delete 派生对象时，非虚析构只会执行基类部分，标准上属于未定义行为。反过来说，不打算被继承的类应标 final，不留「可以继承」的暗示。接口设计上，基类只暴露稳定的虚函数，派生类新增的成员不要指望通过基类指针访问。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "默认参数不看动态类型",
        text: "虚函数的函数体是动态派发的，默认参数却在编译期按声明类型绑定。基类声明 area(int scale = 2)，派生类改成 3，通过基类指针调用仍然使用 2。这类不一致极难排查，接口里应避免给虚函数默认参数。",
      },
    ],
    exercise: {
      title: "用多态求值前缀表达式",
      brief:
        "实现 Expr 抽象基类与 Num、Add、Mul 三个子类，递归读取前缀表达式并输出值与深度。每个节点通过虚函数完成计算，容器只持有基类指针。",
      requirements: [
        "Expr 提供虚析构、纯虚 eval 与纯虚 depth",
        "Num 覆盖 eval 返回自身值，depth 返回 1",
        "Add 与 Mul 各持有两个 unique_ptr<Expr>，构造时用 std::move 接管",
        "parse 递归读取前缀记号，数字用 std::stoll 转换",
        "输出 value 与 depth 两行，不输出任何提示语",
      ],
      starter: `#include <iostream>
#include <memory>
#include <string>
#include <utility>

class Expr {
public:
    virtual ~Expr() = default;
    virtual long long eval() const = 0;
    virtual int depth() const = 0;
};

class Num : public Expr {
public:
    explicit Num(long long value) : value_(value) {}

    long long eval() const override {
        // TODO: 返回 value_
        return 0;
    }

    int depth() const override {
        // TODO: 叶子深度为 1
        return 0;
    }

private:
    long long value_;
};

class Add : public Expr {
public:
    Add(std::unique_ptr<Expr> left, std::unique_ptr<Expr> right)
        : left_(std::move(left)), right_(std::move(right)) {}

    long long eval() const override {
        // TODO: 两棵子树之和
        return 0;
    }

    int depth() const override {
        // TODO: 1 加上两棵子树深度的较大者
        return 0;
    }

private:
    std::unique_ptr<Expr> left_;
    std::unique_ptr<Expr> right_;
};

class Mul : public Expr {
public:
    Mul(std::unique_ptr<Expr> left, std::unique_ptr<Expr> right)
        : left_(std::move(left)), right_(std::move(right)) {}

    long long eval() const override {
        // TODO: 两棵子树之积
        return 0;
    }

    int depth() const override {
        // TODO: 1 加上两棵子树深度的较大者
        return 0;
    }

private:
    std::unique_ptr<Expr> left_;
    std::unique_ptr<Expr> right_;
};

std::unique_ptr<Expr> parse() {
    std::string token;
    if (!(std::cin >> token)) return nullptr;
    // TODO: add 与 mul 递归读取两个操作数，其余记号按整数处理
    return nullptr;
}

int main() {
    auto expr = parse();
    if (!expr) return 0;

    std::cout << "value: " << expr->eval() << '\\n';
    std::cout << "depth: " << expr->depth() << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <memory>
#include <string>
#include <utility>

class Expr {
public:
    virtual ~Expr() = default;
    virtual long long eval() const = 0;
    virtual int depth() const = 0;
};

class Num : public Expr {
public:
    explicit Num(long long value) : value_(value) {}

    long long eval() const override { return value_; }
    int depth() const override { return 1; }

private:
    long long value_;
};

class Add : public Expr {
public:
    Add(std::unique_ptr<Expr> left, std::unique_ptr<Expr> right)
        : left_(std::move(left)), right_(std::move(right)) {}

    long long eval() const override { return left_->eval() + right_->eval(); }

    int depth() const override {
        return 1 + std::max(left_->depth(), right_->depth());
    }

private:
    std::unique_ptr<Expr> left_;
    std::unique_ptr<Expr> right_;
};

class Mul : public Expr {
public:
    Mul(std::unique_ptr<Expr> left, std::unique_ptr<Expr> right)
        : left_(std::move(left)), right_(std::move(right)) {}

    long long eval() const override { return left_->eval() * right_->eval(); }

    int depth() const override {
        return 1 + std::max(left_->depth(), right_->depth());
    }

private:
    std::unique_ptr<Expr> left_;
    std::unique_ptr<Expr> right_;
};

std::unique_ptr<Expr> parse() {
    std::string token;
    if (!(std::cin >> token)) return nullptr;

    if (token == "add" || token == "mul") {
        auto left = parse();
        auto right = parse();
        if (!left || !right) return nullptr;
        if (token == "add") {
            return std::make_unique<Add>(std::move(left), std::move(right));
        }
        return std::make_unique<Mul>(std::move(left), std::move(right));
    }

    return std::make_unique<Num>(std::stoll(token));
}

int main() {
    auto expr = parse();
    if (!expr) return 0;

    std::cout << "value: " << expr->eval() << '\\n';
    std::cout << "depth: " << expr->depth() << '\\n';
    return 0;
}`,
      hint: "parse 每读到一个记号就决定节点类型：add 与 mul 先递归读左右子树，再把 unique_ptr 移进新节点；其余记号直接构造 Num。depth 在叶子上返回 1，内部节点返回 1 加两棵子树深度的较大值。",
      success: "你没有写任何类型判断的 if 链，求值与深度都通过同一组虚函数完成。这就是开放扩展的代价与收益：新增一种节点只需实现两个覆盖。",
      tests: [
        {
          name: "单层加法",
          stdin: "add 1 2\n",
          expected: "value: 3\ndepth: 2\n",
        },
        {
          name: "乘法嵌套加法",
          stdin: "mul add 2 3 4\n",
          expected: "value: 20\ndepth: 3\n",
        },
        {
          name: "两棵子树深度不同",
          stdin: "add mul 2 3 mul add 1 1 5\n",
          expected: "value: 16\ndepth: 4\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "纯虚函数也可以有定义" },
      {
        type: "p",
        text: "纯虚函数只要求派生类覆盖，并不禁止提供函数体。派生类可以用 Base::f() 显式调用这份默认实现，接口因此既能强制覆盖，又能复用公共逻辑。纯虚析构函数必须提供定义，因为派生类析构时会隐式调用基类析构；只声明 virtual ~Base() = 0; 而不定义，链接会失败。",
      },
      {
        type: "code",
        title: "纯虚析构必须有函数体",
        code: `struct Interface {
    virtual ~Interface() = 0;   // 仍然是纯虚
    virtual void run() = 0;
};

Interface::~Interface() = default;   // 派生类析构会调用它

struct Impl : Interface {
    void run() override {}
};`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "override 应该写满",
        text: "override 不是装饰：它让签名不匹配、基类函数被删除、const 限定遗漏都变成编译错误。团队里可以把「派生类虚函数必须写 override」写进规范，再用 clang-tidy 的 modernize-use-override 自动补齐。",
      },
    ],
    quiz: [
      {
        q: "在基类构造函数中调用虚函数 describe()，实际执行哪个版本？",
        options: [
          "派生类覆盖的版本",
          "当前正在构造的基类版本",
          "编译错误",
          "运行期按最终动态类型选择",
        ],
        answer: 1,
        explanation:
          "构造期间对象的动态类型是当前正在构造的类，vptr 尚未切换到派生类，因此只会调用基类版本；析构期间同理。",
      },
      {
        q: "通过基类指针调用虚函数，函数体与默认参数分别在哪里绑定？",
        options: [
          "都在运行期",
          "函数体运行期，默认参数编译期",
          "函数体编译期，默认参数运行期",
          "都在编译期",
        ],
        answer: 1,
        explanation:
          "函数体按动态类型派发；默认参数是静态绑定的，取声明类型（基类）中的值。两者混用是常见的隐蔽 bug。",
      },
    ],
    interview: [
      {
        q: "为什么多态基类的析构函数必须是 virtual？",
        a: "通过基类指针 delete 派生类对象时，编译器只知道基类。如果析构函数不是 virtual，只会执行基类析构，派生类持有的资源不会释放；标准上这是未定义行为。声明 virtual 析构后，删除表达式会沿虚表找到最派生类的析构，再逐层向上调用基类析构。只要类可能被多态使用，就应提供虚析构；不打算被继承则标 final。",
      },
      {
        q: "虚函数调用比普通函数慢在哪里？哪些手段能消除这些开销？",
        a: "一次调用需要读 vptr、按偏移取表项、间接跳转，通常多一到两次访存，并且阻止内联；对象本身还多一个 vptr，影响布局与平凡可复制性。final、LTO、PGO 与去虚化能让目标在编译期确定，恢复内联；把封闭类型集合改成 std::variant 也能把间接调用变成可穷举的分支。真正该警惕的往往不是调用指令，而是无法内联带来的优化机会损失。",
      },
    ],
  },
  {
    id: "friend-const",
    trackId: "modern",
    module: "对象模型",
    title: "const 正确性与 hidden friend",
    subtitle: "把「不修改对象」写进类型，把访问权授予一小撮受控的伙伴。",
    difficulty: 2,
    minutes: 35,
    tags: ["const", "mutable", "friend", "缓存", "运算符"],
    objectives: [
      "解释 const 成员函数对 this 与重载决议的影响",
      "用 mutable 实现逻辑常量性并说明它的边界",
      "用 hidden friend 实现对称比较与流输出",
      "识别 const_cast 的合法与非法用法",
    ],
    concepts: [
      {
        type: "p",
        text: "const 成员函数把 this 的类型变成 const T*，向调用方承诺不修改对象的可观察状态。这个承诺是接口的一部分：const 对象只能调用 const 成员函数，const 引用和 const 指针也只能看到这些接口。因此把不修改状态的成员函数漏标 const，会让对象在只读上下文中无法使用。反过来，const 并不等于「一个字节都不写」：mutable 成员被排除在 const 约束之外，缓存、互斥量和统计计数器正需要这种能力。",
      },
      {
        type: "code",
        title: "mutable 缓存让 const 查询变便宜",
        code: `class RunningMean {
public:
    void add(double value) {
        sum_ += value;
        ++count_;
        dirty_ = true;
    }

    double mean() const {
        if (dirty_) {
            cached_ = count_ == 0 ? 0.0 : sum_ / static_cast<double>(count_);
            dirty_ = false;
        }
        return cached_;
    }

private:
    double sum_ = 0.0;
    std::size_t count_ = 0;
    mutable double cached_ = 0.0;
    mutable bool dirty_ = true;
};`,
      },
      {
        type: "h",
        text: "mutable 的合理边界",
      },
      {
        type: "p",
        text: "mutable 只应服务于「逻辑上不改变对象」的实现细节：缓存、惰性求值、调试计数、保护内部状态的互斥量。把业务字段标成 mutable，等于告诉调用方这个函数是 const 却会改变可观察状态，接口承诺就失效了。另一个陷阱是线程安全：const 成员函数里的 mutable 缓存会被多个线程同时读写，必须用原子量或互斥量保护，否则 const 只保证了语法层面的只读。",
      },
      {
        type: "p",
        text: "friend 不是封装的敌人，而是一份写在类定义里的受控白名单。它把访问权授予某个函数或类，范围明确、可审计，比把成员改成 public 精确得多。运算符重载、序列化、测试夹具经常需要它。更现代的做法是 hidden friend：把 friend 函数直接定义在类内部，它只能通过实参依赖查找被找到，不会污染外围命名空间，也不会参与不必要的重载决议。operator== 与 operator<< 用 hidden friend 写，左右操作数还能享受同样的隐式转换。",
      },
      {
        type: "code",
        title: "hidden friend 只能经 ADL 找到",
        code: `class Point {
public:
    Point(int x, int y) : x_(x), y_(y) {}

    friend bool operator==(const Point& a, const Point& b) {
        return a.x_ == b.x_ && a.y_ == b.y_;
    }

    friend std::ostream& operator<<(std::ostream& os, const Point& p) {
        return os << '(' << p.x_ << ", " << p.y_ << ')';
    }

private:
    int x_;
    int y_;
};`,
      },
      {
        type: "table",
        headers: ["写法", "含义", "典型用途"],
        rows: [
          ["const 成员函数", "this 为 const T*", "不修改状态的查询"],
          ["mutable 成员", "const 函数中仍可修改", "缓存、互斥量、计数"],
          ["const 重载", "按对象的 const 性选择", "at、operator[]、begin"],
          ["hidden friend", "仅经 ADL 可见", "对称运算符、流输出"],
          ["friend class", "整个类获得访问权", "测试夹具、序列化器"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "const_cast 只应去掉「本来就不是 const」的 const",
        text: "对一个真正以 const 定义的对象去掉 const 并写入，是未定义行为；const_cast 的合法用途是剥离接口层多余的 const，例如在非 const 成员函数里复用 const 版本的实现。它不能用来修改只读存储区，也不应成为绕过设计的常规手段。",
      },
    ],
    exercise: {
      title: "带缓存的只读统计",
      brief:
        "实现 Stats：add 追加数据，mean 在 const 中惰性计算并缓存，hidden friend 负责相等比较与流输出。主程序连续调用 mean，验证缓存只计算一次。",
      requirements: [
        "add 追加数据并把缓存标记为失效",
        "mean 为 const 成员函数，首次调用计算并递增 recomputes，之后直接返回缓存",
        "hidden friend operator== 逐项比较 values_",
        "hidden friend operator<< 输出 Stats(n=..., mean=...)，mean 保留两位小数",
        "不要修改 main，最终输出 stats、recomputes、equal 三行",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <ostream>
#include <vector>

class Stats {
public:
    void add(int value) {
        // TODO: 追加数据并使缓存失效
    }

    double mean() const {
        // TODO: 首次调用时计算并缓存，之后直接返回
        return 0.0;
    }

    int recomputes() const { return recomputes_; }

    friend bool operator==(const Stats& lhs, const Stats& rhs) {
        // TODO: 比较两个对象的数据
        return false;
    }

    friend std::ostream& operator<<(std::ostream& os, const Stats& stats) {
        // TODO: 输出 Stats(n=..., mean=...)
        return os;
    }

private:
    std::vector<int> values_;
    mutable double cached_mean_ = 0.0;
    mutable bool dirty_ = true;
    mutable int recomputes_ = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    Stats stats;
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        stats.add(value);
    }

    std::cout << stats << '\\n';
    (void)stats.mean();
    std::cout << "recomputes: " << stats.recomputes() << '\\n';

    Stats copy = stats;
    copy.add(100);
    std::cout << "equal: " << (stats == copy ? "true" : "false") << '\\n';
    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <ostream>
#include <vector>

class Stats {
public:
    void add(int value) {
        values_.push_back(value);
        dirty_ = true;
    }

    double mean() const {
        if (dirty_) {
            long long total = 0;
            for (int value : values_) total += value;
            cached_mean_ = values_.empty()
                ? 0.0
                : static_cast<double>(total) / static_cast<double>(values_.size());
            dirty_ = false;
            ++recomputes_;
        }
        return cached_mean_;
    }

    int recomputes() const { return recomputes_; }

    friend bool operator==(const Stats& lhs, const Stats& rhs) {
        return lhs.values_ == rhs.values_;
    }

    friend std::ostream& operator<<(std::ostream& os, const Stats& stats) {
        os << "Stats(n=" << stats.values_.size() << ", mean="
           << std::fixed << std::setprecision(2) << stats.mean() << ')';
        return os;
    }

private:
    std::vector<int> values_;
    mutable double cached_mean_ = 0.0;
    mutable bool dirty_ = true;
    mutable int recomputes_ = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    Stats stats;
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        stats.add(value);
    }

    std::cout << stats << '\\n';
    (void)stats.mean();
    std::cout << "recomputes: " << stats.recomputes() << '\\n';

    Stats copy = stats;
    copy.add(100);
    std::cout << "equal: " << (stats == copy ? "true" : "false") << '\\n';
    return 0;
}`,
      hint: "mean 里先判断 dirty_：只有脏了才遍历 values_ 求和，并让 recomputes_ 加一；add 只负责 push_back 与置脏。operator<< 通过私有 values_.size() 拿元素个数，这正是 friend 的用武之处。",
      success: "你让同一个函数既是 const 又能安全地维护缓存，也让比较与输出只依赖公开行为。const 正确性不是给编译器看的装饰，而是让接口在只读上下文中真正可用的前提。",
      tests: [
        {
          name: "三个元素",
          stdin: "3\n1 2 3\n",
          expected:
            "Stats(n=3, mean=2.00)\nrecomputes: 1\nequal: false\n",
        },
        {
          name: "含负数",
          stdin: "4\n-2 0 2 4\n",
          expected:
            "Stats(n=4, mean=1.00)\nrecomputes: 1\nequal: false\n",
        },
        {
          name: "单个元素",
          stdin: "1\n7\n",
          expected:
            "Stats(n=1, mean=7.00)\nrecomputes: 1\nequal: false\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "逻辑常量性与线程安全" },
      {
        type: "p",
        text: "const 成员函数可以在多线程中被同时调用，这是 C++ 内存模型对 const 的常见假设；如果 const 函数修改 mutable 缓存而没有同步，就已经破坏了这个假设。可以用 mutable std::mutex 保护缓存，也可以把缓存放到对象之外，由调用方决定生命周期。std::shared_ptr 的控制块在多个 const 副本之间共享并原子增减，就是「外部只读、内部可变」的常见例子。",
      },
      {
        type: "p",
        text: "const 成员函数若返回成员的非 const 引用，等于把只读承诺从后门打开。需要同时提供读写与只读访问的容器，标准做法是写 const 与非 const 两个重载，让非 const 版本转调 const 版本，避免两份逻辑漂移。对按值返回的成员则没有这个问题，但要注意返回的是副本。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先写 const，再写非 const",
        text: "设计接口时先问「这个操作会修改可观察状态吗」。答案否，就标 const 并让它通过编译；只有确实需要写入时才提供非 const 版本。比起事后补 const，这种顺序更容易发现设计里多余的修改。",
      },
    ],
    quiz: [
      {
        q: "const 成员函数内部可以修改哪一类数据成员？",
        options: [
          "所有非静态成员",
          "被 mutable 修饰的成员",
          "所有 public 成员",
          "只能修改静态成员",
        ],
        answer: 1,
        explanation:
          "const 成员函数的 this 是 const T*，普通成员不可写；mutable 成员不受这个限制，常用于缓存、互斥量与统计计数。static 成员本来就不属于某个对象。",
      },
      {
        q: "定义在类内部的 hidden friend 函数，通常怎样被调用？",
        options: [
          "通过普通名字查找",
          "只能通过实参依赖查找（ADL）",
          "必须显式写类名限定",
          "只能通过虚函数派发",
        ],
        answer: 1,
        explanation:
          "hidden friend 不注入外围命名空间，普通查找看不到它；但它的参数类型属于该类，ADL 会在关联命名空间中把它找到，因此 std::cout << obj 仍然有效。",
      },
    ],
    interview: [
      {
        q: "const 成员函数能保证线程安全吗？",
        a: "不能。const 只承诺不通过 this 修改普通成员，mutable 成员仍可被修改，多个线程同时调用同一个 const 函数可能竞争同一块缓存。要获得线程安全，需要额外的同步：mutable 互斥量、原子变量，或把可变状态移出对象。把 const 当成「可并发调用」的充分条件是常见误解。",
      },
      {
        q: "friend 与 public getter 相比，什么时候更合适？",
        a: "当访问需求是「一小撮与类紧密协作的函数」而不是「所有调用方」时，friend 更精确：它把权限写在类定义里，范围可审计，也不会把内部表示暴露给所有人。典型场景是对称的 operator==、operator<<、序列化器和测试夹具。若外部需要的是稳定的只读视图，public 的 const 访问器仍然更合适；friend 不应成为偷懒暴露成员的借口。",
      },
    ],
  },
  {
    id: "unique-ptr",
    trackId: "modern",
    module: "资源与泛型",
    title: "unique_ptr 与独占所有权",
    subtitle: "让「谁负责释放」成为类型的一部分，而不是注释里的约定。",
    difficulty: 2,
    minutes: 30,
    tags: ["unique_ptr", "所有权", "移动语义", "工厂函数", "删除器"],
    objectives: [
      "用 unique_ptr 表达独占所有权并解释其零开销",
      "在函数边界区分接管、借用与移交三种语义",
      "为数组和非 new 资源配置正确的删除器",
      "用 unique_ptr 构建可安全析构的多态容器",
    ],
    concepts: [
      {
        type: "p",
        text: "裸指针只表示地址，不表示谁负责释放。unique_ptr 把「独占所有权」写进类型：同一时刻只有一个 unique_ptr 拥有对象，拷贝被删除，移动把指针和删除器一起转交。离开作用域时，unique_ptr 的析构函数自动 delete，异常路径也一样。它不是「更安全的指针」，而是一个值语义的所有权令牌：按值接收表示接管，按引用接收表示借用，返回 unique_ptr 表示移交。",
      },
      {
        type: "code",
        title: "工厂返回所有权",
        code: `struct Session {
    explicit Session(int id) : id(id) {}
    int id;
};

std::unique_ptr<Session> open(int id) {
    return std::make_unique<Session>(id);   // 所有权交给调用方
}

void close(std::unique_ptr<Session> session) {
    // 函数结束时自动释放，无需手写 delete
}`,
      },
      {
        type: "p",
        text: "函数边界是所有权语义最清楚的地方。按值接收 unique_ptr 表示「调用后归我」，调用方必须 std::move；按 const 引用接收表示「借用，不延长生命周期」；返回 unique_ptr 表示「交给你」。不要用裸指针参数配文档约定所有权，编译器无法检查。工厂函数应返回 unique_ptr，而不是让调用方先 new 再包一层，后者在异常路径上容易泄漏。",
      },
      {
        type: "code",
        title: "接管与借用要分开写",
        code: `void take(std::unique_ptr<Session> session);       // 接管
void borrow(const Session& session);              // 借用
void inspect(const std::unique_ptr<Session>& s);  // 借用，不移交

borrow(*ptr);           // 仍然拥有，ptr 保持有效
inspect(ptr);           // 仍然拥有，ptr 保持有效
take(std::move(ptr));   // 调用后 ptr 为空`,
      },
      {
        type: "p",
        text: "unique_ptr 的第二个模板参数是删除器。默认的 std::default_delete 调用 delete，管理数组时要写 unique_ptr<T[]>，不能只写 unique_ptr<T>，否则析构时只 delete 一个元素。自定义删除器可以封装 malloc/free、文件描述符、JNI 局部引用等非 new 资源，而且删除器类型是 unique_ptr 类型的一部分，空删除器通常不增加对象体积。",
      },
      {
        type: "table",
        headers: ["类型", "所有权", "拷贝", "典型场景"],
        rows: [
          ["unique_ptr", "独占", "删除，只能移动", "工厂返回值、多态容器"],
          ["shared_ptr", "共享", "可拷贝，引用计数", "跨模块共享、缓存"],
          ["weak_ptr", "不拥有", "可拷贝，需 lock", "打破循环、观察者"],
          ["T*", "不表达", "可拷贝", "借用参数、底层接口"],
        ],
      },
      {
        type: "p",
        text: "多态容器应当存 unique_ptr<Base>，而不是 Base 或 Base*。存值会发生切片，存裸指针要手工 delete 且异常不安全。unique_ptr<Base> 要求 Base 的析构函数为 virtual，否则 delete 时只执行基类析构。这种容器不能拷贝，因为 unique_ptr 不可拷贝；需要复制时用虚 clone 返回 unique_ptr<Base>，把「复制动态类型」的责任交给派生类。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "unique_ptr 不管理栈对象",
        text: "把栈对象地址交给 unique_ptr 会导致 delete 栈内存，属于未定义行为。unique_ptr 只用于 new 出来的对象或由配对的删除器管理的资源；能用值类型表达所有权时，优先用值类型。",
      },
    ],
    exercise: {
      title: "用独占指针实现资源注册表",
      brief:
        "Registry 用 vector<unique_ptr<Item>> 持有条目。实现 add、release、total 与 size：add 接管所有权，release 把条目移出并返回，找不到时返回空指针。",
      requirements: [
        "Registry 用 vector<unique_ptr<Item>> 独占所有条目",
        "add 按值接收 unique_ptr，并用 std::move 放入容器",
        "release 找到同名条目后转移所有权并 erase，找不到返回 nullptr",
        "total 与 size 必须是 const 成员函数",
        "main 按命令输出 taken、total、size 三类行",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

struct Item {
    Item(std::string name, int value)
        : name(std::move(name)), value(value) {}
    std::string name;
    int value = 0;
};

class Registry {
public:
    void add(std::unique_ptr<Item> item) {
        // TODO: 接管 item
    }

    std::unique_ptr<Item> release(const std::string& name) {
        // TODO: 找到后移出并返回，找不到返回 nullptr
        return nullptr;
    }

    int total() const {
        // TODO: 所有条目 value 之和
        return 0;
    }

    std::size_t size() const {
        // TODO: 当前条目数
        return 0;
    }

private:
    std::vector<std::unique_ptr<Item>> items_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    Registry registry;
    std::vector<std::unique_ptr<Item>> taken;

    for (int i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;
        if (command == "add") {
            std::string name;
            int value = 0;
            std::cin >> name >> value;
            registry.add(std::make_unique<Item>(name, value));
        } else if (command == "take") {
            std::string name;
            std::cin >> name;
            auto item = registry.release(name);
            if (item) {
                std::cout << "taken: " << item->name << '=' << item->value << '\\n';
                taken.push_back(std::move(item));
            } else {
                std::cout << "taken: none\\n";
            }
        } else if (command == "total") {
            std::cout << "total: " << registry.total() << '\\n';
        } else if (command == "size") {
            std::cout << "size: " << registry.size() << '\\n';
        }
    }
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

struct Item {
    Item(std::string name, int value)
        : name(std::move(name)), value(value) {}
    std::string name;
    int value = 0;
};

class Registry {
public:
    void add(std::unique_ptr<Item> item) {
        items_.push_back(std::move(item));
    }

    std::unique_ptr<Item> release(const std::string& name) {
        for (auto it = items_.begin(); it != items_.end(); ++it) {
            if ((*it)->name == name) {
                std::unique_ptr<Item> owned = std::move(*it);
                items_.erase(it);
                return owned;
            }
        }
        return nullptr;
    }

    int total() const {
        int sum = 0;
        for (const auto& item : items_) sum += item->value;
        return sum;
    }

    std::size_t size() const { return items_.size(); }

private:
    std::vector<std::unique_ptr<Item>> items_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    Registry registry;
    std::vector<std::unique_ptr<Item>> taken;

    for (int i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;
        if (command == "add") {
            std::string name;
            int value = 0;
            std::cin >> name >> value;
            registry.add(std::make_unique<Item>(name, value));
        } else if (command == "take") {
            std::string name;
            std::cin >> name;
            auto item = registry.release(name);
            if (item) {
                std::cout << "taken: " << item->name << '=' << item->value << '\\n';
                taken.push_back(std::move(item));
            } else {
                std::cout << "taken: none\\n";
            }
        } else if (command == "total") {
            std::cout << "total: " << registry.total() << '\\n';
        } else if (command == "size") {
            std::cout << "size: " << registry.size() << '\\n';
        }
    }
    return 0;
}`,
      hint: "add 里写 items_.push_back(std::move(item))。release 遍历时用迭代器，找到后先把 *it 移进局部 unique_ptr，再 erase 并返回局部变量；返回 nullptr 表示没有找到。total 遍历时解引用 item 取 value。",
      success: "所有权在函数之间移动，但任何时刻都只有一个清晰的拥有者。容器销毁时剩余条目自动释放，release 出来的条目由调用方接管，没有一处需要手写 delete。",
      tests: [
        {
          name: "添加后取走",
          stdin:
            "7\nadd a 10\nadd b 20\ntake a\ntotal\nsize\ntake a\nsize\n",
          expected:
            "taken: a=10\ntotal: 20\nsize: 1\ntaken: none\nsize: 1\n",
        },
        {
          name: "取走不存在的条目",
          stdin: "4\ntake x\nadd y 5\ntake y\nsize\n",
          expected: "taken: none\ntaken: y=5\nsize: 0\n",
        },
        {
          name: "同名条目取第一个",
          stdin: "6\nadd p 3\nadd q 4\nadd p 5\ntotal\ntake p\ntotal\n",
          expected: "total: 12\ntaken: p=3\ntotal: 9\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "零开销到底零在哪里" },
      {
        type: "p",
        text: "默认删除器的 unique_ptr 通常与裸指针同样大小：它只保存一个指针，删除器是空类，不占对象空间。移动构造就是复制指针并把源置空，析构就是一次 delete，没有引用计数、没有控制块、没有原子操作。把 unique_ptr 放进容器与放裸指针的布局几乎一致，却免费获得了异常安全和自动释放。",
      },
      {
        type: "code",
        title: "两个容易忽略的类型细节",
        code: `static_assert(sizeof(std::unique_ptr<int>) == sizeof(int*));

std::unique_ptr<int[]> array(new int[10]);   // 正确：delete[]
// std::unique_ptr<int> wrong(new int[10]);  // 错误：delete 单个元素

// 有状态的删除器会让 unique_ptr 变大
struct FileCloser {
    void operator()(std::FILE* file) const { if (file) std::fclose(file); }
};
std::unique_ptr<std::FILE, FileCloser> file(std::fopen("a.txt", "rb"));`,
      },
      {
        type: "p",
        text: "make_unique 把对象构造与所有权包装放在一个表达式中，避免「先 new 再传给 unique_ptr」之间因异常或参数求值顺序造成的泄漏。C++14 起标准提供了 make_unique，C++20 又补上了 make_unique_for_overwrite。它与 make_shared 不同：unique_ptr 没有控制块，所以 make_unique 只是一次普通的 new 加构造，不存在「对象与控制块合并分配」的额外语义。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "auto_ptr 的教训",
        text: "C++98 的 auto_ptr 用拷贝模拟移动，拷贝后源对象被置空，放进容器或按值传参时行为极其反直觉，最终在 C++17 被移除。unique_ptr 用删除拷贝、只保留移动的显式语义修正了它：想转移所有权，必须把 std::move 写出来。",
      },
    ],
    quiz: [
      {
        q: "在 64 位平台上，使用默认删除器的 std::unique_ptr<T> 的 sizeof 通常是多少？",
        options: [
          "与 T 的 sizeof 相同",
          "与 T* 相同",
          "固定为 16 字节",
          "取决于 T 是否有虚函数",
        ],
        answer: 1,
        explanation:
          "默认删除器是空类，unique_ptr 只保存一个指针，空基类优化让它不占额外空间；因此通常与裸指针同为 8 字节。有状态删除器才会增加体积。",
      },
      {
        q: "函数参数写成 void take(std::unique_ptr<T> p)，调用方应该怎样传参？",
        options: [
          "直接传左值 unique_ptr",
          "传 unique_ptr 的裸指针",
          "用 std::move 传入，调用后原指针为空",
          "先拷贝一份再传入",
        ],
        answer: 2,
        explanation:
          "按值接收表示接管所有权，unique_ptr 不可拷贝，必须移动；调用后源 unique_ptr 变为空。若只是想借用，应传 T& 或 const unique_ptr<T>&。",
      },
    ],
    interview: [
      {
        q: "unique_ptr 为什么删除拷贝而保留移动？需要复制多态对象时怎么办？",
        a: "删除拷贝是为了让「独占」成为编译期可检查的约束：两个 unique_ptr 同时拥有一个对象会导致重复释放。移动则把所有权明确转交，源对象置空但仍可析构。需要复制多态对象时，在基类声明虚函数 clone() 返回 unique_ptr<Base>，每个派生类实现为 make_unique<Derived>(*this)，调用方得到一份保持动态类型的新对象。",
      },
      {
        q: "unique_ptr 与 shared_ptr 的开销差异在哪里？什么时候该升级为 shared_ptr？",
        a: "unique_ptr 只有一个指针，移动是常量时间，析构是一次 delete；shared_ptr 需要控制块、原子引用计数，拷贝要增减计数，对象与控制块还可能分开分配。默认应使用 unique_ptr，把所有权画成树状；只有当生命周期确实无法由单一拥有者确定，例如跨模块共享的配置、缓存、观察者列表，才升级为 shared_ptr，并同时考虑用 weak_ptr 打破环。",
      },
    ],
  },
  {
    id: "shared-weak",
    trackId: "modern",
    module: "资源与泛型",
    title: "shared_ptr、weak_ptr 与所有权环",
    subtitle: "共享所有权很强，但只有画清所有权图，它才不会变成泄漏。",
    difficulty: 3,
    minutes: 40,
    tags: ["shared_ptr", "weak_ptr", "引用计数", "循环引用", "生命周期"],
    objectives: [
      "说清强计数与弱计数分别控制什么",
      "用 weak_ptr 打破父子结构中的循环引用",
      "解释控制块线程安全与对象线程安全的区别",
      "在 make_shared 与 shared_ptr(new T) 之间做出取舍",
    ],
    concepts: [
      {
        type: "p",
        text: "shared_ptr 用引用计数表达共享所有权：拷贝时计数加一，析构时减一，减到零才销毁对象。控制块与对象通常在同一块分配中创建，因此 make_shared 只需一次分配。计数是原子的，多个线程可以安全地拷贝和销毁不同 shared_ptr 实例，但这只保护计数本身，不保护被指向的对象。",
      },
      {
        type: "code",
        title: "weak_ptr 先 lock 再使用",
        code: `auto config = std::make_shared<std::string>("edge");
std::weak_ptr<std::string> observer = config;

if (auto locked = observer.lock()) {
    // 提升成功，locked 存活期间对象不会被销毁
    std::cout << locked->size() << '\\n';
}

config.reset();
if (observer.expired()) {
    // 对象已经销毁，weak_ptr 仍可安全存在
}`,
      },
      {
        type: "p",
        text: "控制块保存强引用计数、弱引用计数、删除器和分配器。强计数归零时对象被销毁，但控制块要等弱计数也归零才释放，所以 weak_ptr 延长的是控制块而不是对象的生命。make_shared 把对象与控制块放在一起，少一次分配、缓存更友好；但只要还有 weak_ptr，整块内存都不能归还，这是「大对象配长寿命观察者」时需要权衡的点。",
      },
      {
        type: "p",
        text: "循环引用是 shared_ptr 最典型的事故：A 持有 B 的 shared_ptr，B 也持有 A 的 shared_ptr，两个计数永远不归零，对象泄漏。打破环的方法是把其中一个方向改成 weak_ptr，通常是子指向父、观察者指向被观察者。weak_ptr 不能直接解引用，必须先 lock 成 shared_ptr，并检查是否为空；lock 与对象销毁之间没有竞态窗口，这正是它比「先 expired 再解引用」安全的地方。",
      },
      {
        type: "code",
        title: "父拥有子，子弱引用父",
        code: `struct Node {
    std::vector<std::shared_ptr<Node>> children;
    std::weak_ptr<Node> parent;   // 向上只观察，不拥有
};

void attach(const std::shared_ptr<Node>& parent,
            const std::shared_ptr<Node>& child) {
    child->parent = parent;
    parent->children.push_back(child);
}`,
      },
      {
        type: "table",
        headers: ["关系", "持有方式", "生命周期影响"],
        rows: [
          ["父拥有子", "shared_ptr", "随父一起释放"],
          ["子观察父", "weak_ptr", "不延长父的寿命"],
          ["缓存条目", "weak_ptr", "可随时过期并被清理"],
          ["观察者", "weak_ptr", "被观察者销毁后自动失效"],
        ],
      },
      {
        type: "p",
        text: "控制块线程安全不等于对象线程安全。多个线程同时对同一个 shared_ptr 变量赋值仍然有数据竞争，因为指针本身与控制块指针不是原子地一起更新；标准只保证不同 shared_ptr 实例之间的拷贝与析构安全。若多个线程要读写同一个 shared_ptr 变量，需要加锁，或使用 C++20 的 std::atomic<std::shared_ptr<T>>。对被指向对象的读写则完全由使用者自己同步。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把所有 shared_ptr 都换成 weak_ptr",
        text: "全改成 weak_ptr 等于没有拥有者，对象会在下一个语句就销毁。关键是让每个对象有且只有一个明确的拥有者，其余关系用 weak_ptr 观察；先画所有权图，再决定哪条边可以弱化。",
      },
    ],
    exercise: {
      title: "用弱引用记录父节点",
      brief:
        "构建一棵树：父节点用 shared_ptr 持有子节点，子节点用 weak_ptr 观察父节点。实现 add_child、depth、leaves 与 parent_id，并让根节点的引用计数保持为 1。",
      requirements: [
        "Node 继承 std::enable_shared_from_this<Node>",
        "children_ 使用 vector<shared_ptr<Node>>，parent_ 使用 weak_ptr<Node>",
        "add_child 把子节点的 parent_ 设为 weak_from_this() 并加入 children_",
        "depth 返回子树高度，leaves 返回叶子数量，parent_id 在父节点失效时返回 -1",
        "不要修改 main，输出 nodes、leaves、depth、root_count、parent_of_1 五行",
      ],
      starter: `#include <iostream>
#include <memory>
#include <vector>

class Node : public std::enable_shared_from_this<Node> {
public:
    explicit Node(int id) : id_(id) {}

    void add_child(const std::shared_ptr<Node>& child) {
        // TODO: 把 child 的 parent_ 设为 weak_from_this()，再加入 children_
    }

    int id() const { return id_; }

    int depth() const {
        // TODO: 叶子为 1，否则为子树最大深度加一
        return 0;
    }

    int leaves() const {
        // TODO: 没有子节点返回 1，否则累加各子树的叶子数
        return 0;
    }

    int parent_id() const {
        // TODO: lock 父节点，成功返回其 id，否则返回 -1
        return -1;
    }

private:
    int id_;
    std::vector<std::shared_ptr<Node>> children_;
    std::weak_ptr<Node> parent_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<std::shared_ptr<Node>> nodes;
    nodes.reserve(n);
    for (int i = 0; i < n; ++i) nodes.push_back(std::make_shared<Node>(i));

    for (int i = 1; i < n; ++i) {
        int parent = 0;
        int child = 0;
        std::cin >> parent >> child;
        if (parent >= 0 && parent < n && child >= 0 && child < n) {
            nodes[parent]->add_child(nodes[child]);
        }
    }

    const auto root = nodes.front();
    const auto first = n > 1 ? nodes[1] : nullptr;
    nodes.clear();

    std::cout << "nodes: " << n << '\\n';
    std::cout << "leaves: " << root->leaves() << '\\n';
    std::cout << "depth: " << root->depth() << '\\n';
    std::cout << "root_count: " << root.use_count() << '\\n';
    std::cout << "parent_of_1: " << (first ? first->parent_id() : -1) << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <memory>
#include <vector>

class Node : public std::enable_shared_from_this<Node> {
public:
    explicit Node(int id) : id_(id) {}

    void add_child(const std::shared_ptr<Node>& child) {
        child->parent_ = weak_from_this();
        children_.push_back(child);
    }

    int id() const { return id_; }

    int depth() const {
        int best = 0;
        for (const auto& child : children_) {
            const int candidate = child->depth();
            if (candidate > best) best = candidate;
        }
        return best + 1;
    }

    int leaves() const {
        if (children_.empty()) return 1;
        int count = 0;
        for (const auto& child : children_) count += child->leaves();
        return count;
    }

    int parent_id() const {
        const auto parent = parent_.lock();
        return parent ? parent->id_ : -1;
    }

private:
    int id_;
    std::vector<std::shared_ptr<Node>> children_;
    std::weak_ptr<Node> parent_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<std::shared_ptr<Node>> nodes;
    nodes.reserve(n);
    for (int i = 0; i < n; ++i) nodes.push_back(std::make_shared<Node>(i));

    for (int i = 1; i < n; ++i) {
        int parent = 0;
        int child = 0;
        std::cin >> parent >> child;
        if (parent >= 0 && parent < n && child >= 0 && child < n) {
            nodes[parent]->add_child(nodes[child]);
        }
    }

    const auto root = nodes.front();
    const auto first = n > 1 ? nodes[1] : nullptr;
    nodes.clear();

    std::cout << "nodes: " << n << '\\n';
    std::cout << "leaves: " << root->leaves() << '\\n';
    std::cout << "depth: " << root->depth() << '\\n';
    std::cout << "root_count: " << root.use_count() << '\\n';
    std::cout << "parent_of_1: " << (first ? first->parent_id() : -1) << '\\n';
    return 0;
}`,
      hint: "add_child 里先写 child->parent_ = weak_from_this()，再把 child push 进 children_。depth 与 leaves 都是递归：depth 取子树最大值加一，leaves 在无子节点时返回 1。parent_id 必须 lock 后判空，不能直接解引用 weak_ptr。",
      success: "你用共享指针向下拥有、用弱指针向上观察，环被切断，根节点的引用计数保持为 1。树销毁时子节点随父节点级联释放，而子节点对父节点的观察不会延长任何生命周期。",
      tests: [
        {
          name: "单链",
          stdin: "4\n0 1\n1 2\n2 3\n",
          expected:
            "nodes: 4\nleaves: 1\ndepth: 4\nroot_count: 1\nparent_of_1: 0\n",
        },
        {
          name: "星形",
          stdin: "4\n0 1\n0 2\n0 3\n",
          expected:
            "nodes: 4\nleaves: 3\ndepth: 2\nroot_count: 1\nparent_of_1: 0\n",
        },
        {
          name: "混合树",
          stdin: "5\n0 1\n0 2\n1 3\n1 4\n",
          expected:
            "nodes: 5\nleaves: 3\ndepth: 3\nroot_count: 1\nparent_of_1: 0\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "enable_shared_from_this 与别名构造" },
      {
        type: "p",
        text: "成员函数里需要一个指向自身的 shared_ptr 时，不能写 shared_ptr<T>(this)，那会创建第二个独立控制块，导致重复释放。让类继承 std::enable_shared_from_this<T>，再用 shared_from_this() 或 C++17 的 weak_from_this()，新指针会共享已有的控制块。前提是对象已经被 shared_ptr 持有；在构造函数里调用 shared_from_this() 是未定义行为，因为控制块还没建立。",
      },
      {
        type: "code",
        title: "别名构造共享控制块",
        code: `struct Session : std::enable_shared_from_this<Session> {
    void subscribe() {
        bus_.add(shared_from_this());   // 必须已由 shared_ptr 持有
    }
};

auto owner = std::make_shared<std::pair<int, int>>(1, 2);
std::shared_ptr<int> first(owner, &owner->first);
// first 指向 pair 的第一个成员，但与 owner 共享控制块：
// owner 释放后，只要 first 还活着，整个 pair 都不会销毁`,
      },
      {
        type: "p",
        text: "make_shared 与 shared_ptr(new T) 的取舍不只是性能。make_shared 一次分配、异常安全、缓存局部性更好，但控制块与对象绑定，弱引用会让整块内存延迟释放；shared_ptr(new T) 允许对象先独立分配，配合自定义删除器还能管理非 new 资源。对生命周期长、体积大、又被 weak_ptr 观察的对象，分开分配反而更可控。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "weak_ptr 也有成本",
        text: "每次 lock 都要原子地尝试递增强计数，失败则返回空；频繁 lock 的热点路径可以用一次 lock 拿到 shared_ptr 后重复使用。weak_ptr 还会让控制块晚释放，别把它当成完全免费的观察手段。",
      },
    ],
    quiz: [
      {
        q: "最后一个 shared_ptr 销毁后，仍存在 weak_ptr 时会发生什么？",
        options: [
          "对象和控制块都立即释放",
          "对象销毁，控制块保留到弱计数归零",
          "对象保留，直到 weak_ptr 也销毁",
          "程序终止",
        ],
        answer: 1,
        explanation:
          "强计数归零触发对象析构；控制块还要供 weak_ptr 判断 expired 与 lock，因此要等弱计数也归零才释放。weak_ptr 延长的是控制块，不是对象。",
      },
      {
        q: "父子结构中出现 shared_ptr 循环引用，最直接的修复方式是什么？",
        options: [
          "把父对子的 shared_ptr 改成 weak_ptr",
          "把子对父的 shared_ptr 改成 weak_ptr",
          "全部改成裸指针",
          "调用 reset 清空所有指针",
        ],
        answer: 1,
        explanation:
          "父拥有子是合理的所有权方向，应保留 shared_ptr；子对父只是观察关系，改成 weak_ptr 即可打破环，同时不改变树的生命周期语义。",
      },
    ],
    interview: [
      {
        q: "make_shared 和 shared_ptr<T>(new T) 各有什么取舍？",
        a: "make_shared 把对象与控制块合并为一次分配，异常安全、局部性更好、少一次内存分配；代价是只要还有 weak_ptr，整块内存（含对象空间）都不能释放，而且无法为对象指定自定义删除器。shared_ptr<T>(new T) 需要两次分配，但对象与控制块解耦，适合大对象、长寿命弱引用或需要自定义删除器的资源。现代代码默认用 make_shared，遇到上述边界再换。",
      },
      {
        q: "shared_ptr 是线程安全的吗？",
        a: "要分两层。控制块的引用计数是原子的，不同 shared_ptr 实例（即使指向同一对象）在不同线程拷贝、析构是安全的。但同一个 shared_ptr 变量被多个线程同时读写会产生数据竞争，因为指针与控制块指针需要一起更新；这需要外部加锁或 C++20 的 atomic<shared_ptr>。被指向对象的读写则完全不在 shared_ptr 的保护范围内，仍需业务自己同步。",
      },
    ],
  },
];
