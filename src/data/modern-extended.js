// 现代 C++ 扩展章节：在主线之外补齐类、继承、运算符、异常、内存与 IO 六个专题。
// 每节课都带深挖追问与可编译练习，供面试冲刺与专题复习使用。

export const MODERN_EXTENDED_LESSONS = [
  {
    id: "classes-objects",
    trackId: "modern",
    order: 0,
    chapter: "M01 / 类与对象",
    title: "类、封装与对象布局",
    subtitle: "把不变量写进类型，把布局交给编译器，把接口留给人。",
    difficulty: 2,
    minutes: 40,
    tags: ["class", "封装", "构造析构", "const", "对象布局"],
    objectives: [
      "用构造函数建立不变量，并说清特殊成员函数的生成与删除规则",
      "解释成员初始化顺序、const/static 成员与 mutable 的语义",
      "说明 this 与 friend 在接口设计中的位置",
      "从 ABI 角度描述空类、虚函数与对齐对 sizeof 的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "类不是「把数据和函数放进同一个花括号」的语法糖，而是一种让非法状态无法通过公开接口产生的机制。不变量是对象在任何公开操作结束后都必须成立的条件：日期对象的月份永远在 1 到 12 之间，区间的下界永远不大于上界。构造函数负责建立不变量，每个成员函数负责维持它。封装真正的价值不在 private 这个关键字，而在于一旦不变量被破坏，所有成员函数的前提都失效——所以设计类时先想清楚「哪些状态根本不允许出现」，再决定暴露哪些操作。面试里被问「封装的意义」，只回答「隐藏数据」是拿不到分的，要点是：把检查集中到少数入口，让调用方无法绕过。",
      },
      {
        type: "code",
        title: "不变量写在构造函数里",
        code: `#include <stdexcept>

class Range {
public:
    Range(int lo, int hi) : lo_(lo), hi_(hi) {
        if (lo > hi) throw std::invalid_argument("lo > hi");
    }

    bool contains(int x) const noexcept { return lo_ <= x && x <= hi_; }
    int length() const noexcept { return hi_ - lo_ + 1; }

    Range shifted(int delta) const {
        return Range(lo_ + delta, hi_ + delta);   // 始终返回合法区间
    }

private:
    int lo_;
    int hi_;
};`,
      },
      {
        type: "h",
        text: "构造、析构与初始化顺序",
      },
      {
        type: "p",
        text: "成员按声明顺序初始化，与初始化列表的书写顺序无关：编译器只会按列表里的表达式去初始化，但顺序仍由声明决定。开启 -Wreorder 后，顺序不一致会直接告警，因为「列表里看上去先初始化了 A，实际先初始化 B」是经典的未定义行为来源。初始化列表是构造，函数体内的赋值是「先默认构造、再赋值」；const 成员、引用成员、没有默认构造函数的成员必须在初始化列表里初始化。C++11 起可以用委托构造把公共逻辑收拢到唯一一个构造函数。析构顺序与构造相反；如果构造函数抛出异常，已经构造完成的成员和基类会按逆序析构，但对象本身的析构函数不会执行——这也是为什么资源应该由成员对象持有，而不是由构造函数体里的裸指针持有。",
      },
      {
        type: "code",
        title: "委托构造与初始化顺序的坑",
        code: `class Timeout {
public:
    Timeout() : Timeout(3, 1000) {}                    // 委托构造
    explicit Timeout(int retries) : Timeout(retries, 1000) {}
    Timeout(int retries, int timeout)
        : retries_(retries), timeout_ms_(timeout) {}

private:
    int retries_;
    int timeout_ms_;
};

struct BadOrder {
    int retries;
    int timeout_ms;
    // 先初始化 retries，再用它算 timeout_ms；写反了也是先 retries
    // 这里读取的是未初始化的 retries：未定义行为
    BadOrder() : timeout_ms(retries * 2), retries(3) {}
};`,
      },
      {
        type: "table",
        headers: ["你声明了", "默认构造", "拷贝操作", "移动操作与后果"],
        rows: [
          ["析构函数", "生成", "生成（已弃用）", "移动不生成，右值退化为拷贝"],
          ["拷贝构造", "不生成", "拷贝构造用户定义，拷贝赋值仍生成", "移动不生成"],
          ["拷贝赋值", "生成", "拷贝赋值用户定义，拷贝构造仍生成", "移动不生成"],
          ["移动构造", "不生成", "拷贝构造与拷贝赋值被定义为删除", "移动构造生成，移动赋值不生成"],
          ["移动赋值", "生成", "拷贝构造与拷贝赋值被定义为删除", "移动赋值生成，移动构造不生成"],
          ["= delete 的拷贝构造", "不生成", "拷贝构造被删除，拷贝赋值仍生成", "移动不生成"],
        ],
      },
      {
        type: "h",
        text: "const、static、this 与 friend",
      },
      {
        type: "p",
        text: "const 成员函数把 this 的类型变成 const T*，承诺不修改对象的可观察状态；它不是「绝不写内存」的保证，mutable 成员（缓存、互斥量、统计计数器）就可以在 const 函数里修改。工程上常给同一个成员函数写 const 与非 const 两个版本：非 const 版本返回可写引用，const 版本返回只读引用，再让非 const 版本转调 const 版本以避免重复。static 成员属于类而不属于某个对象，静态成员函数没有 this，因此不能是 const，也不能直接访问非静态成员。C++17 起静态数据成员可以在类内用 inline 定义并初始化，不再需要在 .cpp 里重复写定义。",
      },
      {
        type: "p",
        text: "this 是指向当前对象的指针，成员函数调用时作为隐藏参数传入；返回 *this 的引用可以支持链式调用，例如 builder 风格的配置接口。friend 声明的意义是「显式地把访问权授予某个函数或类」，它不是封装的敌人：运算符重载、序列化、测试夹具经常需要它。更现代的做法是 hidden friend——把 friend 函数定义在类内部，只能通过实参依赖查找（ADL）找到，既不会污染外围命名空间，也不会参与不必要的重载。被问「friend 是否破坏封装」时，可以回答：它扩大的是一个写在类定义里的受控白名单，比加一个 public 的裸 getter 更精确，也比把成员改成 public 更可审计。",
      },
      {
        type: "code",
        title: "mutable 缓存与 static 计数",
        code: `#include <cstddef>
#include <string>
#include <utility>

class TextStats {
public:
    explicit TextStats(std::string text) : text_(std::move(text)) { ++instances_; }

    std::size_t length() const {
        if (dirty_) {                     // const 函数里修改缓存
            cached_length_ = text_.size();
            dirty_ = false;
        }
        return cached_length_;
    }

    const std::string& text() const& { return text_; }
    std::string text() && { return std::move(text_); }   // 右值对象可搬走

    static int instances() { return instances_; }

private:
    std::string text_;
    mutable std::size_t cached_length_ = 0;
    mutable bool dirty_ = true;
    inline static int instances_ = 0;
};`,
      },
      {
        type: "table",
        headers: ["类型", "sizeof（64 位）", "原因"],
        rows: [
          ["空类", "1", "标准要求不同对象地址不同"],
          ["char + int", "8", "int 需 4 字节对齐，char 后填充 3 字节"],
          ["两个 int", "8", "自然对齐，无填充"],
          ["一个虚函数 + 一个 int", "16", "vptr 通常在对象起始处"],
          ["空基类的派生类", "不额外增加", "空基类优化（EBO），标准不强制"],
          ["alignas(64) 的结构体", "64 的倍数", "缓存行对齐，避免伪共享"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "布局不是标准，memcpy 不是万能钥匙",
        text: "标准只保证同一访问控制下的成员按声明顺序排列，不保证 vptr 的位置，也不保证没有额外填充。对非平凡可复制类型使用 memcpy 或 memset 是未定义行为；把对象按字节序列化再读回，只有在类型可平凡复制且两端 ABI 一致时才勉强成立。访问控制同样只是编译期契约：reinterpret_cast 加偏移可以绕过 private，但这既违反标准，也让优化器有理由做更激进的假设。",
      },
    ],
    deepDive: [
      { type: "h", text: "拷贝省略：C++17 之后返回值不再「考拷贝」" },
      {
        type: "p",
        text: "从 C++17 起，用纯右值初始化同类型对象时，编译器必须省略拷贝和移动（guaranteed copy elision）。T t = make(); 里的返回对象直接在调用方提供的存储上构造，不经过任何拷贝构造函数。这解释了两件事：为什么按值返回大对象不一定慢，以及为什么删除了拷贝构造的类型仍然可以从函数按值返回。与之相对，NRVO（具名返回值优化）仍然是可选的，虽然主流编译器在 -O2 下都会做。被问「返回局部对象会不会拷贝」时，准确答案是：返回不具名临时对象保证不拷贝；返回具名局部变量通常被 NRVO 省略，但标准不强制，如果拷贝被删除且未省略，程序无法编译。",
      },
      {
        type: "code",
        title: "删除拷贝也能按值返回",
        code: `struct NoCopy {
    NoCopy() = default;
    NoCopy(const NoCopy&) = delete;
    NoCopy(NoCopy&&) = delete;
};

NoCopy make() {
    return NoCopy{};     // C++17 起保证不调用拷贝/移动
}

int main() {
    NoCopy a = make();   // OK
}`,
      },
      {
        type: "table",
        headers: ["初始化形式", "实际动作", "能否省略"],
        rows: [
          ["T a = T{};", "直接构造", "C++17 起保证省略"],
          ["T a = f();（返回临时量）", "直接构造", "保证省略"],
          ["T a = f();（返回具名局部量）", "拷贝或移动", "NRVO 可省略，非强制"],
          ["void g(T); g(T{});", "直接构造形参", "保证省略"],
          ["v.push_back(T{});", "先构造临时量再移动", "不能省略这一次移动"],
        ],
      },
      {
        type: "p",
        text: "hidden friend 还有一个常被忽略的好处：它不会参与普通名字查找，因此不会因为隐式转换而在意想不到的地方被选中；标准库的迭代器运算符大多这么写。代价是它不能通过普通查找取地址，调试时也只能靠 ADL 命中。理解这一点，才能解释为什么 operator<< 经常写在类内部却仍然能被 std::cout << obj 找到。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "聚合与指定初始化",
        text: "C++20 的指定初始化器要求按声明顺序书写，且不能与用户提供的构造函数共存；聚合类没有用户声明的构造函数、没有 private 成员、没有虚函数。用聚合表达纯数据、用类表达不变量，是比「struct 加一堆 setter」更清晰的分工。",
      },
    ],
    quiz: [
      {
        q: "struct S { int a; int b; S() : b(2), a(b + 1) {} }; 中 a 的值是什么？",
        options: ["3", "2", "不确定（读取了未初始化的 b）", "编译错误"],
        answer: 2,
        explanation: "成员按声明顺序初始化，a 先于 b 初始化；初始化列表的书写顺序不改变这一点，因此 a 读到的是尚未初始化的 b，属于未定义行为。",
      },
      {
        q: "在 const 成员函数内部，下列哪件事是允许的？",
        options: ["修改普通数据成员", "修改 mutable 数据成员", "调用同类的非 const 成员函数", "重新绑定引用成员"],
        answer: 1,
        explanation: "const 成员函数的 this 是 const T*，普通成员不可改；mutable 成员被排除在 const 约束之外，常用于缓存、互斥量和统计计数。",
      },
    ],
    interview: [
      {
        q: "为什么空类的 sizeof 是 1 而不是 0？EBO 和 [[no_unique_address]] 又解决了什么？",
        a: "标准要求同一类型的两个不同对象地址不同，sizeof(T) 至少为 1 才能保证这一点。空基类优化（EBO）让空基类子对象不占空间，[[no_unique_address]] 把同样的思想推广到成员，使空成员可以与其它成员共享地址；但这些都是子对象布局的优化，不改变完整对象 sizeof 的下限，也不改变标准对「不同对象地址不同」的要求。",
      },
      {
        q: "为什么声明了析构函数之后，编译器就不再隐式生成移动构造？工程上应该怎么处理？",
        a: "声明析构函数意味着这个类型要手动管理某种资源，编译器不敢再默认按成员逐个移动，怕破坏你精心维护的所有权；于是移动请求会退化成拷贝，若拷贝也被删除则对象无法移动。工程上的选择只有两个：要么 Rule of Zero，把资源交给成员对象，五个特殊成员一个都不写；要么显式写全 Rule of Five，用 = default 和 = delete 把意图写清楚。",
      },
    ],
    exercise: {
      title: "实现一个二维向量类",
      brief:
        "实现 Vector2，支持加法、点积与模长，并按固定格式输出。重点是把成员函数写成 const，让类在不修改操作数的前提下完成计算。",
      requirements: [
        "构造函数保存 x、y，并提供 const 访问器 x() 与 y()",
        "add 返回新的 Vector2，不修改任何操作数",
        "dot 与 length 必须是 const 成员函数，length 复用 dot",
        "print 按 (x, y) 输出，固定两位小数",
        "main 依次输出 sum、dot、|a| 三行，不输出提示语",
      ],
      starter: `#include <cmath>
#include <iomanip>
#include <iostream>

class Vector2 {
public:
    Vector2(double x, double y) : x_(x), y_(y) {}

    double x() const { return x_; }
    double y() const { return y_; }

    // TODO: 返回 this + other 的新对象
    Vector2 add(const Vector2& other) const {
        return Vector2(0.0, 0.0);
    }

    // TODO: 点积
    double dot(const Vector2& other) const {
        return 0.0;
    }

    // TODO: 模长，复用 dot
    double length() const {
        return 0.0;
    }

    // TODO: 输出 (x, y)，固定两位小数
    void print(std::ostream& os) const {
        os << "(0.00, 0.00)";
    }

private:
    double x_;
    double y_;
};

int main() {
    double ax = 0.0, ay = 0.0, bx = 0.0, by = 0.0;
    if (!(std::cin >> ax >> ay >> bx >> by)) return 0;

    const Vector2 a(ax, ay);
    const Vector2 b(bx, by);

    // TODO: 计算 sum 并输出 sum、dot、|a| 三行

    return 0;
}`,
      solution: `#include <cmath>
#include <iomanip>
#include <iostream>

class Vector2 {
public:
    Vector2(double x, double y) : x_(x), y_(y) {}

    double x() const { return x_; }
    double y() const { return y_; }

    Vector2 add(const Vector2& other) const {
        return Vector2(x_ + other.x_, y_ + other.y_);
    }

    double dot(const Vector2& other) const {
        return x_ * other.x_ + y_ * other.y_;
    }

    double length() const { return std::sqrt(dot(*this)); }

    void print(std::ostream& os) const {
        os << '(' << std::fixed << std::setprecision(2)
           << x_ << ", " << y_ << ')';
    }

private:
    double x_;
    double y_;
};

int main() {
    double ax = 0.0, ay = 0.0, bx = 0.0, by = 0.0;
    if (!(std::cin >> ax >> ay >> bx >> by)) return 0;

    const Vector2 a(ax, ay);
    const Vector2 b(bx, by);
    const Vector2 sum = a.add(b);

    std::cout << "sum: ";
    sum.print(std::cout);
    std::cout << '\\n';
    std::cout << "dot: " << std::fixed << std::setprecision(2) << a.dot(b) << '\\n';
    std::cout << "|a|: " << std::fixed << std::setprecision(2) << a.length() << '\\n';
    return 0;
}`,
      hint: "模长直接写 std::sqrt(dot(*this))，既复用逻辑又避免重复公式。std::fixed 与 std::setprecision(2) 是粘性状态，设置一次后后续输出都保持两位小数。",
      success: "你用一个 const 正确的类守住了「向量运算不修改操作数」这条不变量。下一章会看到，当同类对象需要表现不同行为时，仅靠成员函数就不够了。",
      tests: [
        {
          name: "基础向量",
          stdin: "3 4 1 2\n",
          expected: "sum: (4.00, 6.00)\ndot: 11.00\n|a|: 5.00\n",
        },
        {
          name: "零向量边界",
          stdin: "0 0 0 0\n",
          expected: "sum: (0.00, 0.00)\ndot: 0.00\n|a|: 0.00\n",
        },
        {
          name: "负分量",
          stdin: "-3 -4 -1 -2\n",
          expected: "sum: (-4.00, -6.00)\ndot: 11.00\n|a|: 5.00\n",
        },
      ],
    },
  }
,
  {
    id: "inheritance",
    trackId: "modern",
    order: 0,
    chapter: "M02 / 继承与多态",
    title: "继承、虚函数与运行时多态",
    subtitle: "多态不是「有个 virtual 就行」，而是一整套关于绑定、切片与布局的契约。",
    difficulty: 3,
    minutes: 45,
    tags: ["继承", "virtual", "多态", "切片", "RTTI"],
    objectives: [
      "用抽象基类表达接口，并解释虚函数的派发过程",
      "区分静态绑定与动态绑定，识别切片发生的所有场景",
      "正确使用 override、final、虚析构与 dynamic_cast",
      "描述单继承与多重继承下对象布局和指针调整的差异",
    ],
    concepts: [
      {
        type: "p",
        text: "继承表达的是 is-a 契约：公有继承意味着派生类对象可以出现在任何要求基类对象的地方，并且行为仍然正确。这个契约比语法严格得多——如果派生类需要拒绝基类的某个操作，或者基类的每个成员函数都要在派生类里被特判，那说明它并不是一个真正的 is-a 关系。公有继承同时继承接口和实现；protected 与 private 继承只复用实现，不建立「是一种」的关系，日常工程里很少需要。组合通常优于继承，因为继承是编译期最强的耦合：基类的布局、虚函数集合、访问级别都是 ABI 的一部分，改基类会波及所有派生类，而改一个成员类型的影响面小得多。",
      },
      {
        type: "code",
        title: "抽象基类与 override",
        code: `#include <memory>
#include <string>
#include <vector>

class Employee {
public:
    explicit Employee(std::string name) : name_(std::move(name)) {}
    virtual ~Employee() = default;                    // 多态基类必须有虚析构

    const std::string& name() const { return name_; }
    virtual double pay() const = 0;                   // 纯虚：接口没有默认实现

private:
    std::string name_;
};

class Salaried : public Employee {
public:
    Salaried(std::string name, double base)
        : Employee(std::move(name)), base_(base) {}
    double pay() const override { return base_; }
private:
    double base_;
};

class Hourly : public Employee {
public:
    Hourly(std::string name, double hours, double rate)
        : Employee(std::move(name)), hours_(hours), rate_(rate) {}
    double pay() const override {
        const double regular = hours_ <= 160.0 ? hours_ : 160.0;
        const double overtime = hours_ > 160.0 ? hours_ - 160.0 : 0.0;
        return regular * rate_ + overtime * rate_ * 1.5;
    }
private:
    double hours_;
    double rate_;
};`,
      },
      {
        type: "h",
        text: "虚函数表与动态绑定",
      },
      {
        type: "p",
        text: "每个多态类有一张虚函数表，对象内部放一个指向它的指针（vptr）。调用虚函数时，编译器生成「读 vptr、读表项、间接跳转」三步，可能比普通调用多一到两次访存，并且阻止内联；但现代 CPU 对预测良好的间接跳转很友好，真正的性能问题往往来自无法去虚化，而不是调用指令本身。构造期间 vptr 指向当前正在构造的类，析构期间同理，所以在构造函数或析构函数里调用虚函数只会调用当前类的版本；在构造中调用纯虚函数是未定义行为，典型现象是链接期找不到纯虚函数的定义。析构函数声明为 virtual 之后，通过基类指针 delete 才会调用派生类的析构。",
      },
      {
        type: "code",
        title: "构造期间的虚调用不会派发",
        code: `#include <iostream>

struct Base {
    Base() { describe(); }                  // 此时动态类型仍是 Base
    virtual ~Base() = default;
    virtual void describe() const { std::cout << "Base\\n"; }
};

struct Derived : Base {
    void describe() const override { std::cout << "Derived\\n"; }
};

int main() {
    Derived d;                              // 输出 Base，而不是 Derived
}`,
      },
      {
        type: "table",
        headers: ["写法", "绑定时机", "结果"],
        rows: [
          ["b->describe()（虚函数）", "运行期", "派生类版本"],
          ["b->describe(level)（带默认参数）", "默认参数编译期绑定", "基类声明的默认值"],
          ["Base b = derived;", "编译期", "切片，只剩基类部分"],
          ["delete base_ptr;", "运行期", "仅当基类析构为 virtual 才完整"],
          ["derived.Base::describe()", "编译期", "显式限定，不做动态派发"],
        ],
      },
      {
        type: "h",
        text: "切片、RTTI 与多重继承",
      },
      {
        type: "p",
        text: "切片发生在按值传递基类、把派生对象放进 vector<Base>、用基类对象给基类对象赋值的时候：派生类的成员被切掉，vptr 也变成基类的，之后一切多态行为都消失且没有任何编译错误。要保留多态就必须传引用或指针，容器用 vector<unique_ptr<Base>>。如果确实需要「按值复制但保持动态类型」，标准做法是虚 clone() 返回 unique_ptr<Base>；另一条路是用 std::variant 把所有可能的类型列出来——它把开放继承变成封闭集合，换回值语义、更好的局部性和可穷举的访问方式。",
      },
      {
        type: "p",
        text: "typeid 与 dynamic_cast 构成 RTTI。dynamic_cast 要求源类型是多态类型（至少有一个虚函数），它在运行期沿继承图比较 type_info：转指针失败返回 nullptr，转引用失败抛 std::bad_cast。它比 static_cast 安全，但会带来运行期开销，并且通常暗示「基类接口不足以完成工作」。开启 -fno-rtti 后 dynamic_cast 与 typeid 都不可用，许多移动端与游戏引擎因此自己实现类型标签。面试里要能说清楚：static_cast 向下转换不做检查，一旦实际类型不符就是未定义行为；dynamic_cast 是唯一标准的、安全的向下/交叉转换手段。",
      },
      {
        type: "p",
        text: "多重继承让一个类同时满足多个接口。只用纯虚基类做接口组合几乎没有争议；一旦多个基类都带状态，就会遇到菱形问题：派生类通过两条路径继承同一个基类，会得到两份基类子对象，访问成员必须写限定符。virtual 继承让该基类成为共享的虚基类，代价是对象里多出虚基表指针、访问虚基类成员要经过一次间接寻址，而且最派生类要负责构造它。工程准则是：多继承用来实现多个接口，不用来复用实现；需要共享状态时优先使用组合。",
      },
      {
        type: "table",
        headers: ["转换", "检查时机", "典型用途", "失败行为"],
        rows: [
          ["static_cast", "编译期", "上行转换、数值转换", "不检查，错误的向下转换是 UB"],
          ["dynamic_cast", "运行期", "安全的向下/交叉转换", "指针得 nullptr，引用抛 bad_cast"],
          ["const_cast", "编译期", "增删 const", "修改真正 const 的对象是 UB"],
          ["reinterpret_cast", "无检查", "指针与整数、二进制重解释", "完全由实现定义"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "非虚析构 + delete 基类指针 = 未定义行为",
        text: "通过基类指针 delete 派生类对象，而基类析构函数不是 virtual 时，典型表现是只执行基类析构、派生类持有的资源泄漏，标准上这是未定义行为。编译器不会报错，因为它在编译期只知道基类。规则很简单：只要类可能被多态使用，析构函数就声明 virtual；如果一个类不打算被继承，用 final 明确表达。",
      },
    ],
    deepDive: [
      { type: "h", text: "vtable 的真实布局与 this 调整" },
      {
        type: "p",
        text: "在 Itanium ABI（Linux、macOS、Android 的 C++ 工具链）下，多态对象的 vptr 位于偏移 0，它指向的表依次是 offset-to-top、RTTI 指针和各虚函数槽。覆盖（override）是替换同一个槽位，而不是新增槽位；单继承时派生类的新虚函数追加在基类表之后。多继承时每个基类子对象各有一个 vptr，派生类新增的虚函数追加在第一个基类的表尾，这也是为什么通过第二个基类指针调用派生类新虚函数时，编译器要生成 thunk，先把 this 调整回派生类起始地址。",
      },
      {
        type: "code",
        title: "观察多继承下的指针调整",
        code: `#include <iostream>

struct A { virtual ~A() = default; int a = 1; };
struct B { virtual ~B() = default; int b = 2; };
struct C : A, B { int c = 3; };

int main() {
    C obj;
    A* pa = &obj;
    B* pb = &obj;                    // 指向 B 子对象，地址通常不同
    std::cout << sizeof(A) << ' ' << sizeof(C) << '\\n';
    std::cout << (static_cast<void*>(pa) == static_cast<void*>(pb)) << '\\n';
}`,
      },
      {
        type: "table",
        headers: ["需求", "首选", "次选", "避免"],
        rows: [
          ["运行期多态 + 开放扩展", "虚函数 + 继承", "函数表/回调", "按类型 switch"],
          ["封闭类型集合 + 值语义", "std::variant", "继承 + clone", "void* 加手工标签"],
          ["复用实现", "组合/成员对象", "private 继承", "公有继承"],
          ["接口组合", "纯虚基类", "C++20 concept", "带状态的菱形继承"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "final 是可执行的优化提示",
        text: "final 不只是文档：它让编译器确定调用目标，从而去虚化并内联；配合 -flto 与 PGO，热点路径上的虚调用可以完全消失。反过来，如果在性能敏感代码里看到大量无法去虚化的调用，先问「这里真的需要运行期多态吗」，再考虑把类型集合收窄成 variant 或模板。",
      },
      {
        type: "p",
        text: "dynamic_cast 的成本来自沿继承图比较 type_info，失败路径尤其昂贵；更重要的是它把「类型判断」散布到了调用方，新增一个派生类就要修改所有 switch。用虚函数做双分派、用 variant + std::visit 做穷举访问，通常比 dynamic_cast 加 if 链更可维护。RTTI 被关闭时，替代方案是给基类加一个返回 enum class 的虚函数，或者用 CRTP 在编译期记录类型。",
      },
    ],
    quiz: [
      {
        q: "基类指针 b 指向派生类对象，b->take(5) 是虚函数且基类声明 take(int level = 2)。实参 5 覆盖默认值，实际使用的默认参数来自哪里？",
        options: ["派生类声明的默认值", "基类声明的默认值", "编译错误", "运行期按动态类型选择"],
        answer: 1,
        explanation: "默认参数是静态绑定的，取声明类型（基类）中的值；只有函数体是动态派发的。这是「虚函数 + 默认参数」最经典的陷阱。",
      },
      {
        q: "通过 Base* 删除 Derived 对象，而 Base 的析构函数不是 virtual，会发生什么？",
        options: ["正常调用 Derived 析构", "编译错误", "只调用 Base 析构，属于未定义行为", "自动改为调用 Derived 析构"],
        answer: 2,
        explanation: "编译器只知道 Base，非虚析构不会派发到 Derived；标准上这是未定义行为，常见后果是 Derived 的资源泄漏。",
      },
    ],
    interview: [
      {
        q: "为什么虚函数调用可能比普通函数慢？这些开销什么时候能消除？",
        a: "调用需要先读 vptr、再读表项、最后间接跳转，通常多一到两次访存，并且阻止内联；但预测良好的间接跳转在现代 CPU 上代价很低。final、LTO、PGO 与去虚化可以让调用目标在编译期确定，从而恢复内联。更值得关注的是对象里多出的 vptr：它让类型不再是平凡可复制的，影响序列化、缓存局部性和跨语言边界。",
      },
      {
        q: "多重继承下，把 Derived* 转成第二个基类指针时地址为什么会变？虚函数调用怎么找回正确的 this？",
        a: "第二个基类子对象在派生类对象内有非零偏移，static_cast 会做指针调整。通过该指针调用虚函数时，编译器生成的 thunk 会先把 this 减回派生类起始地址，再进入真正的函数体；虚继承下偏移不固定，需要经虚基表间接取得，所以开销更大。",
      },
    ],
    exercise: {
      title: "多态工资单",
      brief:
        "用抽象基类 Employee 统一处理两类员工：固定月薪与按时计酬。超过 160 小时的部分按 1.5 倍支付，最后输出总支出与薪资最高者。",
      requirements: [
        "Employee 提供纯虚 pay()、虚析构与 name() 访问器",
        "Salaried 与 Hourly 公有继承 Employee，并用 override 标注",
        "Hourly 前 160 小时按原价，超出部分按 1.5 倍计算",
        "main 用 vector<unique_ptr<Employee>> 存储并以基类接口调用",
        "每人输出 name 与两位小数的 pay，最后输出 total 与 top（并列取先出现者）",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <memory>
#include <string>
#include <vector>

class Employee {
public:
    explicit Employee(std::string name) : name_(std::move(name)) {}
    virtual ~Employee() = default;
    const std::string& name() const { return name_; }

    // TODO: 纯虚函数 pay
    virtual double pay() const { return 0.0; }

private:
    std::string name_;
};

class Salaried : public Employee {
public:
    Salaried(std::string name, double base)
        : Employee(std::move(name)), base_(base) {}
    // TODO: override pay
private:
    double base_;
};

class Hourly : public Employee {
public:
    Hourly(std::string name, double hours, double rate)
        : Employee(std::move(name)), hours_(hours), rate_(rate) {}
    // TODO: override pay，处理 160 小时以上的加班
private:
    double hours_;
    double rate_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::unique_ptr<Employee>> staff;
    for (int i = 0; i < n; ++i) {
        std::string name;
        char kind = 0;
        std::cin >> name >> kind;
        if (kind == 'S') {
            double base = 0.0;
            std::cin >> base;
            staff.push_back(std::make_unique<Salaried>(name, base));
        } else {
            double hours = 0.0, rate = 0.0;
            std::cin >> hours >> rate;
            staff.push_back(std::make_unique<Hourly>(name, hours, rate));
        }
    }

    // TODO: 输出每人工资、total 与 top

    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

class Employee {
public:
    explicit Employee(std::string name) : name_(std::move(name)) {}
    virtual ~Employee() = default;
    const std::string& name() const { return name_; }
    virtual double pay() const = 0;

private:
    std::string name_;
};

class Salaried : public Employee {
public:
    Salaried(std::string name, double base)
        : Employee(std::move(name)), base_(base) {}
    double pay() const override { return base_; }

private:
    double base_;
};

class Hourly : public Employee {
public:
    Hourly(std::string name, double hours, double rate)
        : Employee(std::move(name)), hours_(hours), rate_(rate) {}
    double pay() const override {
        const double regular = hours_ <= 160.0 ? hours_ : 160.0;
        const double overtime = hours_ > 160.0 ? hours_ - 160.0 : 0.0;
        return regular * rate_ + overtime * rate_ * 1.5;
    }

private:
    double hours_;
    double rate_;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::unique_ptr<Employee>> staff;
    staff.reserve(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        std::string name;
        char kind = 0;
        std::cin >> name >> kind;
        if (kind == 'S') {
            double base = 0.0;
            std::cin >> base;
            staff.push_back(std::make_unique<Salaried>(name, base));
        } else {
            double hours = 0.0, rate = 0.0;
            std::cin >> hours >> rate;
            staff.push_back(std::make_unique<Hourly>(name, hours, rate));
        }
    }

    double total = 0.0;
    const Employee* top = nullptr;
    for (const auto& employee : staff) {
        std::cout << employee->name() << ' ' << std::fixed << std::setprecision(2)
                  << employee->pay() << '\\n';
        total += employee->pay();
        if (top == nullptr || employee->pay() > top->pay()) top = employee.get();
    }

    std::cout << "total: " << std::fixed << std::setprecision(2) << total << '\\n';
    std::cout << "top: " << (top != nullptr ? top->name() : std::string("-")) << '\\n';
    return 0;
}`,
      hint: "把加班拆成 regular 与 overtime 两段计算，160 小时整不触发加班。top 用 const Employee* 记录，比较用严格大于即可实现「并列取先出现者」。",
      success: "你让同一段循环代码对两种员工都成立，这就是多态的价值。也请记住：如果基类析构忘了 virtual，这段代码在 staff 析构时就会泄漏。",
      tests: [
        {
          name: "两类员工混合",
          stdin: "3\nAlice S 5000\nBob H 180 20\nCara H 100 30\n",
          expected: "Alice 5000.00\nBob 3800.00\nCara 3000.00\ntotal: 11800.00\ntop: Alice\n",
        },
        {
          name: "单人月薪",
          stdin: "1\nSolo S 1234.5\n",
          expected: "Solo 1234.50\ntotal: 1234.50\ntop: Solo\n",
        },
        {
          name: "加班边界 160 与 161",
          stdin: "2\nOtis H 161 10\nPia H 160 10\n",
          expected: "Otis 1615.00\nPia 1600.00\ntotal: 3215.00\ntop: Otis\n",
        },
      ],
    },
  }
,
  {
    id: "operator-overloading",
    trackId: "modern",
    order: 0,
    chapter: "M03 / 运算符重载",
    title: "运算符重载、转换与比较",
    subtitle: "让自定义类型像内建类型一样自然，同时不制造隐式惊喜。",
    difficulty: 3,
    minutes: 40,
    tags: ["operator", "explicit", "spaceship", "fraction"],
    objectives: [
      "区分必须写成成员、必须写成非成员的运算符，并给出理由",
      "正确实现复合赋值、二元运算与流运算符的返回值",
      "用 explicit 控制用户定义转换，避免重载二义性",
      "用 C++20 的 <=> 一次性获得全套比较",
    ],
    concepts: [
      {
        type: "p",
        text: "运算符重载本质上是函数重载：a + b 会被翻译成 operator+(a, b)，然后走完全相同的重载决议。可重载的运算符有明确清单，而 ::、.、.*、?:、sizeof、alignof、typeid 不能重载。判断一个运算符该不该重载，标准不是「能不能写」，而是「语义是否与内建版本一致」：重载 + 却让它修改操作数，或者重载 == 却让它做近似比较，都会让阅读代码的人产生错误预期。C++ 允许你给自定义类型定义新含义，但不允许改变运算符的优先级、结合性与操作数个数。",
      },
      {
        type: "p",
        text: "成员与非成员的分工有清晰的规则：=、[]、()、-> 必须是成员，因为语言要求它们绑定到对象；复合赋值（+=、-=）通常写成成员并返回 *this 的引用；对称的二元运算符（+、-、==、<）通常写成非成员，这样左右操作数都能参与隐式转换——如果 + 是成员，Fraction(1,2) + 1 可以，1 + Fraction(1,2) 就不行。流运算符必须是非成员，因为左操作数是 std::ostream，你无法给它添加成员函数。把非成员声明成类内的 hidden friend，既能访问私有成员，又不会污染命名空间，是标准库最常用的写法。",
      },
      {
        type: "code",
        title: "Fraction：复合赋值 + 非成员二元运算",
        code: `#include <numeric>
#include <ostream>

class Fraction {
public:
    Fraction(int num, int den) : num_(num), den_(den) { normalize(); }

    Fraction& operator+=(const Fraction& rhs) {
        num_ = num_ * rhs.den_ + rhs.num_ * den_;
        den_ *= rhs.den_;
        normalize();
        return *this;                       // 支持 a += b += c
    }

    friend Fraction operator+(Fraction lhs, const Fraction& rhs) {
        lhs += rhs;                         // 逻辑只写一份
        return lhs;
    }

    friend bool operator==(const Fraction& a, const Fraction& b) {
        return a.num_ == b.num_ && a.den_ == b.den_;   // 已约分，可直接比
    }

    friend std::ostream& operator<<(std::ostream& os, const Fraction& f) {
        return os << f.num_ << '/' << f.den_;
    }

private:
    void normalize();
    int num_;
    int den_;
};`,
      },
      {
        type: "h",
        text: "转换运算符与 explicit",
      },
      {
        type: "p",
        text: "转换构造函数（例如 Fraction(int)）和转换运算符（operator int()）合起来构成用户定义转换。一次隐式转换序列里最多只能有一次用户定义转换，所以 Fraction 不会自动变成 double 再变成 int，这是很多「为什么这里不编译」的根源。explicit 修饰转换构造函数或转换运算符后，只允许直接初始化与显式转换（static_cast），不会让该类型悄悄进入重载决议。operator bool 几乎总要写成 explicit：否则流对象会被隐式转成 int 参与算术，或者与别的重载产生二义性。注意 explicit operator bool 在 if、while、! 这样的语境里仍然可用，这种「语境转换」正是它设计的初衷。",
      },
      {
        type: "code",
        title: "安全的布尔转换",
        code: `class Flag {
public:
    explicit Flag(bool on) : on_(on) {}
    explicit operator bool() const noexcept { return on_; }
    bool operator!() const noexcept { return !on_; }

private:
    bool on_;
};

void use(const Flag& f) {
    if (f) { /* 语境转换，允许 explicit operator bool */ }
    const bool b = static_cast<bool>(f);
    // bool c = f;    // 错误：拷贝初始化不允许 explicit 转换
}`,
      },
      {
        type: "h",
        text: "比较运算符与三路比较",
      },
      {
        type: "p",
        text: "C++20 引入三路比较运算符 <=>，返回 std::strong_ordering、std::weak_ordering 或 std::partial_ordering。定义 <=> 之后编译器会自动生成 <、<=、>、>=；定义 == 之后会自动生成 !=。因此一行 auto operator<=>(const T&) const = default; 就能得到全部六个比较，默认实现按成员声明顺序做字典序比较，要求每个成员都可比较。带浮点成员的类默认返回 partial_ordering，因为 NaN 与任何值都不可比——这提醒你，默认生成的比较语义未必是业务想要的。如果只需要相等性，不要顺手写上 <=>；比较能力越强，维护成本越高。三路比较还有一条工程上的好处：比较逻辑集中在一处，新增成员时只需改默认实现或 <=>，不会出现「== 更新了、< 忘了改」这类不一致。反过来说，default 比较的是成员的「值」；如果成员里有指针，比的是地址而不是指向的内容，这种语义几乎从来不是业务想要的，必须手写。",
      },
      {
        type: "code",
        title: "一行获得全套比较",
        code: `#include <compare>

struct Version {
    int major;
    int minor;
    int patch;

    auto operator<=>(const Version&) const = default;   // 生成 < <= > >=
    bool operator==(const Version&) const = default;    // 生成 !=
};

bool newer(const Version& a, const Version& b) {
    return a > b;                                       // 字典序比较
}`,
      },
      {
        type: "table",
        headers: ["运算符", "推荐形式", "返回类型", "说明"],
        rows: [
          ["=、[]、()、->", "成员", "引用 / 指针", "标准要求必须是成员"],
          ["+=、-=、*=、/=", "成员", "T&", "返回 *this 以支持链式调用"],
          ["+、-、*、/", "非成员（常为 hidden friend）", "T（按值）", "左右对称，两侧都能隐式转换"],
          ["==、<=>", "非成员或 = default", "bool / 比较类别", "C++20 可自动生成 != 与 < 等"],
          ["<<、>>", "非成员", "std::ostream& / std::istream&", "左操作数是流对象，无法做成成员"],
          ["++、--", "成员", "T& / T（后置）", "后置版本用 int 哑参数区分"],
        ],
      },
      {
        type: "p",
        text: "流运算符有两个硬性要求：返回流的引用，否则 cout << a << b 无法链式；解析失败时把流置为 failbit，否则 while (cin >> x) 永远不会正确终止。赋值运算符则要同时处理自赋值、释放旧资源、拷贝新资源，并尽量提供强异常保证。copy-and-swap 是最省心的实现：参数按值传递（拷贝在进入函数时完成），函数体内只做不抛异常的 swap，任何一步失败都不会破坏原对象。这也是三/五法则的实践落点——要么一个特殊成员都不写，要么把拷贝、移动、析构、赋值成对写全。顺带一提，operator>> 在失败时只负责置位状态，不应吞掉异常或直接退出程序；错误处理留给调用方，流才能被复用到下一次输入。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要重载 &&、|| 和逗号",
        text: "重载 && 与 || 会失去短路求值，两个操作数都会被求值；重载逗号会失去从左到右的求值顺序。调用方默认语言内建语义，这种改变是隐形的灾难。operator& 也要谨慎：一旦重载，取地址就得写 std::addressof。另一个常见违规是往 std 命名空间里添加运算符或特化，那属于未定义行为。",
      },
    ],
    deepDive: [
      { type: "h", text: "返回类型由值类别决定" },
      {
        type: "p",
        text: "运算符的返回类型应当由语义决定：+ 返回新值（按值），+= 返回 T&（左值引用，指向 *this），[] 返回元素引用（const 版本返回 const 引用），operator-> 返回指针，前置 ++ 返回 T&，后置 ++ 返回旧值的副本。返回局部变量的引用、返回 *this 的副本都是常见错误。还有一个细节：operator= 必须返回 T& 并支持自赋值，否则 a = b = c 以及标准容器的赋值语义都会出问题。C++ 允许运算符返回任意类型，但滥用（例如让 operator== 返回自定义代理对象）会让调试变得极其困难。",
      },
      {
        type: "code",
        title: "copy-and-swap：赋值运算符的省心写法",
        code: `#include <algorithm>
#include <cstddef>
#include <utility>

class Buffer {
public:
    explicit Buffer(std::size_t n) : size_(n), data_(n ? new int[n] : nullptr) {}
    ~Buffer() { delete[] data_; }

    Buffer(const Buffer& other)
        : size_(other.size_), data_(other.size_ ? new int[other.size_] : nullptr) {
        if (size_) std::copy(other.data_, other.data_ + size_, data_);
    }

    Buffer& operator=(Buffer other) {   // 按值传参：拷贝发生在进入函数时
        swap(other);                    // 交换不抛异常
        return *this;
    }

    void swap(Buffer& other) noexcept {
        std::swap(size_, other.size_);
        std::swap(data_, other.data_);
    }

private:
    std::size_t size_ = 0;
    int* data_ = nullptr;
};`,
      },
      {
        type: "table",
        headers: ["常见写法", "问题", "修正"],
        rows: [
          ["operator+ 返回 const Fraction&", "引用绑定到局部对象，悬垂", "按值返回"],
          ["operator< 只比较部分字段", "与 == 语义不一致，排序结果混乱", "让 == 与 < 由同一组键生成"],
          ["operator int() 不加 explicit", "意外隐式转换，重载二义", "改成 explicit operator int()"],
          ["operator<< 返回 void", "无法链式输出", "返回 std::ostream&"],
          ["成员 operator== 未加 const", "const 对象无法比较", "加 const 或写成非成员"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "hidden friend 与 ADL",
        text: "hidden friend 只能通过 ADL 找到：表达式 a + b 会在 a、b 所属命名空间中查找 operator+，所以定义在类内的 friend 能被找到；但 ::operator+(a, b) 这样的限定调用找不到它。泛型代码里 using std::swap; swap(a, b); 的写法正是依赖 ADL 找到用户自定义的 swap，这也是该模式在标准库中大量存在的原因。",
      },
      {
        type: "p",
        text: "C++20 的重写规则值得一提：a != b 找不到 operator!= 时，编译器尝试 !(a == b)；a < b 找不到时，尝试 (a <=> b) < 0，并且允许把操作数反过来（b <=> a > 0 对应 a < b）。这让只写 == 与 <=> 的类自动获得全套比较。但反向候选也可能带来意外：如果只定义了 operator==(int)，a == 0 与 0 == a 都会被考虑，重载决议可能选出你没想到的版本。写库代码时，最好让运算符的参数类型精确匹配，避免依赖这些隐式重写。",
      },
    ],
    quiz: [
      {
        q: "为什么 operator<< 通常实现为非成员函数？",
        options: [
          "成员函数无法访问私有成员",
          "左操作数是 std::ostream，无法为它添加成员函数",
          "非成员函数性能更好",
          "标准规定它必须是非成员",
        ],
        answer: 1,
        explanation: "成员运算符的隐含左操作数是当前类对象；而输出时左操作数是流对象。把 operator<< 写成非成员（常为 hidden friend）才能匹配 cout << x 的形式。",
      },
      {
        q: "在 C++20 中，类只定义了 bool operator==(const T&) const，表达式 a != b 会怎样？",
        options: [
          "自动通过 !(a == b) 可用",
          "必须显式定义 operator!=",
          "编译错误",
          "退化为比较对象地址",
        ],
        answer: 0,
        explanation: "C++20 会把 a != b 重写为 !(a == b)（rewritten candidate），因此只定义 == 就能得到 !=。",
      },
    ],
    interview: [
      {
        q: "为什么复合赋值要返回 T&，而二元运算符要按值返回？",
        a: "复合赋值修改的是左操作数本身，返回 *this 的引用既符合内建语义，又支持 a += b += c 这样的链式写法，且不产生额外拷贝。二元运算符产生的是新值，必须按值返回；如果返回引用，要么绑定到局部对象造成悬垂，要么返回某个操作数的引用，导致 a + b = c 这种荒谬写法能通过编译。",
      },
      {
        q: "隐式转换在运算符重载里会带来哪些坑？explicit 如何缓解？",
        a: "隐式转换会让一个运算符的候选集合意外扩大，产生二义性或选错重载；例如同时有 operator+(Fraction) 与 operator+(double)，字面量 1.0 可能走标准转换而不是你期望的路径。把转换构造函数和转换运算符标成 explicit，可以把这些路径从隐式转换序列中删除，让错误在编译期暴露。代价是调用方必须显式构造或 static_cast，接口变得更啰嗦但更可预测。",
      },
    ],
    exercise: {
      title: "分数运算器",
      brief:
        "实现 Fraction，支持 +、-、*、/ 与流输入输出。结果必须约分、分母恒为正；除以零时该行输出 undefined 并继续处理后续表达式。",
      requirements: [
        "构造函数负责约分，并把分母符号统一到分子",
        "operator+= 等复合赋值返回 Fraction&，二元运算符复用它们",
        "operator<< 输出 num/den，operator>> 读取 num/den 形式",
        "main 按 a/b op c/d = result 的格式输出，除零输出 undefined",
        "结果中 0 统一写成 0/1，负号只出现在分子上",
      ],
      starter: `#include <iostream>
#include <numeric>

class Fraction {
public:
    Fraction(int num = 0, int den = 1) : num_(num), den_(den) {
        // TODO: 约分并规范化符号
    }

    bool is_zero() const { return num_ == 0; }

    // TODO: 实现 += -= *= /=
    Fraction& operator+=(const Fraction& rhs) {
        return *this;
    }

    // TODO: 实现非成员的 + - * / 与 ==

    friend std::ostream& operator<<(std::ostream& os, const Fraction& f) {
        return os << f.num_ << '/' << f.den_;
    }

    friend std::istream& operator>>(std::istream& is, Fraction& f) {
        int num = 0, den = 1;
        char slash = 0;
        if (is >> num >> slash >> den && slash == '/') {
            f = Fraction(num, den);
        } else {
            is.setstate(std::ios::failbit);
        }
        return is;
    }

private:
    void normalize() {
        // TODO: 处理负分母、用 std::gcd 约分、0 统一为 0/1
    }

    int num_ = 0;
    int den_ = 1;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    for (int i = 0; i < n; ++i) {
        Fraction a, b;
        char op = 0;
        std::cin >> a >> op >> b;

        std::cout << a << ' ' << op << ' ' << b << " = ";
        // TODO: 根据 op 分派，除数为零时输出 undefined

        std::cout << '\\n';
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <numeric>

class Fraction {
public:
    Fraction(int num = 0, int den = 1) : num_(num), den_(den) { normalize(); }

    bool is_zero() const { return num_ == 0; }

    Fraction& operator+=(const Fraction& rhs) {
        num_ = num_ * rhs.den_ + rhs.num_ * den_;
        den_ *= rhs.den_;
        normalize();
        return *this;
    }

    Fraction& operator-=(const Fraction& rhs) {
        num_ = num_ * rhs.den_ - rhs.num_ * den_;
        den_ *= rhs.den_;
        normalize();
        return *this;
    }

    Fraction& operator*=(const Fraction& rhs) {
        num_ *= rhs.num_;
        den_ *= rhs.den_;
        normalize();
        return *this;
    }

    Fraction& operator/=(const Fraction& rhs) {
        num_ *= rhs.den_;
        den_ *= rhs.num_;
        normalize();
        return *this;
    }

    friend Fraction operator+(Fraction lhs, const Fraction& rhs) {
        lhs += rhs;
        return lhs;
    }

    friend Fraction operator-(Fraction lhs, const Fraction& rhs) {
        lhs -= rhs;
        return lhs;
    }

    friend Fraction operator*(Fraction lhs, const Fraction& rhs) {
        lhs *= rhs;
        return lhs;
    }

    friend Fraction operator/(Fraction lhs, const Fraction& rhs) {
        lhs /= rhs;
        return lhs;
    }

    friend bool operator==(const Fraction& a, const Fraction& b) {
        return a.num_ == b.num_ && a.den_ == b.den_;
    }

    friend std::ostream& operator<<(std::ostream& os, const Fraction& f) {
        return os << f.num_ << '/' << f.den_;
    }

    friend std::istream& operator>>(std::istream& is, Fraction& f) {
        int num = 0, den = 1;
        char slash = 0;
        if (is >> num >> slash >> den && slash == '/') {
            f = Fraction(num, den);
        } else {
            is.setstate(std::ios::failbit);
        }
        return is;
    }

private:
    void normalize() {
        if (den_ < 0) {
            num_ = -num_;
            den_ = -den_;
        }
        const int abs_num = num_ < 0 ? -num_ : num_;
        const int g = std::gcd(abs_num, den_);
        if (g > 1) {
            num_ /= g;
            den_ /= g;
        }
        if (num_ == 0) den_ = 1;
    }

    int num_ = 0;
    int den_ = 1;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    for (int i = 0; i < n; ++i) {
        Fraction a, b;
        char op = 0;
        std::cin >> a >> op >> b;

        std::cout << a << ' ' << op << ' ' << b << " = ";
        switch (op) {
            case '+': std::cout << (a + b); break;
            case '-': std::cout << (a - b); break;
            case '*': std::cout << (a * b); break;
            case '/':
                if (b.is_zero()) {
                    std::cout << "undefined";
                } else {
                    std::cout << (a / b);
                }
                break;
            default: std::cout << "invalid"; break;
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "约分时先处理负分母，再用 std::gcd(绝对值分子, 分母)。四则运算都可以归约到对应的复合赋值，main 里只做一次分派。",
      success: "你写出了一组语义与内建类型一致的运算符。注意 a + b 按值返回、+= 返回引用，这两个选择决定了链式表达式是否安全。",
      tests: [
        {
          name: "加减乘与约分",
          stdin: "3\n1/2 + 1/3\n2/4 - 3/6\n-1/2 * 4/6\n",
          expected: "1/2 + 1/3 = 5/6\n1/2 - 1/2 = 0/1\n-1/2 * 2/3 = -1/3\n",
        },
        {
          name: "除零后继续处理",
          stdin: "2\n1/2 / 0/5\n3/4 / 1/2\n",
          expected: "1/2 / 0/1 = undefined\n3/4 / 1/2 = 3/2\n",
        },
        {
          name: "异号相加",
          stdin: "1\n-3/4 + 5/6\n",
          expected: "-3/4 + 5/6 = 1/12\n",
        },
      ],
    },
  }
,
  {
    id: "exceptions",
    trackId: "modern",
    order: 0,
    chapter: "M04 / 异常与错误处理",
    title: "异常、栈展开与异常安全",
    subtitle: "错误路径和正常路径一样需要设计：资源要释放，状态要可解释。",
    difficulty: 3,
    minutes: 45,
    tags: ["exception", "noexcept", "RAII", "异常安全", "variant"],
    objectives: [
      "说清 throw、栈展开与 catch 匹配的完整过程",
      "用 RAII 保证异常路径上的资源释放",
      "理解 noexcept 对移动语义与容器行为的影响",
      "在异常、optional、variant 与 expected 之间做出有理由的选择",
    ],
    concepts: [
      {
        type: "p",
        text: "异常是一种跨函数边界的错误传播机制。throw 表达式会构造一个异常对象，然后开始栈展开；catch 按类型匹配，匹配成功才进入处理块。与返回错误码相比，异常的优点是错误无法被静默忽略，调用方也不必在每个调用点写检查；代价是控制流不直观、二进制体积变大，以及在某些平台（-fno-exceptions、部分嵌入式工具链）根本不可用。工程上常见的分工是：异常用于「本层无法处理、必须向上报告」的错误；错误码或 expected 用于「调用方就近可以恢复」的预期失败。把这条边界想清楚，比争论「异常好不好」有用得多。",
      },
      {
        type: "code",
        title: "自定义异常层次",
        code: `#include <stdexcept>
#include <string>
#include <utility>

class ParseError : public std::runtime_error {
public:
    ParseError(std::string message, int line)
        : std::runtime_error(std::move(message)), line_(line) {}

    int line() const noexcept { return line_; }

private:
    int line_;
};

void parse(const std::string& text) {
    if (text.empty()) throw ParseError("empty input", 0);
}

int main() {
    try {
        parse("");
    } catch (const ParseError& e) {          // 先派生、后基类
        (void)e.line();
    } catch (const std::exception& e) {
        (void)e.what();
    }
}`,
      },
      {
        type: "h",
        text: "栈展开与析构",
      },
      {
        type: "p",
        text: "栈展开会按构造的逆序销毁从 throw 点到 catch 点之间所有已构造的自动对象，包括局部变量、临时对象和已完成的成员子对象。所以析构函数是异常路径上最后的清理机会；反过来说，析构函数默认是 noexcept，一旦在展开过程中再次抛出异常，程序会直接 std::terminate——这就是「析构函数不要抛异常」的硬性原因，而不是风格建议。构造函数抛出异常时，对象本身没有构造完成，它的析构函数不会执行，但已经构造完成的成员和基类子对象会按逆序析构。因此资源应该由成员对象持有，而不是在构造函数体里用裸指针手工管理再指望析构函数兜底。",
      },
      {
        type: "code",
        title: "展开时析构仍然执行",
        code: `#include <iostream>
#include <stdexcept>

class Guard {
public:
    explicit Guard(const char* name) : name_(name) {
        std::cout << "enter " << name_ << '\\n';
    }
    ~Guard() { std::cout << "leave " << name_ << '\\n'; }

    Guard(const Guard&) = delete;
    Guard& operator=(const Guard&) = delete;

private:
    const char* name_;
};

void work() {
    Guard inner("work");
    throw std::runtime_error("boom");     // inner 仍会被析构
}

int main() {
    try {
        Guard outer("main");
        work();
    } catch (const std::exception& e) {
        std::cout << "caught: " << e.what() << '\\n';
    }
}`,
      },
      {
        type: "h",
        text: "noexcept 是契约，不是优化开关",
      },
      {
        type: "p",
        text: "noexcept 是函数接口的一部分，它承诺「异常不会从这个函数逃逸」。违反承诺不会抛出异常，而是直接调用 std::terminate；所以在 noexcept 函数里调用可能抛出的函数要格外小心。它对标准库的行为有直接影响：vector 扩容时用 std::move_if_noexcept 决定搬移还是拷贝——如果移动构造可能抛异常而拷贝构造存在且不抛，容器会选择拷贝，以保证扩容失败时原容器保持不变（强异常保证）。所以自定义类型的移动构造应当标 noexcept，否则你的类型放进 vector 后会悄悄退化成拷贝。noexcept(expr) 运算符能在编译期判断某个表达式是否声明为不抛异常，常用于条件 noexcept 转发。",
      },
      {
        type: "h",
        text: "异常安全的三级保证",
      },
      {
        type: "p",
        text: "异常安全有三个等级：基本保证承诺不泄漏资源、不破坏不变量；强保证承诺操作要么成功、要么保持原状；nothrow 保证承诺绝不抛出。基本保证是底线，任何失败都不能让对象进入不可解释的状态；强保证常用于容器插入、赋值这类「要么全做要么不做」的操作；nothrow 保证用于析构、swap、移动这类被其它操作依赖的基石。copy-and-swap 是获得强保证的经典手法：先在一个临时对象上完成可能失败的工作，再用不抛异常的 swap 一次性替换。被问「你的代码异常安全吗」时，先反问「你要求哪一级保证」，再谈实现手段。",
      },
      {
        type: "table",
        headers: ["保证级别", "承诺", "典型手段", "适用场景"],
        rows: [
          ["不抛异常（nothrow）", "绝不抛出", "析构、swap、移动构造", "被其它操作依赖的基石"],
          ["强保证", "成功或保持原状", "copy-and-swap、先分配后修改", "赋值、容器插入"],
          ["基本保证", "不泄漏、不变量不破", "RAII、局部临时对象", "大多数业务操作"],
          ["无保证", "可能泄漏或状态损坏", "裸 new、手工加锁", "应该被消灭的代码"],
        ],
      },
      {
        type: "p",
        text: "std::optional<T> 表达「可能有值，也可能没有」，适合查找失败、配置项缺省这类没有错误信息的场景；std::variant<A, B, C> 表达「若干类型之一」，配合 std::visit 可以穷举处理，编译器保证不漏分支；C++23 的 std::expected<T, E> 表达「要么是值，要么是错误」，把错误码放进类型系统，调用方无法忽略。选择标准是：错误是否罕见且本层无法处理（用异常）、是否可预期且就近恢复（用 expected/optional）、是否是「多种正常结果之一」（用 variant）。异常不是控制流，别用它表达「没找到」这种高频且正常的结局。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "异常不能穿过语言与模块边界",
        text: "析构函数默认 noexcept，展开过程中再抛异常会直接 terminate；因此析构里只能做不抛异常的操作，必须调用的可能失败的操作要吞掉错误或记日志。同理，被 noexcept 标记的函数、extern \"C\" 边界、JNI 调用边界都不允许异常穿过：对方栈帧没有 C++ 的展开信息，异常逃逸是未定义行为。在边界处捕获所有异常并转换成错误码，是工程上的标准做法。",
      },
    ],
    deepDive: [
      { type: "h", text: "异常对象的生命周期与捕获方式" },
      {
        type: "p",
        text: "throw 的表达式会初始化一个由运行时管理的异常对象，位置通常在专用的异常存储区。局部对象在栈展开前已经被复制或移动进去，所以 catch 里看到的是副本，原始局部对象随后被销毁。catch 按值捕获会再拷贝一次，并发生切片；按 const 引用捕获既避免拷贝，也保留动态类型。重新抛出用不带操作数的 throw;，它抛出当前正在处理的异常对象、保留原始类型；写 throw e; 则会复制 e，同样可能切片。异常对象在最后一个处理它的 catch 结束后销毁，因此不要保存指向它的指针。",
      },
      {
        type: "code",
        title: "按引用捕获，rethrow 用 throw;",
        code: `struct Base { virtual ~Base() = default; };
struct Derived : Base { int code = 42; };

void fail() {
    Derived d;
    throw d;                      // 异常对象是 Derived 的副本
}

int main() {
    try {
        fail();
    } catch (const Derived& e) {
        throw;                    // 原样重新抛出，仍保留 Derived 类型
    } catch (const Base& e) {
        // 引用捕获：不切片，dynamic_cast 仍能看到 Derived
        (void)dynamic_cast<const Derived*>(&e);
    } catch (...) {
        // 兜底必须放最后
    }
}`,
      },
      {
        type: "table",
        headers: ["catch 写法", "匹配规则", "风险"],
        rows: [
          ["catch (const Derived&)", "精确匹配或到基类的引用绑定", "推荐写法"],
          ["catch (const Base&)", "可捕获所有派生异常", "必须放在派生 catch 之后"],
          ["catch (Base)", "按值拷贝并切片", "动态类型与附加字段丢失"],
          ["catch (...)", "捕获一切", "必须最后，且拿不到任何信息"],
          ["catch (std::exception&)", "标准异常基类", "会漏掉非 std 派生的异常"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "零成本异常到底零在哪",
        text: "在不抛异常的路径上，主流实现不产生任何额外指令，代价被移到可执行文件的异常表（LSDA / .gcc_except_table）和二进制体积里；抛出时才查表、调用运行时、逐帧展开。所以异常的性能问题是「抛出很贵（微秒级）」，而不是「try 很贵」。这解释了为什么异常不适合做高频控制流，也解释了为什么 -fno-exceptions 能显著减小嵌入式产物。",
      },
      {
        type: "p",
        text: "跨模块抛异常要求两端使用兼容的运行时与 ABI（同一套 libc++ 或 libstdc++、同样的异常模型）；跨语言（JNI、C 回调）则完全不允许异常穿过，因为对方栈帧没有展开信息。工程做法是在边界函数里 catch (...) 并转换成错误码或日志。反过来，如果你的库要暴露 C 接口，头文件里就不该出现可能抛出的 C++ 类型，接口契约要写明「本函数不抛异常」。异常规范不是装饰性的注释，它决定了调用方能否安全地在边界上做优化。",
      },
    ],
    quiz: [
      {
        q: "catch (std::exception e) 按值捕获派生异常，最主要的问题是什么？",
        options: ["编译错误", "发生切片，派生类的附加信息丢失", "会导致内存泄漏", "无法调用 what()"],
        answer: 1,
        explanation: "按值捕获会拷贝一份 std::exception，派生类部分被切掉，动态类型与附加字段都丢失；应写成 catch (const std::exception& e)。",
      },
      {
        q: "为什么标准库倾向于要求移动构造函数是 noexcept？",
        options: [
          "noexcept 的移动一定更快",
          "vector 扩容时据此选择移动，从而维持强异常保证",
          "标准强制所有移动构造必须 noexcept",
          "为了减少内存分配次数",
        ],
        answer: 1,
        explanation: "扩容用 move_if_noexcept 决策：移动可能抛且拷贝可用时，容器会改为拷贝，避免搬移失败导致原容器被破坏。移动构造标 noexcept 才能让扩容真正走移动。",
      },
    ],
    interview: [
      {
        q: "从 throw 到进入 catch，运行时具体做了什么？",
        a: "先分配并初始化异常对象，随后进入两阶段展开：第一阶段从抛出点沿调用栈搜索能匹配的 handler，依赖编译器生成的异常表；找到后第二阶段回到抛出点，逐帧销毁自动对象并执行清理，最后跳转到 handler。若一直找不到匹配，调用 std::terminate。异常表的存在解释了「不抛时零开销、抛出时昂贵」这一性能特征。",
      },
      {
        q: "什么情况下你会用 expected 或 optional 而不是异常？",
        a: "当失败是预期内、高频、调用方就近能处理时，例如解析用户输入、缓存未命中、可选配置缺失。把错误放进返回类型让签名自解释，也避免异常表体积与抛出成本。异常更适合构造函数失败、资源获取失败，以及跨多层调用无法就地处理的错误——构造函数没有返回值可用，这正是异常不可替代的场景。",
      },
    ],
    exercise: {
      title: "用异常统计非法整数",
      brief:
        "逐词解析一行输入，把每个 token 转成 int。非法格式与溢出都要以异常形式报告，在循环里捕获并统计，最后输出有效个数、非法个数、总和与第一个非法 token。",
      requirements: [
        "用 std::getline 读入整行，再用 istringstream 按空白切分",
        "parse_int 用 std::stoi 并检查 pos，拒绝带尾随字符的 token",
        "溢出交给 std::out_of_range，不要在 parse_int 内部吞掉",
        "main 在循环中按 const std::exception& 捕获并统计",
        "没有非法 token 时输出 first invalid: none",
      ],
      starter: `#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>

int parse_int(const std::string& token) {
    std::size_t pos = 0;
    const int value = std::stoi(token, &pos);
    // TODO: 检查是否消费了整个 token，否则抛出 std::invalid_argument
    (void)pos;
    return value;
}

int main() {
    std::string line;
    std::getline(std::cin, line);

    std::istringstream input(line);
    std::string token;

    int valid = 0;
    int invalid = 0;
    long long sum = 0;
    std::string first_invalid;
    bool has_invalid = false;

    while (input >> token) {
        // TODO: 调用 parse_int 并用 try/catch 统计
    }

    std::cout << "valid: " << valid << '\\n';
    std::cout << "invalid: " << invalid << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "first invalid: " << (has_invalid ? first_invalid : "none") << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>

int parse_int(const std::string& token) {
    std::size_t pos = 0;
    const int value = std::stoi(token, &pos);
    if (pos != token.size()) {
        throw std::invalid_argument("trailing characters: " + token);
    }
    return value;
}

int main() {
    std::string line;
    std::getline(std::cin, line);

    std::istringstream input(line);
    std::string token;

    int valid = 0;
    int invalid = 0;
    long long sum = 0;
    std::string first_invalid;
    bool has_invalid = false;

    while (input >> token) {
        try {
            sum += parse_int(token);
            ++valid;
        } catch (const std::exception&) {
            ++invalid;
            if (!has_invalid) {
                first_invalid = token;
                has_invalid = true;
            }
        }
    }

    std::cout << "valid: " << valid << '\\n';
    std::cout << "invalid: " << invalid << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "first invalid: " << (has_invalid ? first_invalid : "none") << '\\n';
    return 0;
}`,
      hint: "std::stoi 的第二个参数会返回解析停下的位置；pos != token.size() 说明还有尾随字符。溢出会抛 std::out_of_range，交给循环里的统一 catch 即可。",
      success: "你把「格式错误」和「溢出」都收敛成同一条异常路径，调用方只写一次处理逻辑。这正是异常在解析器里的典型价值。",
      tests: [
        {
          name: "普通非法 token",
          stdin: "12 7 abc -3\n",
          expected: "valid: 3\ninvalid: 1\nsum: 16\nfirst invalid: abc\n",
        },
        {
          name: "溢出与尾随字符",
          stdin: "2147483648 12x +5 -0\n",
          expected: "valid: 2\ninvalid: 2\nsum: 5\nfirst invalid: 2147483648\n",
        },
        {
          name: "空输入",
          stdin: "",
          expected: "valid: 0\ninvalid: 0\nsum: 0\nfirst invalid: none\n",
        },
      ],
    },
  }
,
  {
    id: "dynamic-memory",
    trackId: "modern",
    order: 0,
    chapter: "M05 / 动态内存",
    title: "new/delete、对齐与对象生命周期",
    subtitle: "分配内存只是开始，真正难的是让每个对象在正确的时间开始和结束生命。",
    difficulty: 3,
    minutes: 45,
    tags: ["new", "delete", "allocator", "placement new", "对齐"],
    objectives: [
      "区分 new 表达式与 operator new 的职责",
      "解释 new[] 的 cookie、placement new 与显式析构",
      "说明 allocator、over-aligned 类型与对齐对性能的影响",
      "识别泄漏、悬垂、double free 并给出 RAII 方案",
    ],
    concepts: [
      {
        type: "p",
        text: "new 表达式做三件事：调用 operator new 分配足够大的原始内存，在这块内存上构造对象，返回类型正确的指针。delete 表达式做两件事：调用析构函数，再调用 operator delete 释放内存。把「分配」和「构造」分开看，是理解 placement new、allocator、对象池和所有内存池实现的基础。operator new 本身只是一个可重载的分配函数，返回 void*，它不知道类型，也不调用构造函数；new 表达式才是语言层面的复合操作。很多面试题问「new 和 malloc 的区别」，标准答案不是「一个构造一个不构造」，而是：new 是表达式，包含分配、构造、类型检查与失败处理；malloc 只是分配字节。",
      },
      {
        type: "code",
        title: "分配与构造是两件事",
        code: `#include <new>

struct Widget {
    int value = 0;
};

void example() {
    Widget* a = new Widget();                  // 分配 + 构造
    delete a;                                  // 析构 + 释放

    void* raw = ::operator new(sizeof(Widget));// 只分配原始内存
    Widget* b = new (raw) Widget();            // placement new：只构造
    b->~Widget();                              // 显式析构
    ::operator delete(raw);                    // 只释放
}`,
      },
      {
        type: "h",
        text: "数组、cookie 与对象生命周期",
      },
      {
        type: "p",
        text: "new T[n] 会为每个元素调用构造函数；delete[] 必须知道元素个数才能逐个析构，因此实现通常会在返回指针前多分配一个字保存 n，delete[] 读取它、调整指针后再释放。这就是 new[] 与 delete 混用、或用 delete 释放非平凡类型数组会崩溃的原因。对可平凡析构的类型，编译器可以省略这份记录，所以「new[] 一定有 cookie」并不成立——它属于实现细节，不能依赖。另一个常被忽视的事实是：数组长度不会随指针传递，函数参数里的 int* 无法知道自己有多少元素，这正是 std::span 存在的理由。顺带一提，new T[0] 返回的指针仍然可以安全地 delete[]，但不能解引用；是否真的分配存储由实现决定，不能依赖它非空。这也是标准库容器要把长度和指针封装在一起的原因——裸指针天生丢失长度信息。",
      },
      {
        type: "code",
        title: "placement new 与显式析构",
        code: `#include <cstddef>
#include <new>

struct Node {
    explicit Node(int v) : value(v) {}
    ~Node() { value = 0; }
    int value;
};

alignas(Node) unsigned char storage[sizeof(Node)];

Node* make_node(int v) {
    return new (storage) Node(v);   // 在指定地址构造，不分配内存
}

void destroy_node(Node* p) {
    p->~Node();                     // 必须显式析构
    // C++20 也可以写 std::destroy_at(p);
}`,
      },
      {
        type: "h",
        text: "allocator、对齐与底层分配",
      },
      {
        type: "p",
        text: "std::allocator<T> 把分配与构造进一步拆开：allocate(n) 只拿内存，构造由 allocator_traits::construct 完成，释放由 deallocate 完成。C++17 起 allocate 返回的存储已按 T 对齐，并引入了 over-aligned 的 new，保证 alignas(64) 的类型通过 new 也能得到正确对齐。C++20 的 allocate_at_least 允许分配器多给一些，减少扩容次数；pmr 系列把分配器变成运行期多态，适合需要在不同内存资源间切换的场景。对 SIMD 与缓存行敏感的内核，对齐不是可有可无的细节：未对齐的访存可能跨越缓存行，在部分指令上甚至直接崩溃。allocator 的另一个价值是把「分配策略」从类型里抽出来：同一个 vector 可以接 std::pmr::monotonic_buffer_resource，在请求级内存池里分配，请求结束一次性释放，避免逐个小对象归还分配器。",
      },
      {
        type: "code",
        title: "over-aligned 类型与对齐释放",
        code: `#include <cstddef>
#include <new>

struct alignas(64) Cell {
    int value;
    // 每个 Cell 独占缓存行，避免相邻对象伪共享
};

int main() {
    Cell* cells = new Cell[4];       // C++17 起保证按 64 字节对齐
    delete[] cells;

    void* raw = ::operator new(sizeof(Cell), std::align_val_t{64});
    ::operator delete(raw, std::align_val_t{64});
}`,
      },
      {
        type: "table",
        headers: ["表达式", "负责分配", "负责构造", "配对释放"],
        rows: [
          ["new T", "operator new", "是", "delete"],
          ["new T[n]", "operator new[]", "是（n 次）", "delete[]"],
          ["new (ptr) T", "不分配", "是", "显式析构"],
          ["::operator new(n)", "是", "否", "::operator delete"],
          ["allocator<T>::allocate(n)", "是", "否", "deallocate"],
          ["std::make_unique<T>(...)", "内部 new", "是", "自动"],
        ],
      },
      {
        type: "p",
        text: "内存泄漏只是资源泄漏的一种：文件描述符、锁、JNI 局部引用、GPU 显存都会泄漏，而且往往比内存更致命。泄漏的根源不是「忘记 delete」，而是「所有权不清晰」：一块资源在多个函数间传递，没人说得清谁负责释放。RAII 把所有权钉在类型上：unique_ptr 独占、shared_ptr 共享、容器持有元素，函数签名一望即知。悬垂与泄漏是相反的错误：前者释放得太早，后者释放得太晚或永不释放；double free 则是释放了两次。工具方面，ASan 抓越界与 use-after-free，LSan 抓泄漏，valgrind 更慢但信息更全。度量时要注意，RSS 不能直接反映泄漏，因为分配器会缓存空闲内存；真正要看的是长时间运行后是否持续增长，以及 LSan 的报告。定位泄漏最有效的手段不是读代码，而是让 ASan/LSan 在 CI 里跑集成测试。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "配对关系不能靠记忆",
        text: "new 用 operator new 分配、delete 用 operator delete 释放；malloc/free 是 C 的分配器，两者混用是未定义行为，因为簿记结构不同。同理，new[] 必须配 delete[]，placement new 构造的对象必须显式析构且不能 delete。把这些配对写成规则甚至用类型封装起来，比反复提醒自己「记得 delete」可靠得多。",
      },
      {
        type: "list",
        items: [
          "new 失败默认抛 std::bad_alloc，可用 new (std::nothrow) 得到 nullptr",
          "自定义 operator new 时要提供匹配的 operator delete，否则析构路径可能走错释放函数",
          "对象池/arena 适合生命周期一致、频繁分配的小对象，但要自己处理对齐与析构",
          "ASan/LSan 应进入 CI，而不是等到线上崩溃才启用",
          "跨语言边界释放内存，必须回到分配它的那一侧",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "operator new 背后发生了什么" },
      {
        type: "p",
        text: "operator new 通常直接转发到 malloc，或者在自定义分配器上做 size class 划分。malloc 会在返回地址前保存元数据（块大小、是否空闲），因此每次分配都有额外开销；tcmalloc、jemalloc、mimalloc 用线程缓存与 size class 降低锁竞争和碎片。理解这一点，才能解释三个常见现象：为什么大量小 new 很慢、为什么对象池有效、为什么反复分配释放会让 RSS 居高不下却看不到泄漏。分配器的选择在 Android NDK 与推理引擎里经常是性能调优的第一站。",
      },
      {
        type: "code",
        title: "类级 operator new/delete",
        code: `#include <cstddef>
#include <iostream>
#include <new>

class Pooled {
public:
    static void* operator new(std::size_t size) {
        std::cout << "allocate " << size << " bytes\\n";
        return ::operator new(size);
    }

    static void operator delete(void* p) noexcept {
        ::operator delete(p);
    }
};

int main() {
    Pooled* p = new Pooled();
    delete p;
}`,
      },
      {
        type: "table",
        headers: ["写法", "失败行为", "适用场景"],
        rows: [
          ["new T", "抛 std::bad_alloc", "默认，配合异常安全"],
          ["new (std::nothrow) T", "返回 nullptr", "不能抛异常的边界"],
          ["::operator new(n)", "抛 std::bad_alloc", "底层分配与自定义分配器"],
          ["malloc(n)", "返回 nullptr", "C 接口"],
          ["set_new_handler", "反复调用 handler，最终抛异常", "内存压力下的降级策略"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "sized delete 与 aligned delete",
        text: "C++14 起编译器可能调用 operator delete(void*, std::size_t)，C++17 起 over-aligned 类型会调用带 std::align_val_t 的版本。自定义分配器时如果只重载了无 size 的版本，链接器会回退到全局版本，导致你的池子被绕过。正确做法是把 new/delete 的各个重载成对提供，或者干脆不要在类级别重载，改用 allocator。",
      },
      {
        type: "p",
        text: "在既有存储上重建对象时，旧指针、旧引用并不会自动指向新对象；C++17 的 std::launder 用来告诉编译器「这个地址上现在是一个新对象」。典型场景是 union 切换活跃成员，以及在带 const 或引用成员的对象上做 placement new。标准还规定：如果新对象类型与旧对象不同，且旧对象有 const 或引用成员，必须经 launder 才能用旧指针访问。这类规则面试出现频率不高，但在实现容器、variant、对象池时绕不开。",
      },
    ],
    quiz: [
      {
        q: "delete[] 为什么通常能知道要调用多少次析构函数？",
        options: [
          "因为数组长度是编译期常量",
          "因为实现通常在数组前保存了元素个数的 cookie",
          "因为每个元素都记录了自身下标",
          "因为 delete[] 会调用一次析构再统一释放",
        ],
        answer: 1,
        explanation: "对非平凡析构类型，new[] 往往在返回地址前多分配一个字保存元素个数，delete[] 读 cookie、调整指针后逐元素析构。这是实现细节，标准不保证。",
      },
      {
        q: "用 placement new 在缓冲区上构造对象后，正确的清理方式是什么？",
        options: [
          "delete 指针",
          "delete[] 指针",
          "显式调用析构函数，缓冲区本身另行释放",
          "不需要清理",
        ],
        answer: 2,
        explanation: "placement new 没有分配内存，所以不能用 delete；必须显式调用析构函数，缓冲区由拥有它的代码负责释放。",
      },
    ],
    interview: [
      {
        q: "new 分配失败时会发生什么？nothrow 版本与 set_new_handler 各适用于什么场景？",
        a: "默认 new 抛 std::bad_alloc；new (std::nothrow) 返回 nullptr，适合异常被禁用的边界。set_new_handler 注册的函数会在每次分配失败时被调用，通常用来释放缓存后重试；如果 handler 返回而内存仍然不足，会再次调用，最终抛 bad_alloc 或返回 nullptr。注意分配失败发生在构造之前，与构造函数抛异常是两条不同的路径。",
      },
      {
        q: "为什么自定义 operator new 时通常也要重载 operator delete？",
        a: "如果构造函数抛异常，编译器会调用与这次 new 匹配的 operator delete 来释放内存；只重载 new 而没重载 delete 时，释放会走全局版本，与你的分配器不匹配，可能崩溃或破坏池结构。C++14 的 sized delete、C++17 的 aligned delete 还要分别考虑，所以更稳妥的做法是用 allocator 而不是类级重载。",
      },
    ],
    exercise: {
      title: "拥有所有权的 IntBuffer",
      brief:
        "实现一个管理动态数组的 IntBuffer，补齐拷贝与移动语义。程序会复制、移动并修改副本，用来验证深拷贝是否真正独立。",
      requirements: [
        "构造函数分配 n 个 int 并置零，n 为 0 时不分配",
        "拷贝构造与拷贝赋值必须深拷贝，赋值要自赋值安全",
        "移动构造与移动赋值标 noexcept，并把源对象置为空",
        "析构释放存储，operator[] 同时提供 const 与非 const 版本",
        "main 中修改副本 b，验证 c 与 d 不受影响",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iostream>
#include <utility>

class IntBuffer {
public:
    explicit IntBuffer(std::size_t n = 0) : size_(n), data_(n ? new int[n]() : nullptr) {}
    ~IntBuffer() { delete[] data_; }

    // TODO: 拷贝构造（深拷贝）
    IntBuffer(const IntBuffer& other) : size_(0), data_(nullptr) {}

    // TODO: 拷贝赋值（自赋值安全）
    IntBuffer& operator=(const IntBuffer& other) { return *this; }

    // TODO: 移动构造（noexcept，源置空）
    IntBuffer(IntBuffer&& other) noexcept : size_(0), data_(nullptr) {}

    // TODO: 移动赋值（noexcept，源置空）
    IntBuffer& operator=(IntBuffer&& other) noexcept { return *this; }

    void swap(IntBuffer& other) noexcept {
        std::swap(size_, other.size_);
        std::swap(data_, other.data_);
    }

    std::size_t size() const noexcept { return size_; }
    const int* data() const noexcept { return data_; }

    int& operator[](std::size_t i) { return data_[i]; }
    const int& operator[](std::size_t i) const { return data_[i]; }

private:
    std::size_t size_ = 0;
    int* data_ = nullptr;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    IntBuffer a(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) std::cin >> a[static_cast<std::size_t>(i)];

    // TODO: 深拷贝 b、修改 b[0]、移动构造 c、拷贝赋值 d，最后输出

    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iostream>
#include <utility>

class IntBuffer {
public:
    explicit IntBuffer(std::size_t n = 0) : size_(n), data_(n ? new int[n]() : nullptr) {}
    ~IntBuffer() { delete[] data_; }

    IntBuffer(const IntBuffer& other)
        : size_(other.size_), data_(other.size_ ? new int[other.size_] : nullptr) {
        if (size_ != 0) std::copy(other.data_, other.data_ + size_, data_);
    }

    IntBuffer& operator=(const IntBuffer& other) {
        if (this == &other) return *this;
        IntBuffer tmp(other);       // copy-and-swap：先复制，再交换
        swap(tmp);
        return *this;
    }

    IntBuffer(IntBuffer&& other) noexcept
        : size_(other.size_), data_(other.data_) {
        other.size_ = 0;
        other.data_ = nullptr;
    }

    IntBuffer& operator=(IntBuffer&& other) noexcept {
        if (this == &other) return *this;
        delete[] data_;
        size_ = other.size_;
        data_ = other.data_;
        other.size_ = 0;
        other.data_ = nullptr;
        return *this;
    }

    void swap(IntBuffer& other) noexcept {
        std::swap(size_, other.size_);
        std::swap(data_, other.data_);
    }

    std::size_t size() const noexcept { return size_; }
    const int* data() const noexcept { return data_; }

    int& operator[](std::size_t i) { return data_[i]; }
    const int& operator[](std::size_t i) const { return data_[i]; }

private:
    std::size_t size_ = 0;
    int* data_ = nullptr;
};

void print(const char* label, const IntBuffer& buffer) {
    std::cout << label << ':';
    for (std::size_t i = 0; i < buffer.size(); ++i) {
        std::cout << ' ' << buffer[i];
    }
    std::cout << '\\n';
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    if (n < 0) n = 0;

    IntBuffer a(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) std::cin >> a[static_cast<std::size_t>(i)];

    IntBuffer b = a;
    if (n > 0) b[0] += 100;

    IntBuffer c = std::move(a);
    IntBuffer d(1);
    d = b;

    std::cout << "a.size: " << a.size() << '\\n';
    print("b", b);
    print("c", c);
    print("d", d);

    const bool deep = (n == 0) || (b.data() != c.data() && b.data() != d.data());
    std::cout << "deep-copy: " << (deep ? "yes" : "no") << '\\n';
    return 0;
}`,
      hint: "拷贝赋值用 copy-and-swap：先构造临时副本，再 swap，自赋值与异常安全都自然成立。移动后把源对象的 size_ 与 data_ 置零，才能安全析构。",
      success: "你补齐了一套完整的特殊成员函数，并用「修改副本不影响原对象」验证了深拷贝。把这份实现换成 unique_ptr<int[]>，你会发现大部分代码可以直接删掉。",
      tests: [
        {
          name: "三个元素",
          stdin: "3\n1 2 3\n",
          expected: "a.size: 0\nb: 101 2 3\nc: 1 2 3\nd: 101 2 3\ndeep-copy: yes\n",
        },
        {
          name: "单元素边界",
          stdin: "1\n42\n",
          expected: "a.size: 0\nb: 142\nc: 42\nd: 142\ndeep-copy: yes\n",
        },
        {
          name: "空缓冲区",
          stdin: "0\n",
          expected: "a.size: 0\nb:\nc:\nd:\ndeep-copy: yes\n",
        },
      ],
    },
  }
,
  {
    id: "io-streams",
    trackId: "modern",
    order: 0,
    chapter: "M06 / IO 与序列化",
    title: "iostream、文件与格式化输出",
    subtitle: "流不只是 cin 和 cout，它是一套带状态、带缓冲、可组合的格式化协议。",
    difficulty: 2,
    minutes: 40,
    tags: ["iostream", "fstream", "sstream", "iomanip", "序列化"],
    objectives: [
      "解释流的分层、状态位与格式化状态的粘性",
      "用 iomanip 精确控制宽度、对齐与精度",
      "正确进行文本与二进制文件读写并检查状态",
      "识别解析与序列化边界上的常见陷阱",
    ],
    concepts: [
      {
        type: "p",
        text: "iostream 是三层结构：streambuf 负责缓冲与字节搬运，istream/ostream 负责格式化与状态，locale 负责数字、货币、日期的表示方式。cin 与 cout 只是两个全局对象，真正干活的是它们背后的 streambuf。理解分层才能解释两件事：为什么 sync_with_stdio(false) 能提速（它把 C 与 C++ 的缓冲解耦），以及为什么格式化状态（精度、进制、填充）会「粘」在流上，而 setw 只生效一次。把流当成一个有状态的格式化器，而不是「打印函数」，很多奇怪行为就都能预测了。还有一点常被忽略：cin/cout 与 wcin/wcout 是两套独立的流，混用窄字符与宽字符需要额外的转换层，代价高且容易出错，工程上通常统一用一种编码。",
      },
      {
        type: "table",
        headers: ["状态位", "含义", "典型触发", "处理方式"],
        rows: [
          ["goodbit", "一切正常", "初始状态", "无需处理"],
          ["eofbit", "到达输入末尾", "文件或标准输入读完", "clear() 后仍可继续读"],
          ["failbit", "格式化失败", "把 abc 读成 int", "clear() 并丢弃坏输入"],
          ["badbit", "底层 I/O 错误", "设备读失败、管道断开", "通常无法恢复"],
        ],
      },
      {
        type: "p",
        text: "格式化状态分两类：粘性状态（fixed、scientific、setprecision、setfill、left/right、hex/dec、showpos）会一直影响后续输出；一次性状态只有 setw，它在下一次格式化输出后立刻复位。这也是表格对齐最容易出错的地方：每次输出前都要重新 setw。setprecision 的含义取决于是否设置了 fixed/scientific：默认是有效数字位数，fixed 之后才是小数位数。整数输出受 hex/dec/oct 与 showbase 影响，浮点输出受 showpoint、uppercase 影响；写序列化代码时要把这些状态显式设置，而不是依赖默认值。showbase 与 uppercase 只在整数按十六进制输出时才有明显效果，别指望它们改变浮点格式。如果需要输出带空格的字符串并再读回，std::quoted 会自动加引号并转义，省去自己处理分隔符。",
      },
      {
        type: "code",
        title: "用 iomanip 做对齐",
        code: `#include <iomanip>
#include <iostream>
#include <string>

int main() {
    std::cout << std::left << std::setw(8) << "name"
              << std::right << std::setw(6) << "score" << '\\n';

    std::cout << std::left << std::setw(8) << "ada"
              << std::right << std::fixed << std::setprecision(1)
              << std::setw(6) << 92.5 << '\\n';

    std::cout << std::left << std::setw(8) << "linus"
              << std::right << std::setw(6) << 78.0 << '\\n';
}`,
      },
      {
        type: "h",
        text: "文本、二进制与文件流",
      },
      {
        type: "p",
        text: "fstream 打开文件时要显式选择模式：in、out、binary、app、trunc、ate，多个模式用按位或组合。文本模式在 Windows 上会把 \\n 翻译成 \\r\\n，二进制模式不做任何翻译；跨平台序列化必须用 binary，否则字节数会变化。二进制读写的正确姿势是：写固定宽度的整数、显式处理端序、记录长度与版本、避免直接 dump 带 padding 或指针的结构体。文本格式适合人读与调试，二进制格式适合紧凑与速度，但两者都需要明确的格式定义，而不是「把内存写出去」。另外，ofstream 打开失败时不会抛异常，必须检查 is_open() 或流状态；很多人写出的「文件写成功」其实是写进了一个未打开的空流。",
      },
      {
        type: "code",
        title: "二进制写入与短读检查",
        code: `#include <cstdint>
#include <fstream>
#include <iostream>

int main() {
    const char* path = "points.bin";
    {
        std::ofstream out(path, std::ios::binary | std::ios::trunc);
        const std::int32_t values[3] = {1, 2, 3};
        out.write(reinterpret_cast<const char*>(values), sizeof(values));
        if (!out) {
            std::cout << "write failed\\n";
            return 1;
        }
    }

    {
        std::ifstream in(path, std::ios::binary);
        std::int32_t buffer[3] = {};
        in.read(reinterpret_cast<char*>(buffer), sizeof(buffer));
        if (in.gcount() != static_cast<std::streamsize>(sizeof(buffer))) {
            std::cout << "short read\\n";
            return 1;
        }
        std::cout << buffer[0] + buffer[1] + buffer[2] << '\\n';
    }
}`,
      },
      {
        type: "h",
        text: "sstream 与逐行解析",
      },
      {
        type: "p",
        text: "istringstream 是按行解析的常用工具：先用 getline 拿到一整行，再用 istringstream 按空白或分隔符切分。最常见的 bug 是 getline 与 >> 混用：>> 读完数字后把换行留在缓冲区，紧接着的 getline 会立刻读到空行。解决办法是 getline 之前先 ignore 掉剩余字符，或者统一用 getline 读行、再在行内解析。另一个坑是 >> 解析失败后会把流置为 failbit，之后所有读取都会失败，必须 clear() 并丢弃坏输入才能继续。C++17 起可以用 std::from_chars 做无 locale、无异常、无分配的数值解析，性能通常明显优于 stringstream。getline 默认以换行分隔，指定分隔符时不会把分隔符放进结果；读二进制数据不要用 getline，它按字节读到分隔符为止，混入 NUL 字节后很容易和文本处理逻辑纠缠不清。",
      },
      {
        type: "code",
        title: "一行一条记录",
        code: `#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

int main() {
    std::string line;
    std::getline(std::cin, line);

    std::istringstream row(line);
    std::string name;
    double score = 0.0;
    if (!(row >> name >> score)) {
        std::cout << "bad record\\n";
        return 1;
    }
    std::cout << name << ' ' << std::fixed << std::setprecision(1) << score << '\\n';
}`,
      },
      {
        type: "p",
        text: "iostream 的默认配置为了与 C 的 stdio 兼容，会付出同步开销：std::ios::sync_with_stdio(false) 解除这层同步，cin/cout 通常快数倍；cin.tie(nullptr) 解除 cout 在每次 cin 前的自动 flush，批处理程序能省下大量系统调用。'\\n' 只写换行，std::endl 会额外 flush，循环里用 endl 是常见的性能杀手。需要极致吞吐时，自己用 read 读大块再用 from_chars 解析，往往比 cin 快一个数量级。反过来，在需要即时输出的交互式程序里，flush 是必要的，不能一味追求速度。还有一条平台相关的坑：在 Android NDK 里 std::cout 走 stdout，通常被重定向到 /dev/null，并不会自动进 logcat；调试信息应当用 __android_log_print。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "浮点往返要用 max_digits10",
        text: "以十进制文本保存 double 时，默认精度会丢位；要保证 round-trip，写入时用 std::setprecision(std::numeric_limits<double>::max_digits10)，读取时用足够宽的解析。float 的 max_digits10 是 9，double 是 17。反过来，展示给用户时用 2 到 6 位足够，别把 17 位有效数字直接糊到界面上。",
      },
    ],
    deepDive: [
      { type: "h", text: "streambuf、flush 与 tie" },
      {
        type: "p",
        text: "每个流对象持有一个 streambuf，真正的读写发生在 streambuf 的缓冲区内。cout 在程序正常结束时自动 flush，异常终止（std::abort、_exit）则不会，这就是「崩溃前日志丢了」的常见原因。cin.tie() 默认指向 cout，保证提示语先输出再读输入；把 tie 设为 nullptr 能减少 flush，但交互程序会失去这个保证。endl 等价于换行加 flush，unitbuf 让每次输出都 flush，调试时有用、生产环境通常关掉。",
      },
      {
        type: "code",
        title: "自定义流运算符",
        code: `#include <istream>
#include <ostream>
#include <string>

struct Record {
    std::string name;
    int score = 0;
};

std::ostream& operator<<(std::ostream& os, const Record& r) {
    return os << r.name << ',' << r.score;
}

std::istream& operator>>(std::istream& is, Record& r) {
    std::string name;
    int score = 0;
    if (is >> name >> score) {
        r = Record{name, score};
    } else {
        is.setstate(std::ios::failbit);
    }
    return is;
}`,
      },
      {
        type: "table",
        headers: ["模式", "含义", "注意事项"],
        rows: [
          ["ios::in", "只读打开", "ifstream 的默认模式"],
          ["ios::out", "只写打开", "ofstream 默认，隐含 trunc"],
          ["ios::app", "追加写", "每次写都定位到末尾"],
          ["ios::trunc", "打开时清空", "与 app 互斥"],
          ["ios::binary", "不做换行翻译", "跨平台序列化必选"],
          ["ios::ate", "打开后定位到末尾", "仍可 seek 回去写"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "序列化的边界条件",
        text: "跨进程或跨版本读写二进制时，至少要固定宽度（std::int32_t 而不是 long）、固定端序（写前转成小端）、记录长度与版本号、避免直接写带 padding 的结构体，并考虑校验和。文本格式同样需要约定：小数点、千分位、日期格式、编码。把「格式」当成接口来设计，而不是把内存布局当成格式。",
      },
      {
        type: "p",
        text: "C++20 的 std::format 把格式化从流状态里独立出来，格式串自解释、类型安全、性能通常优于 iostream，但早期 GCC 支持不完整。数值解析方面，std::from_chars 不分配、不抛异常、不受 locale 影响，适合解析日志与协议字段；它的错误处理通过返回的 ec 与 ptr 完成，正好补上 iostream 状态机的短板。工程上常见的组合是：用 from_chars 解析热路径，用 std::format 或 iostream 生成人类可读输出。值得一提的是，std::format 的格式串在编译期检查，写错会直接报错；iostream 的操纵器是运行期状态，用错往往只是输出难看，不会报错——这也是新代码更推荐 format 的原因之一。",
      },
    ],
    quiz: [
      {
        q: "while (std::cin >> x) 循环结束最常见的原因是？",
        options: [
          "只置位 eofbit",
          "读到非数字时置位 failbit，或到达末尾时置位 eofbit 与 failbit",
          "只置位 badbit",
          "抛出 std::ios_base::failure",
        ],
        answer: 1,
        explanation: "operator>> 解析失败会置 failbit；读到末尾时 eofbit 与 failbit 都会置位。循环条件因此为假，但要继续使用流必须先 clear()。",
      },
      {
        q: "std::setw(10) 的作用范围是？",
        options: [
          "一直影响后续所有输出",
          "只影响下一次格式化输出",
          "影响当前整行",
          "只对字符串生效",
        ],
        answer: 1,
        explanation: "setw 是一次性的，下一次格式化输出后立即复位；setfill、left/right、setprecision 等才是粘性的。",
      },
    ],
    interview: [
      {
        q: "为什么 cin/cout 默认比 scanf/printf 慢？可以怎么优化？",
        a: "默认开启与 C stdio 的同步，每次读写都可能加锁并刷新 C 缓冲；sync_with_stdio(false) 解除同步，cin.tie(nullptr) 去掉读前的自动 flush，再用换行符代替 endl，通常能快数倍。极致场景下用 read 读整块、再用 from_chars 解析。但关闭同步后不能混用 printf 与 cout，两者的输出顺序不再有保证。",
      },
      {
        q: "二进制序列化时，为什么不能把结构体直接 write 出去？",
        a: "结构体可能有 padding、指针甚至虚表指针，宽度和端序依赖平台与编译器；直接 dump 等于把实现细节写进格式，换编译器或换架构就读不回来。正确做法是逐字段写固定宽度整数、显式端序、带长度与版本，必要时加校验和；读取时先校验长度与版本，再解析字段。",
      },
    ],
    exercise: {
      title: "对齐的学生成绩表",
      brief:
        "读入若干学生的三科成绩，用 iomanip 输出对齐的表格，并计算每位学生的平均分与班级平均分。格式必须与示例逐字节一致。",
      requirements: [
        "读入 n 条记录：姓名与 Math、Phys、Chem 三科成绩",
        "表头 Name 左对齐宽度 10，其余四列右对齐宽度 8",
        "单科成绩保留 1 位小数，Avg 保留 2 位，姓名左对齐",
        "最后输出 Class average: 并保留 2 位小数",
        "不输出任何提示语，只用 iomanip 控制格式",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct Record {
    std::string name;
    double math = 0.0;
    double physics = 0.0;
    double chemistry = 0.0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<Record> records;
    // TODO: 读入 n 条记录

    // TODO: 输出表头

    double total_avg = 0.0;
    // TODO: 输出每行成绩与班级平均分

    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <string>
#include <utility>
#include <vector>

struct Record {
    std::string name;
    double math = 0.0;
    double physics = 0.0;
    double chemistry = 0.0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<Record> records;
    records.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Record record;
        std::cin >> record.name >> record.math >> record.physics >> record.chemistry;
        records.push_back(std::move(record));
    }

    std::cout << std::left << std::setw(10) << "Name"
              << std::right << std::setw(8) << "Math"
              << std::setw(8) << "Phys"
              << std::setw(8) << "Chem"
              << std::setw(8) << "Avg" << '\\n';

    std::cout << std::fixed;
    double total_avg = 0.0;
    for (const Record& record : records) {
        const double avg = (record.math + record.physics + record.chemistry) / 3.0;
        total_avg += avg;
        std::cout << std::left << std::setw(10) << record.name << std::right
                  << std::setprecision(1)
                  << std::setw(8) << record.math
                  << std::setw(8) << record.physics
                  << std::setw(8) << record.chemistry
                  << std::setprecision(2)
                  << std::setw(8) << avg << '\\n';
    }

    std::cout << "Class average: "
              << std::setprecision(2)
              << (total_avg / static_cast<double>(records.size())) << '\\n';
    return 0;
}`,
      hint: "setw 只对下一次输出生效，所以每个字段前都要写；left 与 right 是粘性的，切换后会影响后续所有字段。把 fixed 设在循环外，循环内只改 setprecision。",
      success: "你让一份普通输出变成了可读的报表。记住这套状态机：宽度一次性、对齐与精度粘性、失败要 clear——它是所有格式化输出的基础。",
      tests: [
        {
          name: "三名学生",
          stdin: "3\nAlice 92 88.5 79\nBob 60 75.5 90\nCara 100 100 100\n",
          expected: "Name          Math    Phys    Chem     Avg\nAlice         92.0    88.5    79.0   86.50\nBob           60.0    75.5    90.0   75.17\nCara         100.0   100.0   100.0  100.00\nClass average: 87.22\n",
        },
        {
          name: "单人零分边界",
          stdin: "1\nZoe 0 0 0\n",
          expected: "Name          Math    Phys    Chem     Avg\nZoe            0.0     0.0     0.0    0.00\nClass average: 0.00\n",
        },
        {
          name: "半分成绩与舍入",
          stdin: "2\nDan 99.5 99.5 99.5\nEve 70 80.5 90.5\n",
          expected: "Name          Math    Phys    Chem     Avg\nDan           99.5    99.5    99.5   99.50\nEve           70.0    80.5    90.5   80.33\nClass average: 89.92\n",
        },
      ],
    },
  }

];
