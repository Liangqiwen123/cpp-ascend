export const MODERN_LESSONS = [
  {
    id: "raii",
    trackId: "modern",
    order: 7,
    chapter: "07 / 对象生命周期",
    title: "类、构造析构与 RAII",
    subtitle: "让资源跟着对象走：构造即获取，析构即释放。",
    difficulty: 2,
    minutes: 20,
    tags: ["class", "RAII", "constructor"],
    objectives: [
      "写出带有不变量的类",
      "理解构造、析构与作用域的关系",
      "用 RAII 管理文件、锁、内存等资源",
    ],
    concepts: [
      {
        type: "p",
        text: "RAII（Resource Acquisition Is Initialization）是 C++ 最重要的资源管理范式：在构造函数中获得资源，在析构函数中释放资源。只要对象在作用域内，资源就一定有效；对象离开作用域，释放一定发生，哪怕中途 return 或抛异常。",
      },
      {
        type: "code",
        title: "一个最小的 RAII 类型",
        code: `class FileHandle {
public:
    explicit FileHandle(const char* path)
        : file_(std::fopen(path, "rb")) {
        if (!file_) throw std::runtime_error("open failed");
    }
    ~FileHandle() { if (file_) std::fclose(file_); }

    FileHandle(const FileHandle&) = delete;
    FileHandle& operator=(const FileHandle&) = delete;

private:
    std::FILE* file_;
};`,
      },
      {
        type: "h",
        text: "类要先定义不变量",
      },
      {
        type: "p",
        text: "不变量是对象在任何公开操作后都必须成立的条件。例如银行账户余额永远不能为负。构造函数负责建立不变量，成员函数负责维护不变量。只要不变量被破坏，所有方法都失去意义。",
      },
      {
        type: "code",
        title: "让非法状态无法通过接口产生",
        code: `class BankAccount {
public:
    explicit BankAccount(int initial) : balance_(initial) {}

    bool withdraw(int amount) {
        if (amount <= 0 || amount > balance_) return false;
        balance_ -= amount;
        return true;
    }

    int balance() const { return balance_; }

private:
    int balance_ = 0;
};`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "三法则 / 五法则",
        text: "如果类需要自定义析构、拷贝构造或拷贝赋值中的任意一个，通常三个都要重新考虑。现代 C++ 更常见的做法是：用 Rule of Zero，把资源交给标准容器和智能指针。",
      },
    ],
    exercise: {
      title: "实现一个不会透支的账户",
      brief:
        "实现 BankAccount 类，处理存款与取款。非法金额或余额不足的取款必须被拒绝，并统计拒绝次数。",
      requirements: [
        "BankAccount 初始余额为 0",
        "存款金额必须大于 0，否则拒绝",
        "取款金额必须大于 0 且不超过余额，否则拒绝",
        "每一条被拒绝的操作让 rejected 加一",
        "输出 balance 与 rejected 两行",
      ],
      starter: `#include <iostream>
#include <string>

class BankAccount {
public:
    bool deposit(int amount) {
        // TODO: 拒绝非法金额
        balance_ += amount;
        return true;
    }

    bool withdraw(int amount) {
        // TODO: 检查金额与余额
        balance_ -= amount;
        return true;
    }

    int balance() const { return balance_; }

private:
    int balance_ = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    BankAccount account;
    int rejected = 0;

    for (int i = 0; i < n; ++i) {
        char op = 0;
        int amount = 0;
        std::cin >> op >> amount;
        const bool ok = (op == 'D') ? account.deposit(amount)
                                    : account.withdraw(amount);
        if (!ok) ++rejected;
    }

    std::cout << "balance: " << account.balance() << '\\n';
    std::cout << "rejected: " << rejected << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>

class BankAccount {
public:
    bool deposit(int amount) {
        if (amount <= 0) return false;
        balance_ += amount;
        return true;
    }

    bool withdraw(int amount) {
        if (amount <= 0 || amount > balance_) return false;
        balance_ -= amount;
        return true;
    }

    int balance() const { return balance_; }

private:
    int balance_ = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    BankAccount account;
    int rejected = 0;

    for (int i = 0; i < n; ++i) {
        char op = 0;
        int amount = 0;
        std::cin >> op >> amount;
        const bool ok = (op == 'D') ? account.deposit(amount)
                                    : account.withdraw(amount);
        if (!ok) ++rejected;
    }

    std::cout << "balance: " << account.balance() << '\\n';
    std::cout << "rejected: " << rejected << '\\n';
    return 0;
}`,
      hint: "先检查 amount <= 0，再检查 amount > balance_。所有修改余额的路径都必须经过同一组检查。",
      success: "你用一个类守住了不变量。RAII 的思想会在智能指针、JNI 本地引用和推理内存池里反复出现。",
      tests: [
        {
          name: "包含一次透支",
          stdin: "5\nD 100\nW 30\nW 100\nD 20\nW 10\n",
          expected: "balance: 80\nrejected: 1\n",
        },
        {
          name: "恰好取空",
          stdin: "3\nD 50\nW 50\nW 1\n",
          expected: "balance: 0\nrejected: 1\n",
        },
        {
          name: "多笔操作",
          stdin: "4\nD 1000\nW 500\nW 600\nD 50\n",
          expected: "balance: 550\nrejected: 1\n",
        },
      ],
    },
  },
  {
    id: "smart-pointers",
    trackId: "modern",
    order: 8,
    chapter: "08 / 所有权",
    title: "智能指针与运行时多态",
    subtitle: "用类型表达「谁拥有这个对象」，让 delete 从业务代码里消失。",
    difficulty: 2,
    minutes: 20,
    tags: ["unique_ptr", "virtual", "polymorphism"],
    objectives: [
      "区分 unique_ptr、shared_ptr 与 weak_ptr 的所有权语义",
      "通过基类指针调用虚函数",
      "用 make_unique 安全地创建多态对象",
    ],
    concepts: [
      {
        type: "p",
        text: "裸指针只表达「地址」，不表达所有权。现代 C++ 用智能指针把所有权写进类型：unique_ptr 表示独占所有权，shared_ptr 表示共享所有权，weak_ptr 表示观察但不延长生命周期。",
      },
      {
        type: "table",
        headers: ["类型", "所有权", "典型场景"],
        rows: [
          ["std::unique_ptr<T>", "独占，不可拷贝，可移动", "工厂返回值、对象树、JNI 句柄"],
          ["std::shared_ptr<T>", "共享，引用计数", "跨模块共享的配置、缓存"],
          ["std::weak_ptr<T>", "不拥有，需 lock 提升", "打破循环引用、观察者"],
        ],
      },
      {
        type: "code",
        title: "多态与独占所有权",
        code: `struct Shape {
    virtual ~Shape() = default;
    virtual double area() const = 0;
};

std::vector<std::unique_ptr<Shape>> shapes;
shapes.push_back(std::make_unique<Circle>(2.0));
shapes.push_back(std::make_unique<Rect>(2.0, 3.0));

for (const auto& shape : shapes) {
    total += shape->area();  // 动态分派
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "基类析构函数必须是 virtual",
        text: "通过基类指针删除派生类对象时，如果基类析构函数不是 virtual，派生类析构函数不会执行，资源会泄漏。",
      },
      {
        type: "p",
        text: "不要为了省事把所有对象都做成 shared_ptr。共享所有权会让生命周期难以推理，也带来原子引用计数的开销。默认从 unique_ptr 开始，确实需要共享时再升级。",
      },
    ],
    exercise: {
      title: "多态图形面积统计",
      brief:
        "用 Shape 基类和 Circle / Rect 派生类读取图形，全部放入 vector<unique_ptr<Shape>>，输出总面积与最大面积。",
      requirements: [
        "Shape 提供纯虚函数 area() 和虚析构函数",
        "Circle 读取半径，Rect 读取宽高",
        "使用 std::make_unique 创建对象",
        "面积保留两位小数",
        "输出 total 与 largest 两行",
      ],
      starter: `#include <iostream>
#include <iomanip>
#include <memory>
#include <vector>
#include <string>
#include <algorithm>

struct Shape {
    virtual ~Shape() = default;
    virtual double area() const = 0;
};

struct Circle : Shape {
    explicit Circle(double r) : radius(r) {}
    double area() const override { return 3.14159265358979323846 * radius * radius; }
    double radius;
};

struct Rect : Shape {
    Rect(double w, double h) : width(w), height(h) {}
    double area() const override { return width * height; }
    double width;
    double height;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<std::unique_ptr<Shape>> shapes;
    shapes.reserve(n);

    for (int i = 0; i < n; ++i) {
        std::string kind;
        std::cin >> kind;
        // TODO: 使用 make_unique 创建对应图形
    }

    // TODO: 计算 total 与 largest
    return 0;
}`,
      solution: `#include <iostream>
#include <iomanip>
#include <memory>
#include <vector>
#include <string>
#include <algorithm>

struct Shape {
    virtual ~Shape() = default;
    virtual double area() const = 0;
};

struct Circle : Shape {
    explicit Circle(double r) : radius(r) {}
    double area() const override { return 3.14159265358979323846 * radius * radius; }
    double radius;
};

struct Rect : Shape {
    Rect(double w, double h) : width(w), height(h) {}
    double area() const override { return width * height; }
    double width;
    double height;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<std::unique_ptr<Shape>> shapes;
    shapes.reserve(n);

    for (int i = 0; i < n; ++i) {
        std::string kind;
        std::cin >> kind;
        if (kind == "circle") {
            double r = 0.0;
            std::cin >> r;
            shapes.push_back(std::make_unique<Circle>(r));
        } else {
            double w = 0.0, h = 0.0;
            std::cin >> w >> h;
            shapes.push_back(std::make_unique<Rect>(w, h));
        }
    }

    double total = 0.0;
    double largest = 0.0;
    for (const auto& shape : shapes) {
        total += shape->area();
        largest = std::max(largest, shape->area());
    }

    std::cout << std::fixed << std::setprecision(2);
    std::cout << "total: " << total << '\\n';
    std::cout << "largest: " << largest << '\\n';
    return 0;
}`,
      hint: "读完 kind 后分别读取参数，用 push_back(std::make_unique<...>) 加入容器。遍历时用 shape->area()。",
      success: "所有权和多态现在都写进了类型系统。接下来让对象可以低成本地转移，而不是四处拷贝。",
      tests: [
        {
          name: "圆形与矩形混合",
          stdin: "3\ncircle 1\nrect 2 3\ncircle 2\n",
          expected: "total: 21.71\nlargest: 12.57\n",
        },
        {
          name: "仅矩形",
          stdin: "2\nrect 1 1\nrect 2 2\n",
          expected: "total: 5.00\nlargest: 4.00\n",
        },
        {
          name: "小圆与大圆",
          stdin: "3\ncircle 0.5\ncircle 1.5\nrect 1 2\n",
          expected: "total: 9.85\nlargest: 7.07\n",
        },
      ],
    },
  },
  {
    id: "move-semantics",
    trackId: "modern",
    order: 9,
    chapter: "09 / 值语义",
    title: "移动语义与所有权转移",
    subtitle: "不拷贝也能传递数据：理解右值引用、noexcept 与移动后的状态。",
    difficulty: 3,
    minutes: 22,
    tags: ["move", "rvalue", "noexcept"],
    objectives: [
      "解释左值与右值的区别",
      "实现正确的移动构造与移动赋值",
      "理解为什么移动操作应标记 noexcept",
    ],
    concepts: [
      {
        type: "p",
        text: "拷贝意味着复制资源，移动意味着把资源的所有权转交给另一个对象。std::move 本身不移动任何东西，它只是把表达式转换为右值引用，告诉编译器「这个对象可以被掏空」。",
      },
      {
        type: "code",
        title: "移动构造的最小实现",
        code: `class Buffer {
public:
    Buffer(Buffer&& other) noexcept
        : data_(std::move(other.data_)) {}

    Buffer& operator=(Buffer&& other) noexcept {
        if (this != &other) {
            data_ = std::move(other.data_);
        }
        return *this;
    }

private:
    std::vector<int> data_;
};`,
      },
      {
        type: "h",
        text: "移动后对象仍然必须可析构",
      },
      {
        type: "p",
        text: "标准只保证被移动对象处于「有效但未指定」的状态。因此移动构造函数必须把源对象置于一个可安全析构、可重新赋值的状态。对 vector 来说，移动后通常为空，但不要依赖所有类型都如此。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "noexcept 不是装饰",
        text: "vector 扩容时需要强异常安全保证。如果元素的移动构造可能抛异常，vector 会退回使用拷贝构造。给移动操作加 noexcept，才能真正享受移动带来的性能。",
      },
      {
        type: "code",
        title: "在接口边界按值接收",
        code: `void set_name(std::string name) {   // 调用者可拷贝，也可 move
    name_ = std::move(name);
}`,
      },
    ],
    exercise: {
      title: "给 Buffer 装上移动能力",
      brief:
        "完善 Buffer 的移动构造与移动赋值，并让静态计数器记录移动次数。主程序会进行两次显式移动，最终输出数据总和与状态。",
      requirements: [
        "删除拷贝构造与拷贝赋值",
        "移动构造和移动赋值必须为 noexcept，并递增 move_count()",
        "移动后源 Buffer 的数据为空",
        "不要修改 main 函数",
        "输出 sum、moves、source_empty 三行",
      ],
      starter: `#include <iostream>
#include <vector>
#include <utility>

class Buffer {
public:
    explicit Buffer(std::vector<int> data) : data_(std::move(data)) {}

    Buffer(const Buffer&) = delete;
    Buffer& operator=(const Buffer&) = delete;

    Buffer(Buffer&& other) noexcept {
        // TODO: 转移数据并计数
    }

    Buffer& operator=(Buffer&& other) noexcept {
        // TODO: 处理自赋值、转移数据并计数
        return *this;
    }

    long long sum() const {
        long long result = 0;
        for (int value : data_) result += value;
        return result;
    }

    bool empty() const { return data_.empty(); }
    static int move_count() { return move_count_; }

private:
    std::vector<int> data_;
    static inline int move_count_ = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    Buffer source(std::move(values));
    Buffer second(std::move(source));

    std::vector<Buffer> store;
    store.reserve(4);
    store.push_back(std::move(second));

    std::cout << "sum: " << store.front().sum() << '\\n';
    std::cout << "moves: " << Buffer::move_count() << '\\n';
    std::cout << "source_empty: " << (source.empty() ? "true" : "false") << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <utility>

class Buffer {
public:
    explicit Buffer(std::vector<int> data) : data_(std::move(data)) {}

    Buffer(const Buffer&) = delete;
    Buffer& operator=(const Buffer&) = delete;

    Buffer(Buffer&& other) noexcept : data_(std::move(other.data_)) {
        ++move_count_;
    }

    Buffer& operator=(Buffer&& other) noexcept {
        if (this != &other) {
            data_ = std::move(other.data_);
            ++move_count_;
        }
        return *this;
    }

    long long sum() const {
        long long result = 0;
        for (int value : data_) result += value;
        return result;
    }

    bool empty() const { return data_.empty(); }
    static int move_count() { return move_count_; }

private:
    std::vector<int> data_;
    static inline int move_count_ = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    Buffer source(std::move(values));
    Buffer second(std::move(source));

    std::vector<Buffer> store;
    store.reserve(4);
    store.push_back(std::move(second));

    std::cout << "sum: " << store.front().sum() << '\\n';
    std::cout << "moves: " << Buffer::move_count() << '\\n';
    std::cout << "source_empty: " << (source.empty() ? "true" : "false") << '\\n';
    return 0;
}`,
      hint: "移动构造用 data_(std::move(other.data_)) 初始化成员。移动赋值先判断 this != &other，再转移并计数。两次移动后 source 应已被掏空。",
      success: "你理解了「转移而非复制」。这在推理引擎的中间张量、JNI 返回值和容器扩容里都是性能关键。",
      tests: [
        {
          name: "四个元素",
          stdin: "4\n1 2 3 4\n",
          expected: "sum: 10\nmoves: 2\nsource_empty: true\n",
        },
        {
          name: "包含负数",
          stdin: "3\n-1 5 2\n",
          expected: "sum: 6\nmoves: 2\nsource_empty: true\n",
        },
      ],
    },
  },
  {
    id: "templates",
    trackId: "modern",
    order: 10,
    chapter: "10 / 泛型编程",
    title: "模板：把算法从类型里解放出来",
    subtitle: "一次实现，多种类型复用；同时理解模板的编译期代价。",
    difficulty: 3,
    minutes: 20,
    tags: ["template", "generic", "concepts"],
    objectives: [
      "编写函数模板并完成类型推导",
      "理解模板实例化发生在编译期",
      "用 constexpr、if constexpr 或 concepts 限制模板",
    ],
    concepts: [
      {
        type: "p",
        text: "模板让同一段算法适用于多种类型。编译器在实例化时，用具体类型替换模板参数，因此没有运行时虚调用开销。代价是编译时间增加、二进制体积可能变大，以及错误信息更复杂。",
      },
      {
        type: "code",
        title: "函数模板",
        code: `template <typename T>
T dot(const std::vector<T>& a, const std::vector<T>& b) {
    T result{};
    for (std::size_t i = 0; i < a.size(); ++i) {
        result += a[i] * b[i];
    }
    return result;
}

dot<int>(a, b);       // 显式指定
dot(a, b);            // 由实参推导`,
      },
      {
        type: "h",
        text: "用 concepts 把错误提前",
      },
      {
        type: "code",
        title: "C++20 约束",
        code: `template <typename T>
concept Numeric = std::is_arithmetic_v<T>;

template <Numeric T>
T dot(const std::vector<T>& a, const std::vector<T>& b);`,
      },
      {
        type: "p",
        text: "模板不是宏。它保留类型检查，也遵循作用域规则。把模板定义放在头文件中，是因为编译器需要在每个使用点看到完整定义才能实例化。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "模板错误会很长",
        text: "先看错误信息的第一行和最后一个 «required from»，它们通常指向真正的调用点。不要从最底层的 STL 内部报错开始读。",
      },
    ],
    exercise: {
      title: "泛型点积",
      brief:
        "实现一个 dot 函数模板，分别用 int 和 double 实例化。输入两组整数，输出整数点积与半缩放后的浮点点积。",
      requirements: [
        "实现 template <typename T> T dot(const vector<T>&, const vector<T>&)",
        "int 版本直接计算 a[i] * b[i]",
        "double 版本使用 a[i] 与 b[i] / 2.0",
        "第一行输出 int_dot，第二行输出 double_dot（两位小数）",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>

template <typename T>
T dot(const std::vector<T>& a, const std::vector<T>& b) {
    // TODO: 泛型点积
    return T{};
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> a(n), b(n);
    for (int& value : a) std::cin >> value;
    for (int& value : b) std::cin >> value;

    const int int_dot = dot<int>(a, b);

    std::vector<double> ad(n), bd(n);
    for (int i = 0; i < n; ++i) {
        ad[i] = static_cast<double>(a[i]);
        bd[i] = b[i] / 2.0;
    }
    const double double_dot = dot<double>(ad, bd);

    std::cout << "int_dot: " << int_dot << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "double_dot: " << double_dot << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>

template <typename T>
T dot(const std::vector<T>& a, const std::vector<T>& b) {
    T result{};
    for (std::size_t i = 0; i < a.size(); ++i) {
        result += a[i] * b[i];
    }
    return result;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> a(n), b(n);
    for (int& value : a) std::cin >> value;
    for (int& value : b) std::cin >> value;

    const int int_dot = dot<int>(a, b);

    std::vector<double> ad(n), bd(n);
    for (int i = 0; i < n; ++i) {
        ad[i] = static_cast<double>(a[i]);
        bd[i] = b[i] / 2.0;
    }
    const double double_dot = dot<double>(ad, bd);

    std::cout << "int_dot: " << int_dot << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "double_dot: " << double_dot << '\\n';
    return 0;
}`,
      hint: "result 必须用 T{} 初始化，否则内置类型可能是不确定值。遍历用 a.size()，两个向量长度由题目保证一致。",
      success: "你拥有了跨类型复用算法的能力。下一站：用 lambda 和算法库把「遍历」本身也抽象掉。",
      tests: [
        {
          name: "正整数",
          stdin: "3\n1 2 3\n4 5 6\n",
          expected: "int_dot: 32\ndouble_dot: 16.00\n",
        },
        {
          name: "含负数",
          stdin: "2\n5 -1\n2 4\n",
          expected: "int_dot: 6\ndouble_dot: 3.00\n",
        },
        {
          name: "全 1",
          stdin: "4\n1 1 1 1\n1 1 1 1\n",
          expected: "int_dot: 4\ndouble_dot: 2.00\n",
        },
      ],
    },
  },
  {
    id: "algorithms",
    trackId: "modern",
    order: 11,
    chapter: "11 / 算法库",
    title: "Lambda 与标准算法",
    subtitle: "把「如何遍历」交给算法，把「做什么」写进 lambda。",
    difficulty: 2,
    minutes: 18,
    tags: ["lambda", "sort", "accumulate"],
    objectives: [
      "用捕获列表把状态带进 lambda",
      "组合 count_if、accumulate、sort 等算法",
      "避免手写循环中的边界错误",
    ],
    concepts: [
      {
        type: "p",
        text: "标准算法把遍历、比较、累积这些模式抽象成命名操作。它们通常比手写循环更短、更不容易越界，也更容易被编译器优化。Lambda 则让你在不创建命名函数的情况下传入行为。",
      },
      {
        type: "code",
        title: "一个 lambda 的解剖",
        code: `int threshold = 10;
auto above = [threshold](int x) { return x > threshold; };
const int count = std::count_if(values.begin(), values.end(), above);

// 按绝对值排序
std::sort(values.begin(), values.end(), [](int a, int b) {
    return std::abs(a) < std::abs(b);
});`,
      },
      {
        type: "table",
        headers: ["算法", "作用", "注意"],
        rows: [
          ["std::count_if", "统计满足条件的元素", "谓词返回 bool"],
          ["std::accumulate", "折叠为单个值", "初值类型决定返回类型"],
          ["std::transform", "逐元素映射", "输出区间要有足够空间"],
          ["std::sort", "排序", "要求随机访问迭代器"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "捕获要具体",
        text: "优先显式捕获需要的变量，例如 [threshold]，避免 [=] 无意中复制大对象，也避免 [&] 捕获到生命周期已经结束的引用。",
      },
      {
        type: "p",
        text: "算法库的强大来自组合。先想清楚数据要经过哪些变换，再把每一步映射到一个有名字的算法。代码会像一段可读的流水线。",
      },
    ],
    exercise: {
      title: "一条数据处理流水线",
      brief:
        "输入 n 个整数，用标准算法统计偶数个数、平方和、降序序列，以及前三大的和。",
      requirements: [
        "even_count 使用 std::count_if",
        "sum_of_squares 使用 std::accumulate 或 std::transform",
        "sorted_desc 使用 std::sort 与 lambda 降序",
        "top3_sum 为降序后前 min(3, n) 个元素之和",
        "按四行输出，排序结果空格分隔",
      ],
      starter: `#include <iostream>
#include <vector>
#include <algorithm>
#include <numeric>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    // TODO: 使用标准算法完成四个统计

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <algorithm>
#include <numeric>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    const int even_count = static_cast<int>(std::count_if(
        values.begin(), values.end(), [](int value) {
            return value % 2 == 0;
        }));

    const long long sum_of_squares = std::accumulate(
        values.begin(), values.end(), 0LL, [](long long sum, int value) {
            return sum + static_cast<long long>(value) * value;
        });

    std::sort(values.begin(), values.end(), [](int a, int b) {
        return a > b;
    });

    long long top3_sum = 0;
    for (int i = 0; i < std::min<int>(3, n); ++i) top3_sum += values[i];

    std::cout << "even_count: " << even_count << '\\n';
    std::cout << "sum_of_squares: " << sum_of_squares << '\\n';
    std::cout << "sorted_desc:";
    for (int value : values) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "top3_sum: " << top3_sum << '\\n';
    return 0;
}`,
      hint: "accumulate 的初值写 0LL，返回类型才会是 long long。排序后再取前 min(3, n) 个元素求和。",
      success: "你的代码开始有流水线的形状。接下来把它并行化，让多核真正参与计算。",
      tests: [
        {
          name: "1 到 5",
          stdin: "5\n1 2 3 4 5\n",
          expected: "even_count: 2\nsum_of_squares: 55\nsorted_desc: 5 4 3 2 1\ntop3_sum: 12\n",
        },
        {
          name: "含负数与零",
          stdin: "4\n-2 7 0 3\n",
          expected: "even_count: 2\nsum_of_squares: 62\nsorted_desc: 7 3 0 -2\ntop3_sum: 10\n",
        },
        {
          name: "单元素",
          stdin: "1\n8\n",
          expected: "even_count: 1\nsum_of_squares: 64\nsorted_desc: 8\ntop3_sum: 8\n",
        },
      ],
    },
  },
  {
    id: "concurrency",
    trackId: "modern",
    order: 12,
    chapter: "12 / 并发",
    title: "多线程与并行归约",
    subtitle: "让四个核心同时工作，同时不引入数据竞争。",
    difficulty: 3,
    minutes: 24,
    tags: ["thread", "parallel", "reduction"],
    objectives: [
      "创建线程、划分任务并正确 join",
      "用独立部分和避免数据竞争",
      "认识伪共享与线程开销",
    ],
    concepts: [
      {
        type: "p",
        text: "多线程不会自动让程序变快。它把任务拆到多个执行流上，适合计算密集且彼此独立的工作。线程创建、调度和同步都有成本，任务太小时并行反而更慢。",
      },
      {
        type: "code",
        title: "并行归约的基本结构",
        code: `std::vector<long long> partial(4, 0);
std::vector<std::thread> workers;
for (int t = 0; t < 4; ++t) {
    const int begin = t * n / 4;
    const int end = (t + 1) * n / 4;
    workers.emplace_back([&, t, begin, end] {
        for (int i = begin; i < end; ++i) partial[t] += ...;
    });
}
for (auto& worker : workers) worker.join();
long long total = std::accumulate(partial.begin(), partial.end(), 0LL);`,
      },
      {
        type: "h",
        text: "数据竞争是未定义行为",
      },
      {
        type: "p",
        text: "多个线程同时读写同一块内存，且至少一个写操作，没有同步，就构成数据竞争。不要用「我测试时没出错」来证明正确性，CPU 重排和缓存一致性会让问题偶发出现。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "伪共享",
        text: "两个线程分别写相邻的变量，如果它们落在同一个缓存行，会在核心之间反复失效缓存。高并发计数器可以使用填充或每线程局部累加，最后再合并。",
      },
      {
        type: "code",
        title: "正确 join",
        code: `for (auto& worker : workers) {
    if (worker.joinable()) worker.join();
}`,
      },
    ],
    exercise: {
      title: "四线程平方和",
      brief:
        "用 4 个线程并行计算 1² + 2² + ... + n²。每个线程负责一段互不重叠的区间，最后合并部分和。",
      requirements: [
        "创建恰好 4 个工作线程",
        "每个线程写入自己的部分和，不使用共享累加变量",
        "所有线程必须 join",
        "输出 sum: <long long> 与 threads: 4 两行",
      ],
      starter: `#include <iostream>
#include <thread>
#include <vector>
#include <numeric>

int main() {
    int n = 0;
    std::cin >> n;

    constexpr int kThreads = 4;
    std::vector<long long> partial(kThreads, 0);
    std::vector<std::thread> workers;

    // TODO: 划分区间、启动线程、join

    return 0;
}`,
      solution: `#include <iostream>
#include <thread>
#include <vector>
#include <numeric>

int main() {
    int n = 0;
    std::cin >> n;

    constexpr int kThreads = 4;
    std::vector<long long> partial(kThreads, 0);
    std::vector<std::thread> workers;
    workers.reserve(kThreads);

    for (int t = 0; t < kThreads; ++t) {
        const int begin = t * n / kThreads + 1;
        const int end = (t + 1) * n / kThreads;
        workers.emplace_back([&partial, t, begin, end] {
            long long local = 0;
            for (int i = begin; i <= end; ++i) {
                local += static_cast<long long>(i) * i;
            }
            partial[t] = local;
        });
    }

    for (auto& worker : workers) worker.join();

    const long long sum = std::accumulate(partial.begin(), partial.end(), 0LL);
    std::cout << "sum: " << sum << '\\n';
    std::cout << "threads: " << kThreads << '\\n';
    return 0;
}`,
      hint: "区间用 begin = t*n/4 + 1，end = (t+1)*n/4，闭区间遍历。每个线程先累加到 local，再一次性写入 partial[t]。",
      success: "你已经完成一次无锁并行归约。接下来进入性能工程：CPU 缓存、SIMD 与真实的 Android NDK。",
      tests: [
        {
          name: "十万规模",
          stdin: "100000\n",
          expected: "sum: 333338333350000\nthreads: 4\n",
        },
        {
          name: "最小输入",
          stdin: "1\n",
          expected: "sum: 1\nthreads: 4\n",
        },
        {
          name: "非整除边界",
          stdin: "12345\n",
          expected: "sum: 627198189445\nthreads: 4\n",
        },
      ],
    },
  },
];
