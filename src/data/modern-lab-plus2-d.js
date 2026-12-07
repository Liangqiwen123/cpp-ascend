// Native Lab · 现代 C++ 扩建 D 卷
// 对象模型补完：静态多态、对象切片与类型擦除三个主题，全部为纯 C++20 stdin/stdout 实验。
// 每课五组自动测试，其中后两组为综合测试，覆盖多个学习目标。

export const MODERN_LAB_PLUS2_D_LESSONS = [
  {
    id: "static-polymorphism",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M13 / 静态多态",
    title: "静态多态：在编译期选好实现",
    subtitle: "重载、CRTP 与 concepts 把派发压成直接调用，也把契约挪到了编译期。",
    difficulty: 3,
    minutes: 30,
    tags: ["CRTP", "静态多态", "模板", "concepts", "编译期"],
    objectives: [
      "用 CRTP 把公共算法提到基类模板，派生类只提供 apply 策略",
      "区分重载解析、模板约束与虚函数派发各自在什么时刻决定调用目标",
      "判断什么时候静态多态优于虚函数，以及它带来的编译期与二进制成本",
    ],
    concepts: [
      {
        type: "p",
        text: "多态要解决的问题是「调用方只认识接口，实现可以替换」。虚函数把「选哪个实现」推迟到运行期，静态多态则要求在编译期就选好。两者的区别不是风格，而是成本模型：静态多态把派发变成一次直接调用，通常还能内联；代价是每个具体类型都必须在编译期可见，接口契约从运行期检查变成了编译期约束。",
      },
      {
        type: "h",
        text: "重载：调用点上的静态派发",
      },
      {
        type: "code",
        title: "同名函数，按静态类型选择",
        code: `void log(int value) {
    std::cout << "int " << value << '\\n';
}

void log(const std::string& value) {
    std::cout << "text " << value << '\\n';
}

log(42);        // int 42
log("ready");   // const char* 先转成 std::string，再匹配第二个重载`,
      },
      {
        type: "p",
        text: "重载解析发生在编译期。编译器按实参的静态类型在候选集里排序：精确匹配优先，其次是整型提升、标准转换、用户定义转换。字符串字面量之所以能匹配 std::string 版本，是因为存在一次用户定义转换；如果同时提供 const char* 版本，它就是精确匹配，会被优先选中。指针与引用的静态类型决定了调用哪个版本，对象的真实类型完全帮不上忙。这也解释了一个常见事故：新增一个重载之后，旧调用悄悄换了实现，而代码一行没改。",
      },
      {
        type: "h",
        text: "CRTP：把派生类当模板参数",
      },
      {
        type: "code",
        title: "基类模板调用派生类的策略",
        code: `template <typename Derived>
class Pipeline {
public:
    long long total(const std::vector<int>& data) const {
        long long sum = 0;
        for (const int value : data) {
            sum += self().apply(value);   // 直接调用，无虚表
        }
        return sum;
    }

private:
    const Derived& self() const { return static_cast<const Derived&>(*this); }
};

class Square : public Pipeline<Square> {
public:
    long long apply(int value) const {
        return static_cast<long long>(value) * value;
    }
};

Square square;
long long sum = square.total({1, 2, 3});   // 14`,
      },
      {
        type: "p",
        text: "CRTP（Curiously Recurring Template Pattern）让基类模板把派生类当作参数，再通过 static_cast 把 this 转成派生类型。因为转换目标在实例化时已经确定，self().apply(value) 就是一次普通成员调用，不经过虚表，优化打开后通常直接内联。代价是基类不再是运行期类型：Pipeline<Square> 与 Pipeline<Identity> 是两个完全无关的类型，既不能放进同一个容器，也不能在运行期通过基类指针切换实现。static_cast 在这里是安全的，因为基类模板的实例化前提就是 Derived 继承自它。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "标准库里的 CRTP",
        text: "enable_shared_from_this 就是 CRTP：它把派生类作为模板参数，内部保存一个 weak_ptr，shared_from_this 通过静态转换拿到派生类型的 this。C++20 之前，很多库用 CRTP 批量生成比较运算符；有了 operator<=> 之后这类代码基本可以删掉，只在需要兼容旧标准或特殊比较语义时才值得保留。",
      },
      {
        type: "h",
        text: "concepts：把约束写进签名",
      },
      {
        type: "code",
        title: "用 concept 约束模板参数",
        code: `#include <concepts>
#include <cstddef>
#include <functional>

template <typename T>
concept Hashable = requires(const T& value) {
    { std::hash<T>{}(value) } -> std::convertible_to<std::size_t>;
};

template <Hashable T>
std::size_t digest(const T& value) {
    return std::hash<T>{}(value);
}`,
      },
      {
        type: "p",
        text: "concepts 是 C++20 为静态多态提供的正式约束语法。它参与重载解析并支持偏序：约束更强的模板优先，因此可以写一个泛型版本加若干更具体的版本，不必再用 enable_if 层层堆叠。和 SFINAE 相比，错误信息从「没有匹配的函数模板」变成「T 不满足 Hashable，因为 std::hash<T> 不可调用」，而且约束是声明的一部分，IDE 与文档都能直接读出接口要求。约束检查仍然发生在编译期，运行期没有任何残留。",
      },
      {
        type: "table",
        headers: ["维度", "静态多态（模板 / CRTP）", "动态多态（虚函数）"],
        rows: [
          ["派发成本", "编译期解析，通常可直接内联", "运行期查表，通常不能内联"],
          ["类型集合", "编译期封闭，新增类型要重新编译", "运行期开放，可插件式扩展"],
          ["对象开销", "没有 vptr，布局就是数据本身", "每个对象一个 vptr"],
          ["二进制接口", "模板实例化在头文件，ABI 不稳定", "虚表布局稳定，适合跨库"],
          ["代码体积", "每个实例化一份代码", "所有类型共享一份实现"],
          ["典型场景", "数值内核、容器、编译期策略", "框架接口、插件、异构容器"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "模板不是免费的",
        text: "每个实例化都会生成一份代码，编译时间与二进制体积随类型数量增长；模板定义必须对调用方可见，通常只能全写在头文件里；错误信息在深层嵌套时仍然很长；不同编译单元用不同宏或标准库配置实例化同一个模板，还可能违反 ODR。把大段实现塞进模板之前，先问一句：这个类型集合真的需要在编译期封闭吗？",
      },
      {
        type: "p",
        text: "工程上的分界线通常画在「谁需要知道具体类型」上。热路径、数值内核、容器与策略类适合静态多态，因为类型在调用点已知，派发可以被完全消除。跨团队接口、插件边界、需要在运行期装配的对象图，则适合虚函数或类型擦除，因为调用方不应该被重新编译，也不应该看见实现类型。两者可以在同一套代码里共存：用虚函数守住边界，用模板加速边界内部的每一步。",
      },
    ],
    exercise: {
      title: "用 CRTP 实现零开销的统计策略",
      brief:
        "把求和与峰值统计提到 CRTP 基类模板里，派生类只负责 apply 策略。按输入的模式选择恒等或平方策略，输出统计结果与处理后的序列。",
      requirements: [
        "Pipeline<Derived> 提供 total、peak 与 print_values，内部通过 static_cast 调用派生类的 apply",
        "Identity 返回原值，Square 返回平方，两者都以 long long 计算",
        "输入第一行是元素个数 n，第二行是 n 个整数，第三行是模式字符 i 或 s",
        "输出四行：mode、total、peak、values，values 以空格分隔",
        "n 为 0 时 total 与 peak 都是 0，values 后直接换行",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <vector>

template <typename Derived>
class Pipeline {
public:
    long long total(const std::vector<int>& data) const {
        long long sum = 0;
        for (const int value : data) {
            // TODO: 通过 self().apply(value) 累加
            sum += value;
        }
        return sum;
    }

    long long peak(const std::vector<int>& data) const {
        // TODO: 逐项取 apply 结果的最大值，注意首项可能是负数
        (void)data;
        return 0;
    }

    void print_values(const std::vector<int>& data) const {
        std::cout << "values=";
        bool first = true;
        for (const int value : data) {
            if (!first) std::cout << ' ';
            // TODO: 输出 self().apply(value)
            std::cout << value;
            first = false;
        }
        std::cout << '\\n';
    }

private:
    const Derived& self() const { return static_cast<const Derived&>(*this); }
};

class Identity : public Pipeline<Identity> {
public:
    long long apply(int value) const { return value; }
    const char* name() const { return "identity"; }
};

class Square : public Pipeline<Square> {
public:
    long long apply(int value) const {
        (void)value;
        return 0;   // TODO: 返回平方
    }
    const char* name() const { return "square"; }
};

template <typename Policy>
void report(const Policy& policy, const std::vector<int>& data) {
    std::cout << "mode=" << policy.name() << '\\n';
    std::cout << "total=" << policy.total(data) << '\\n';
    std::cout << "peak=" << policy.peak(data) << '\\n';
    policy.print_values(data);
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<int> data(static_cast<std::size_t>(n));
    for (int& value : data) std::cin >> value;

    char mode = 'i';
    std::cin >> mode;

    if (mode == 's') {
        report(Square{}, data);
    } else {
        report(Identity{}, data);
    }
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <vector>

template <typename Derived>
class Pipeline {
public:
    long long total(const std::vector<int>& data) const {
        long long sum = 0;
        for (const int value : data) {
            sum += self().apply(value);
        }
        return sum;
    }

    long long peak(const std::vector<int>& data) const {
        long long best = 0;
        bool first = true;
        for (const int value : data) {
            const long long current = self().apply(value);
            if (first || current > best) {
                best = current;
                first = false;
            }
        }
        return best;
    }

    void print_values(const std::vector<int>& data) const {
        std::cout << "values=";
        bool first = true;
        for (const int value : data) {
            if (!first) std::cout << ' ';
            std::cout << self().apply(value);
            first = false;
        }
        std::cout << '\\n';
    }

private:
    const Derived& self() const { return static_cast<const Derived&>(*this); }
};

class Identity : public Pipeline<Identity> {
public:
    long long apply(int value) const { return value; }
    const char* name() const { return "identity"; }
};

class Square : public Pipeline<Square> {
public:
    long long apply(int value) const { return static_cast<long long>(value) * value; }
    const char* name() const { return "square"; }
};

template <typename Policy>
void report(const Policy& policy, const std::vector<int>& data) {
    std::cout << "mode=" << policy.name() << '\\n';
    std::cout << "total=" << policy.total(data) << '\\n';
    std::cout << "peak=" << policy.peak(data) << '\\n';
    policy.print_values(data);
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<int> data(static_cast<std::size_t>(n));
    for (int& value : data) std::cin >> value;

    char mode = 'i';
    std::cin >> mode;

    if (mode == 's') {
        report(Square{}, data);
    } else {
        report(Identity{}, data);
    }
    return 0;
}`,
      hint:
        "先用 self() 把基类引用转成派生引用，再调用 apply，否则编译不过。peak 不能把初值写成 0，否则全负数输入会得到错误结果；用 first 标记取第一项。平方要先转 long long 再乘，避免 int 溢出。",
      success:
        "你让策略在编译期就完成绑定，运行期没有一次间接跳转。静态多态不是「更快的虚函数」，而是把类型集合与派发时机一起写进了设计。",
      tests: [
        {
          name: "恒等策略的基础统计",
          stdin: "4\n3 -2 7 0\ni\n",
          expected: "mode=identity\ntotal=8\npeak=7\nvalues=3 -2 7 0\n",
        },
        {
          name: "平方策略覆盖负数",
          stdin: "3\n-4 2 -1\ns\n",
          expected: "mode=square\ntotal=21\npeak=16\nvalues=16 4 1\n",
        },
        {
          name: "单元素与全负",
          stdin: "1\n-9\ni\n",
          expected: "mode=identity\ntotal=-9\npeak=-9\nvalues=-9\n",
        },
        {
          name: "综合：平方越过 int 范围",
          stdin: "3\n100000 46340 -46341\ns\n",
          expected:
            "mode=square\ntotal=14294883881\npeak=10000000000\nvalues=10000000000 2147395600 2147488281\n",
        },
        {
          name: "综合：极值累加与顺序保持",
          stdin: "6\n-2147483648 2147483647 0 -1 1 42\ni\n",
          expected:
            "mode=identity\ntotal=41\npeak=2147483647\nvalues=-2147483648 2147483647 0 -1 1 42\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "去虚化：编译器能证明什么",
      },
      {
        type: "p",
        text: "静态多态的真正优势不是「没有 virtual 关键字」，而是给编译器提供了证明动态类型的机会。即使代码里写着虚函数，只要对象的动态类型在调用点可证明，例如局部对象、final 类、匿名命名空间里的实现类，编译器也会去虚化并内联。反过来，CRTP 只要有一处把对象转成了基类模板的另一个实例化，也会失去内联。判断性能时不要数 virtual 出现了几次，要看生成的汇编里还有没有间接调用。",
      },
      {
        type: "code",
        title: "动态类型可证明时，虚调用也会消失",
        code: `struct Base {
    virtual ~Base() = default;
    virtual int value() const = 0;
};

struct Derived final : Base {
    int value() const override { return 42; }
};

int compute() {
    Derived derived;              // 动态类型在编译期已知
    return derived.value();       // 可以直接内联，无需查表
}`,
      },
    ],
    quiz: [
      {
        q: "CRTP 基类里的 self() 为什么用 static_cast，而不是 dynamic_cast？",
        options: [
          "dynamic_cast 只能用于指针，不能用于引用",
          "派生类型在实例化时已知，static_cast 不产生运行期检查，也不引入 RTTI 依赖",
          "static_cast 会在运行期检查对象是否真的属于派生类型",
          "dynamic_cast 要求基类至少有一个纯虚函数，CRTP 满足不了",
        ],
        answer: 1,
        explanation:
          "CRTP 的基类模板在实例化时就知道 Derived 继承自它，所以向下的 static_cast 由类型系统保证合法。dynamic_cast 需要多态类型与 RTTI，既多一次运行期检查，也让二进制多一份依赖，而且这里根本不需要检查。",
      },
      {
        q: "关于静态多态与动态多态的取舍，哪项描述正确？",
        options: [
          "静态多态的对象一定更大，因为它要保存一张函数指针表",
          "动态多态会被编译器完全去虚化，所以运行期没有成本",
          "静态多态把类型集合封闭在编译期，新增实现通常要重新编译调用方",
          "静态多态可以在运行期通过基类指针切换具体实现",
        ],
        answer: 2,
        explanation:
          "模板实例化发生在编译期，调用方必须看见类型定义，新增一个策略意味着重新实例化。静态多态的对象没有 vptr，通常更小；虚调用只有在动态类型可证明时才会被去虚化；运行期切换实现正是动态多态的能力。",
      },
    ],
    interview: [
      {
        q: "CRTP 与虚函数各适合什么场景？如果接口要跨动态库发布，你会怎么选？",
        a: "CRTP 适合类型集合在编译期封闭、调用点知道具体类型、又希望派发被完全内联的场景，例如数值内核、容器适配器和策略类；它的接口以模板形式暴露，每个实例化独立编译。虚函数适合边界稳定、实现可以运行期替换或来自插件的场景，调用方只需要基类头文件。跨动态库发布时我选抽象基类加虚函数：虚表布局稳定、ABI 可控，调用方不必重新编译；同时把实现藏在 pimpl 后面，只暴露纯虚接口与工厂函数。如果确实要用模板跨库，就必须把实现全部放进头文件，并接受每个使用方各自实例化一份代码。",
      },
      {
        q: "静态多态会带来哪些编译期与二进制层面的成本？如何控制？",
        a: "成本主要有三块：每个实例化生成一份代码，导致二进制膨胀；模板定义必须对调用方可见，头文件变重、编译时间上升；不同编译单元用不同配置实例化同一模板可能违反 ODR，出现难以定位的链接期问题。控制手段包括：把与类型无关的逻辑抽到非模板基类或普通函数里，只让薄薄一层胶水留在模板中；用显式实例化把实现收敛到一个编译单元；用 concepts 收窄可接受类型，减少意外实例化；在边界处改用类型擦除或虚函数，避免模板向整棵调用树扩散。",
      },
    ],
  },
  {
    id: "object-slicing",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M14 / 对象切片",
    title: "对象切片：多态在值语义里失效",
    subtitle: "按值传递基类，只搬走基类子对象；派生数据与覆盖实现一起被切掉。",
    difficulty: 2,
    minutes: 25,
    tags: ["对象切片", "值语义", "多态", "拷贝", "容器"],
    objectives: [
      "解释按值传参、容器存值与赋值三条路径为什么会发生切片",
      "用引用、指针或智能指针保留动态类型，并说明各自的代价",
      "用抽象基类与类型设计在编译期堵住静默切片",
    ],
    concepts: [
      {
        type: "p",
        text: "对象切片发生在把一个派生类对象按值赋给基类对象时。基类的拷贝构造只认识基类子对象，于是它复制基类成员、把虚表指针设成基类的，派生类新增的数据成员与覆盖的虚函数一起消失。编译器不会报错，因为从类型系统看这次拷贝完全合法，错误只在运行期以「行为不对」的形式出现。",
      },
      {
        type: "code",
        title: "一次赋值，丢掉整个派生部分",
        code: `struct Shape {
    virtual ~Shape() = default;
    virtual double area() const { return 0.0; }
};

struct Circle : Shape {
    explicit Circle(double r) : radius(r) {}
    double area() const override { return 3.14159 * radius * radius; }
    double radius = 0.0;
};

Circle circle{2.0};
Shape sliced = circle;          // 切片：radius 与 area 覆盖都丢失
std::cout << sliced.area();     // 0`,
      },
      {
        type: "p",
        text: "切片之所以静默，是因为拷贝构造与赋值运算符的参数类型决定了复制范围。Shape 的隐式拷贝构造签名是 Shape(const Shape&)，它只按基类布局复制；vptr 也是对象状态的一部分，被复制成 Shape 的虚表。于是 sliced 是一个货真价实的 Shape 对象，不是「指向 Circle 的 Shape」。这也解释了为什么 Shape& ref = circle 不会切片：引用只是给同一个对象换个名字，没有发生对象复制。",
      },
      {
        type: "h",
        text: "三条高频路径",
      },
      {
        type: "list",
        items: [
          "按值传参：void draw(Shape shape) 每调用一次就切片一次，派生数据全部丢弃。",
          "容器存值：std::vector<Shape> 只能存 Shape 对象，push_back(circle) 存进去的是切片后的副本。",
          "赋值与返回：Shape base; base = circle; 以及按值返回 Shape 的函数，都会截断派生部分。",
        ],
      },
      {
        type: "code",
        title: "三种写法，同一个结果",
        code: `void draw(Shape shape);                 // 按值：切片

std::vector<Shape> shapes;
shapes.push_back(Circle{1.0});          // 存进去的是 Shape

Shape base;
base = Circle{2.0};                     // 赋值同样切片`,
      },
      {
        type: "p",
        text: "引用和指针不做对象复制，因此保留动态类型。把接口参数写成 const Shape&，把容器写成 std::vector<std::unique_ptr<Shape>>，虚调用就能落到 Circle::area。需要只读遍历时，可以把指针容器配合 views 做过滤与变换，而不必把元素搬进新容器。引用只避免切片，不解决生命周期：指向局部对象的指针照样会悬垂，智能指针解决的问题才是所有权。",
      },
      {
        type: "code",
        title: "保留动态类型的两种常见写法",
        code: `void draw(const Shape& shape);          // 不复制，保留动态类型

std::vector<std::unique_ptr<Shape>> shapes;
shapes.push_back(std::make_unique<Circle>(1.0));

for (const auto& shape : shapes) {
    draw(*shape);
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "捕获异常也会切片",
        text: "catch (Shape shape) 按值捕获会把派生异常切片成基类对象：what() 之类的虚函数退化成基类版本，异常里携带的派生数据也一并丢失。异常必须按引用捕获：catch (const Shape& shape)。同理，按值返回多态对象、把派生对象按值塞进 std::map 的值类型，都是切片的高发区。",
      },
      {
        type: "h",
        text: "用类型设计堵住切片",
      },
      {
        type: "code",
        title: "让基类不可实例化",
        code: `struct Shape {
    virtual ~Shape() = default;
    virtual double area() const = 0;    // 纯虚：Shape 不可实例化
    virtual Shape* clone() const = 0;
};

// void draw(Shape shape);   // 编译错误：抽象类不能按值传参
void draw(const Shape& shape);           // 正确`,
      },
      {
        type: "p",
        text: "最有效的防线是让基类不可实例化：只要有一个纯虚函数，Shape 就不能按值创建，按值传参、按值返回、容器存值都会在编译期失败。需要值语义的多态对象时，再显式提供 clone 做深拷贝。另一个方向是根本不用继承：把封闭的类型集合交给 std::variant，把开放的类型集合交给类型擦除，都能绕开「基类按值复制」这个陷阱。",
      },
      {
        type: "table",
        headers: ["写法", "是否复制对象", "动态类型", "典型风险"],
        rows: [
          ["void f(Shape s)", "是", "丢失", "静默切片"],
          ["void f(const Shape& s)", "否", "保留", "生命周期"],
          ["void f(const Shape* s)", "否", "保留", "空指针与生命周期"],
          ["std::vector<std::unique_ptr<Shape>>", "否", "保留", "需要堆分配"],
          ["std::vector<Shape>", "是", "丢失", "批量切片"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "切片不总是 bug",
        text: "有些场景确实只想要基类子对象，例如把派生对象存进一张只关心公共字段的表，或者把异常信息复制成一条日志记录。这类用法本身没有问题，问题在于它必须是显式写出来的：先取基类子对象，或者写一个 base() 访问器，再交给需要值语义的接口。让切片发生在你能看见的那一行，而不是发生在函数签名里。",
      },
    ],
    exercise: {
      title: "审计被切片的多态薪资表",
      brief:
        "同一批员工分别以基类值容器和多态指针容器保存，比较两种方式算出的薪资总额，并统计丢失的金额与角色信息。",
      requirements: [
        "Employee 提供虚函数 pay 与 role，默认返回 base 与 staff",
        "Manager 的薪资是 base 加 bonus，Engineer 的薪资是 base 加 stock，角色分别为 manager 与 engineer",
        "把每个派生对象同时存入 vector<Employee> 与 vector<unique_ptr<Employee>>",
        "输出 sliced_total、poly_total、lost、lost_count 与 roles 五行",
        "roles 输出值容器中每个元素的 role，用空格分隔",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <memory>
#include <vector>

class Employee {
public:
    Employee(int id, int base) : id_(id), base_(base) {}
    virtual ~Employee() = default;

    virtual long long pay() const { return base_; }
    virtual const char* role() const { return "staff"; }

    int id() const { return id_; }
    int base() const { return base_; }

private:
    int id_ = 0;
    int base_ = 0;
};

class Manager : public Employee {
public:
    Manager(int id, int base, int bonus) : Employee(id, base), bonus_(bonus) {}

    // TODO: 覆盖 pay 与 role
    long long pay() const override {
        (void)bonus_;
        return base();
    }
    const char* role() const override { return "staff"; }

private:
    int bonus_ = 0;
};

class Engineer : public Employee {
public:
    Engineer(int id, int base, int stock) : Employee(id, base), stock_(stock) {}

    // TODO: 覆盖 pay 与 role
    long long pay() const override {
        (void)stock_;
        return base();
    }
    const char* role() const override { return "staff"; }

private:
    int stock_ = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Employee> sliced;
    std::vector<std::unique_ptr<Employee>> polymorphic;

    for (int i = 0; i < n; ++i) {
        char kind = 'M';
        int id = 0;
        int base = 0;
        int extra = 0;
        std::cin >> kind >> id >> base >> extra;

        if (kind == 'E') {
            Engineer engineer(id, base, extra);
            sliced.push_back(engineer);
            polymorphic.push_back(std::make_unique<Engineer>(engineer));
        } else {
            Manager manager(id, base, extra);
            sliced.push_back(manager);
            polymorphic.push_back(std::make_unique<Manager>(manager));
        }
    }

    long long sliced_total = 0;
    long long polymorphic_total = 0;
    int lost = 0;
    for (std::size_t i = 0; i < sliced.size(); ++i) {
        sliced_total += sliced[i].pay();
        polymorphic_total += polymorphic[i]->pay();
        if (polymorphic[i]->pay() != sliced[i].pay()) ++lost;
    }

    std::cout << "sliced_total=" << sliced_total << '\\n';
    std::cout << "poly_total=" << polymorphic_total << '\\n';
    std::cout << "lost=" << (polymorphic_total - sliced_total) << '\\n';
    std::cout << "lost_count=" << lost << '\\n';
    std::cout << "roles=";
    bool first = true;
    for (const Employee& employee : sliced) {
        if (!first) std::cout << ' ';
        std::cout << employee.role();
        first = false;
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <memory>
#include <vector>

class Employee {
public:
    Employee(int id, int base) : id_(id), base_(base) {}
    virtual ~Employee() = default;

    virtual long long pay() const { return base_; }
    virtual const char* role() const { return "staff"; }

    int id() const { return id_; }
    int base() const { return base_; }

private:
    int id_ = 0;
    int base_ = 0;
};

class Manager : public Employee {
public:
    Manager(int id, int base, int bonus) : Employee(id, base), bonus_(bonus) {}

    long long pay() const override { return base() + bonus_; }
    const char* role() const override { return "manager"; }

private:
    int bonus_ = 0;
};

class Engineer : public Employee {
public:
    Engineer(int id, int base, int stock) : Employee(id, base), stock_(stock) {}

    long long pay() const override { return base() + stock_; }
    const char* role() const override { return "engineer"; }

private:
    int stock_ = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Employee> sliced;
    std::vector<std::unique_ptr<Employee>> polymorphic;
    sliced.reserve(static_cast<std::size_t>(n));
    polymorphic.reserve(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        char kind = 'M';
        int id = 0;
        int base = 0;
        int extra = 0;
        std::cin >> kind >> id >> base >> extra;

        if (kind == 'E') {
            Engineer engineer(id, base, extra);
            sliced.push_back(engineer);
            polymorphic.push_back(std::make_unique<Engineer>(engineer));
        } else {
            Manager manager(id, base, extra);
            sliced.push_back(manager);
            polymorphic.push_back(std::make_unique<Manager>(manager));
        }
    }

    long long sliced_total = 0;
    long long polymorphic_total = 0;
    int lost = 0;
    for (std::size_t i = 0; i < sliced.size(); ++i) {
        sliced_total += sliced[i].pay();
        polymorphic_total += polymorphic[i]->pay();
        if (polymorphic[i]->pay() != sliced[i].pay()) ++lost;
    }

    std::cout << "sliced_total=" << sliced_total << '\\n';
    std::cout << "poly_total=" << polymorphic_total << '\\n';
    std::cout << "lost=" << (polymorphic_total - sliced_total) << '\\n';
    std::cout << "lost_count=" << lost << '\\n';
    std::cout << "roles=";
    bool first = true;
    for (const Employee& employee : sliced) {
        if (!first) std::cout << ' ';
        std::cout << employee.role();
        first = false;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint:
        "值容器里的每个元素都是 Employee，role() 只会返回 staff，这正是切片要展示的现象，不要试图修正它。指针容器里保存的是完整派生对象，虚调用才会落到 manager 或 engineer。lost 是两者总额之差，lost_count 统计有多少条记录的两种薪资不一致。",
      success:
        "你亲手复现了一次静默的数据丢失，并看清了它发生的类型学原因。切片不是内存错误，而是静态类型在复制时的必然结果。",
      tests: [
        {
          name: "一经理一工程师",
          stdin: "2\nM 1 100 50\nE 2 200 30\n",
          expected:
            "sliced_total=300\npoly_total=380\nlost=80\nlost_count=2\nroles=staff staff\n",
        },
        {
          name: "全是经理",
          stdin: "3\nM 1 100 20\nM 2 300 40\nM 3 50 5\n",
          expected:
            "sliced_total=450\npoly_total=515\nlost=65\nlost_count=3\nroles=staff staff staff\n",
        },
        {
          name: "零奖金不丢金额",
          stdin: "1\nE 7 500 0\n",
          expected:
            "sliced_total=500\npoly_total=500\nlost=0\nlost_count=0\nroles=staff\n",
        },
        {
          name: "综合：大额薪资与逐条差异",
          stdin:
            "5\nM 1 2000000000 300000000\nE 2 2000000000 100000000\nM 3 1500000000 250000000\nE 4 100 200\nM 5 0 900000000\n",
          expected:
            "sliced_total=5500000100\npoly_total=7050000300\nlost=1550000200\nlost_count=5\nroles=staff staff staff staff staff\n",
        },
        {
          name: "综合：基本工资为零但奖金非零",
          stdin: "3\nM 1 0 500\nE 2 0 700\nM 3 0 250\n",
          expected:
            "sliced_total=0\npoly_total=1450\nlost=1450\nlost_count=3\nroles=staff staff staff\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "切片与对象布局、二进制兼容",
      },
      {
        type: "p",
        text: "切片的边界由基类布局决定，这也意味着基类布局一旦发布就不能随意改。往基类末尾加一个数据成员，所有按值传递、按值存储的旧代码在重新编译后都会改变大小与拷贝行为；如果基类有虚函数，vptr 的位置与虚表槽位也必须保持稳定。跨库传递多态对象时，通常只传指针或引用，并配合 pimpl 与稳定的抽象接口，避免把对象布局暴露给调用方。",
      },
      {
        type: "code",
        title: "同一个对象，两种参数类型",
        code: `struct Base {
    virtual ~Base() = default;
    virtual int kind() const { return 0; }
};

struct Derived : Base {
    int kind() const override { return 1; }
};

void by_value(Base base) { std::cout << base.kind(); }       // 0
void by_ref(const Base& base) { std::cout << base.kind(); }  // 1`,
      },
    ],
    quiz: [
      {
        q: "执行 Shape sliced = circle; 之后，sliced.area() 调用的是哪个实现？",
        options: [
          "Circle::area，因为虚表指针仍然指向原来的对象",
          "Shape::area，因为拷贝构造只复制基类子对象，vptr 也指向 Shape 的虚表",
          "编译错误，派生类对象不能赋给基类对象",
          "运行期根据 radius 是否为零决定调用哪个版本",
        ],
        answer: 1,
        explanation:
          "sliced 是一个独立的 Shape 对象，拷贝构造只按基类布局复制成员，并把 vptr 设为 Shape 的虚表。派生类的 radius 根本没有被复制，覆盖的 area 也就不可能被调用。",
      },
      {
        q: "下列哪种写法既能避免切片，又能保留动态类型？",
        options: [
          "void draw(Shape shape)",
          "std::vector<Shape> shapes; shapes.push_back(circle);",
          "void draw(const Shape& shape)",
          "Shape base; base = circle;",
        ],
        answer: 2,
        explanation:
          "引用不复制对象，虚调用仍然按原对象的动态类型派发。其余三种写法都会复制基类子对象，其中按值传参与容器存值是最常见的两条切片路径。",
      },
    ],
    interview: [
      {
        q: "对象切片在什么情况下发生？为什么编译器不会给出错误或警告？",
        a: "切片发生在派生对象被按值复制进基类对象时：按值传参、按值返回、赋值给基类变量、把派生对象 push 进存放基类值的容器，都会触发。编译器不报错，因为这次拷贝在类型系统里完全合法——Shape 的拷贝构造接受 const Shape&，而 Circle 可以隐式转换成 Shape&；标准也没有要求为此发出警告，切片在语法上是正常的对象复制。真正的问题在于语义：只复制了基类子对象，派生数据与虚表指针都丢了。防线是让基类抽象化、禁止按值传参，或者在代码评审中把「基类按值」当成红线。",
      },
      {
        q: "如果业务确实需要「基类公共字段 + 派生特有数据」的值语义容器，你会怎么设计？",
        a: "先判断类型集合是否封闭。封闭就改用 std::variant<Circle, Square>：没有继承、没有虚表，按值存储不会切片，访问用 std::visit，编译器还能检查分支是否覆盖。开放就用类型擦除包装器，内部保存 clone 出来的具体对象，对外暴露统一接口，容器存包装器而不是基类值。如果只是想批量处理公共字段，可以显式只取基类子对象，例如提供一个 base() 访问器，把「我确实只要这部分」写在调用点上，而不是藏在函数签名里。",
      },
    ],
  },
  {
    id: "type-erasure",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M15 / 类型擦除",
    title: "类型擦除：把不同实现装进同一个盒子",
    subtitle: "Concept 定义接口，Model 保存具体类型，clone 换回值语义。",
    difficulty: 3,
    minutes: 35,
    tags: ["type-erasure", "std::function", "std::any", "虚函数", "值语义"],
    objectives: [
      "描述类型擦除的三层结构：概念接口、模板模型与所有权包装",
      "手写一个可拷贝、可移动的类型擦除包装器，并解释 clone 的作用",
      "比较虚基类、std::function、std::any 与 std::variant 的适用边界",
    ],
    concepts: [
      {
        type: "p",
        text: "类型擦除要解决的是「接口统一、类型各异」：调用方只看见一个固定接口，实现可以是任意满足该接口的类型，而调用方不需要知道具体类型，甚至不需要在编译期看见它。std::function 就是最好的例子：它可以装下 lambda、函数指针、带状态的函数对象，调用形式却统一成一次 operator()。",
      },
      {
        type: "code",
        title: "同一个 std::function，装下两种闭包类型",
        code: `#include <functional>
#include <iostream>

std::function<int(int)> twice;

twice = [](int value) { return value * 2; };
std::cout << twice(20) << '\\n';   // 40

twice = [](int value) { return value + 1; };
std::cout << twice(20) << '\\n';   // 21`,
      },
      {
        type: "p",
        text: "实现类型擦除有三条常见路线。第一条是继承加虚函数：定义抽象基类，派生类实现，容器存基类指针。第二条是 C 风格：void* 加一组函数指针，手写虚表。第三条是模板加虚函数，也就是常说的「没有继承的继承」：外层是一个普通的值类型，内层用模板把具体类型包进一个私有的 Concept 实现，再通过 unique_ptr 持有。第三条路线同时拿到了值语义、可控的分配次数和对外零模板暴露。",
      },
      {
        type: "h",
        text: "Concept、Model 与所有者",
      },
      {
        type: "code",
        title: "值语义的类型擦除骨架",
        code: `class Drawable {
public:
    template <typename T>
        requires (!std::same_as<std::remove_cvref_t<T>, Drawable>)
    Drawable(T&& shape)
        : self_(std::make_unique<Model<std::remove_cvref_t<T>>>(
              std::forward<T>(shape))) {}

    Drawable(const Drawable& other) : self_(other.self_->clone()) {}
    Drawable& operator=(const Drawable& other) {
        self_ = other.self_->clone();
        return *this;
    }
    Drawable(Drawable&&) noexcept = default;
    Drawable& operator=(Drawable&&) noexcept = default;

    double area() const { return self_->area(); }

private:
    struct Concept {
        virtual ~Concept() = default;
        virtual double area() const = 0;
        virtual std::unique_ptr<Concept> clone() const = 0;
    };

    template <typename T>
    struct Model final : Concept {
        explicit Model(T shape) : shape_(std::move(shape)) {}
        double area() const override { return shape_.area(); }
        std::unique_ptr<Concept> clone() const override {
            return std::make_unique<Model>(shape_);
        }
        T shape_;
    };

    std::unique_ptr<Concept> self_;
};`,
      },
      {
        type: "p",
        text: "clone 是值语义的关键。unique_ptr 让包装器默认可移动但不可拷贝；一旦希望它像 int 一样可以复制，就必须在 Concept 里加一个返回新对象的虚函数，由 Model 复制自己。这样客户代码不需要知道 T 是否可拷贝：如果 T 不可拷贝，Model 的 clone 在实例化时才会编译失败，错误位置精确地落在使用处，而不是藏在某个 void* 里。反过来，如果包装器只需要移动语义，clone 可以省掉，析构函数与移动操作就足够。",
      },
      {
        type: "code",
        title: "异构容器与深拷贝",
        code: `std::vector<Drawable> shapes;
shapes.push_back(Circle{1.0});
shapes.push_back(Square{2.0});      // 不同类型，同一个容器

for (const Drawable& shape : shapes) {
    std::cout << shape.area() << '\\n';
}

Drawable copy = shapes[0];          // 调用 clone，两份独立状态`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "构造时用完美转发",
        text: "内层用 std::make_unique<Model<T>> 分配，外层构造函数用转发引用把参数原样交给 Model，避免多一次拷贝。用 remove_cvref_t 或 decay_t 去掉引用和 cv 限定，否则 Model<T&> 会保存引用，包装器的生命周期就不再独立。模板构造函数一定要约束掉自身类型，否则它会抢走拷贝构造的调用，把一个包装器再包一层。",
      },
      {
        type: "h",
        text: "标准库已经替你擦好了",
      },
      {
        type: "table",
        headers: ["设施", "擦除的是什么", "是否要求公共接口", "拷贝语义", "典型开销"],
        rows: [
          ["std::function", "可调用对象的类型与状态", "是（调用签名）", "可拷贝", "间接调用，可能堆分配"],
          ["std::any", "任意可拷贝类型", "否", "可拷贝", "可能堆分配，取回时检查类型"],
          ["std::variant", "封闭的类型集合", "否", "成员可拷贝则可拷贝", "无堆分配，按最大成员占空间"],
          ["抽象基类", "派生类型", "是（虚函数表）", "需手写 clone", "vptr 与间接调用"],
        ],
      },
      {
        type: "p",
        text: "std::function 的容量通常只有几个指针大小，小对象直接存在内部缓冲区（SBO），大对象才堆分配；标准并不保证这一点，所以不要在热路径上假设「一定不分配」。它要求可调用对象可拷贝，move-only 的 lambda 装不进去。std::any 保存的是值，因此类型必须可拷贝构造，取回时用 any_cast：指针版本失败返回空指针，值版本失败抛 std::bad_any_cast。",
      },
      {
        type: "code",
        title: "std::any 的两种取回方式",
        code: `#include <any>
#include <iostream>
#include <string>

std::any payload = std::string("native");

if (auto* text = std::any_cast<std::string>(&payload)) {
    std::cout << text->size() << '\\n';    // 6
}

try {
    std::cout << std::any_cast<int>(payload) << '\\n';
} catch (const std::bad_any_cast&) {
    std::cout << "type mismatch\\n";
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "擦除是有价格的",
        text: "类型擦除把一部分编译期能做的检查推迟到运行期，也把内联机会让给了间接调用。每次调用至少多一次指针解引用，构造时可能多一次堆分配，调试器里看到的是 Model<Circle> 而不是 Circle，错误信息也更绕。性能敏感的循环里先考虑模板或 std::variant；只有确实需要运行期决定类型，或者需要对外隐藏实现时，才值得付出这笔开销。",
      },
      {
        type: "p",
        text: "选择可以按类型集合是否封闭来划分。集合封闭且数量有限，std::variant 配 std::visit 最合适：没有堆分配，编译器还能检查分支是否覆盖。集合开放、实现来自插件或用户回调，std::function 与手工类型擦除更合适。需要跨 ABI 边界暴露稳定接口时，抽象基类加虚函数仍然最容易控制布局。三者并不互斥：一个类型擦除的包装器内部，完全可以用 variant 做小对象优化，把常见类型直接存在栈上。",
      },
    ],
    exercise: {
      title: "实现可组合的类型擦除流水线",
      brief:
        "手写一个值语义的 Op 包装器，用 Concept 与 Model 擦掉具体算子类型，把加法、乘法与钳制装进同一个 vector，再按顺序作用到每个查询值上。",
      requirements: [
        "Op 提供 apply 与 label，内部用私有的 Concept 与 Model 完成类型擦除",
        "Op 可拷贝，拷贝时通过 clone 深拷贝内部对象；同时支持移动",
        "支持三种算子：A d 加法、M f 乘法、C lo hi 钳制",
        "第一行是算子个数 n，随后 n 行算子，再读查询个数 q 与 q 个整数",
        "先输出一行 ops（竖线分隔的 label），再逐行输出 case1=、case2= 等结果",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>

class Op {
public:
    template <typename T, typename = std::enable_if_t<!std::is_same_v<std::decay_t<T>, Op>>>
    Op(T&& op) : self_(std::make_unique<Model<std::decay_t<T>>>(std::forward<T>(op))) {}

    Op(const Op& other) : self_(other.self_ ? other.self_->clone() : nullptr) {}

    Op& operator=(const Op& other) {
        if (this != &other) {
            self_ = other.self_ ? other.self_->clone() : nullptr;
        }
        return *this;
    }

    Op(Op&&) noexcept = default;
    Op& operator=(Op&&) noexcept = default;
    ~Op() = default;

    long long apply(long long value) const { return self_->apply(value); }
    std::string label() const { return self_->label(); }

private:
    struct Concept {
        virtual ~Concept() = default;
        virtual long long apply(long long value) const = 0;
        virtual std::string label() const = 0;
        // TODO: 声明 clone
        virtual std::unique_ptr<Concept> clone() const = 0;
    };

    template <typename T>
    struct Model final : Concept {
        explicit Model(T op) : op_(std::move(op)) {}

        long long apply(long long value) const override { return op_(value); }
        std::string label() const override { return op_.label(); }
        std::unique_ptr<Concept> clone() const override {
            return std::make_unique<Model>(op_);
        }

        T op_;
    };

    std::unique_ptr<Concept> self_;
};

struct Add {
    int delta = 0;
    long long operator()(long long value) const { return value + delta; }
    std::string label() const { return "add " + std::to_string(delta); }
};

struct Mul {
    int factor = 1;
    long long operator()(long long value) const {
        (void)value;
        return 0;   // TODO: 返回乘法结果
    }
    std::string label() const { return "mul " + std::to_string(factor); }
};

struct Clamp {
    int low = 0;
    int high = 0;
    long long operator()(long long value) const {
        (void)value;
        return 0;   // TODO: 钳制到 [low, high]
    }
    std::string label() const {
        return "clamp " + std::to_string(low) + ".." + std::to_string(high);
    }
};

long long run(std::vector<Op> pipeline, long long value) {
    for (const Op& op : pipeline) {
        value = op.apply(value);
    }
    return value;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Op> pipeline;
    for (int i = 0; i < n; ++i) {
        char kind = 'A';
        std::cin >> kind;
        if (kind == 'A') {
            int delta = 0;
            std::cin >> delta;
            pipeline.emplace_back(Add{delta});
        } else if (kind == 'M') {
            int factor = 1;
            std::cin >> factor;
            pipeline.emplace_back(Mul{factor});
        } else {
            int low = 0;
            int high = 0;
            std::cin >> low >> high;
            pipeline.emplace_back(Clamp{low, high});
        }
    }

    std::cout << "ops=";
    for (std::size_t i = 0; i < pipeline.size(); ++i) {
        if (i != 0) std::cout << " | ";
        std::cout << pipeline[i].label();
    }
    std::cout << '\\n';

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        long long value = 0;
        std::cin >> value;
        std::cout << "case" << (i + 1) << '=' << run(pipeline, value) << '\\n';
    }
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>

class Op {
public:
    template <typename T, typename = std::enable_if_t<!std::is_same_v<std::decay_t<T>, Op>>>
    Op(T&& op) : self_(std::make_unique<Model<std::decay_t<T>>>(std::forward<T>(op))) {}

    Op(const Op& other) : self_(other.self_ ? other.self_->clone() : nullptr) {}

    Op& operator=(const Op& other) {
        if (this != &other) {
            self_ = other.self_ ? other.self_->clone() : nullptr;
        }
        return *this;
    }

    Op(Op&&) noexcept = default;
    Op& operator=(Op&&) noexcept = default;
    ~Op() = default;

    long long apply(long long value) const { return self_->apply(value); }
    std::string label() const { return self_->label(); }

private:
    struct Concept {
        virtual ~Concept() = default;
        virtual long long apply(long long value) const = 0;
        virtual std::string label() const = 0;
        virtual std::unique_ptr<Concept> clone() const = 0;
    };

    template <typename T>
    struct Model final : Concept {
        explicit Model(T op) : op_(std::move(op)) {}

        long long apply(long long value) const override { return op_(value); }
        std::string label() const override { return op_.label(); }
        std::unique_ptr<Concept> clone() const override {
            return std::make_unique<Model>(op_);
        }

        T op_;
    };

    std::unique_ptr<Concept> self_;
};

struct Add {
    int delta = 0;
    long long operator()(long long value) const { return value + delta; }
    std::string label() const { return "add " + std::to_string(delta); }
};

struct Mul {
    int factor = 1;
    long long operator()(long long value) const { return value * factor; }
    std::string label() const { return "mul " + std::to_string(factor); }
};

struct Clamp {
    int low = 0;
    int high = 0;
    long long operator()(long long value) const {
        if (value < low) return low;
        if (value > high) return high;
        return value;
    }
    std::string label() const {
        return "clamp " + std::to_string(low) + ".." + std::to_string(high);
    }
};

long long run(std::vector<Op> pipeline, long long value) {
    for (const Op& op : pipeline) {
        value = op.apply(value);
    }
    return value;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Op> pipeline;
    pipeline.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        char kind = 'A';
        std::cin >> kind;
        if (kind == 'A') {
            int delta = 0;
            std::cin >> delta;
            pipeline.emplace_back(Add{delta});
        } else if (kind == 'M') {
            int factor = 1;
            std::cin >> factor;
            pipeline.emplace_back(Mul{factor});
        } else {
            int low = 0;
            int high = 0;
            std::cin >> low >> high;
            pipeline.emplace_back(Clamp{low, high});
        }
    }

    std::cout << "ops=";
    for (std::size_t i = 0; i < pipeline.size(); ++i) {
        if (i != 0) std::cout << " | ";
        std::cout << pipeline[i].label();
    }
    std::cout << '\\n';

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        long long value = 0;
        std::cin >> value;
        std::cout << "case" << (i + 1) << '=' << run(pipeline, value) << '\\n';
    }
    return 0;
}`,
      hint:
        "Concept 是唯一知道接口的地方，Model 是唯一知道 T 的地方，外层只持有 unique_ptr<Concept>。clone 返回新的 Model 副本，拷贝构造与拷贝赋值都走它。run 按值接收 vector，正好验证深拷贝：如果 clone 写错，这里会露馅。",
      success:
        "你写出了一件工业级的类型擦除包装器：对外是值类型，对内是多态，扩容与拷贝都不需要调用方了解实现细节。",
      tests: [
        {
          name: "加法与乘法组合",
          stdin: "3\nA 2\nM 3\nA -1\n3\n4 10 -5\n",
          expected: "ops=add 2 | mul 3 | add -1\ncase1=17\ncase2=35\ncase3=-10\n",
        },
        {
          name: "钳制改变后续结果",
          stdin: "3\nA 10\nC -10 10\nM 2\n2\n100 -100\n",
          expected: "ops=add 10 | clamp -10..10 | mul 2\ncase1=20\ncase2=-20\n",
        },
        {
          name: "单算子负数乘法",
          stdin: "1\nM -2\n2\n3 0\n",
          expected: "ops=mul -2\ncase1=-6\ncase2=0\n",
        },
        {
          name: "综合：长流水线与 64 位结果",
          stdin: "5\nA 1000000\nM 1000\nA 7\nM -1\nA 3\n2\n1 -2\n",
          expected:
            "ops=add 1000000 | mul 1000 | add 7 | mul -1 | add 3\ncase1=-1000001004\ncase2=-999998004\n",
        },
        {
          name: "综合：钳制顺序与多次截断",
          stdin: "6\nC -50 50\nM -3\nA 20\nC 0 1000000000\nM 1000\nA -7\n3\n0 49 -49\n",
          expected:
            "ops=clamp -50..50 | mul -3 | add 20 | clamp 0..1000000000 | mul 1000 | add -7\ncase1=19993\ncase2=-7\ncase3=166993\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "小对象优化与分配次数",
      },
      {
        type: "p",
        text: "std::function 与主流类型擦除实现都会做小对象优化：可调用对象足够小且可平凡移动时，直接存进内部缓冲区，不调用 operator new。但标准没有规定阈值，libstdc++ 与 libc++ 的缓冲区大小不同，MSVC 又不一样；带捕获的 lambda 只要超过阈值就会分配。可以把这条规律用在设计上：回调捕获尽量少、尽量小，或者干脆把状态放到外部，让 std::function 只捕获一个指针。",
      },
      {
        type: "code",
        title: "捕获大小决定是否分配",
        code: `#include <array>
#include <functional>
#include <string>

std::string text = "native";

// 只捕获一个引用：通常落在小对象缓冲区里，不发生堆分配
std::function<void()> small = [&text] { std::cout << text; };

// 按值捕获一个大对象：通常超过缓冲区，发生堆分配
std::array<char, 64> buffer{};
std::function<void()> large = [buffer] { (void)buffer; };`,
      },
    ],
    quiz: [
      {
        q: "手工类型擦除的包装器为什么通常需要在 Concept 里声明 clone？",
        options: [
          "clone 用于在运行期识别具体类型",
          "unique_ptr 只提供移动，值语义的拷贝构造需要由 Model 复制自己",
          "clone 可以避免虚函数调用，从而提升性能",
          "clone 让包装器可以保存引用而不是值",
        ],
        answer: 1,
        explanation:
          "包装器内部只有一个 unique_ptr<Concept>，拷贝构造没法直接复制它指向的对象，因为基类不知道具体类型。clone 在 Model 层完成真正的复制，外层拷贝构造调用它即可获得独立的深拷贝。识别类型要靠 RTTI，clone 也不是为了绕过虚调用。",
      },
      {
        q: "std::any 与 std::variant 的关键区别是什么？",
        options: [
          "any 不支持拷贝，variant 支持拷贝",
          "variant 一定发生堆分配，any 不会",
          "any 只能用 any_cast 读取，variant 不能配合 visit 使用",
          "any 接受任意可拷贝类型并在运行期检查类型，variant 的类型集合在编译期封闭",
        ],
        answer: 3,
        explanation:
          "std::any 是开放集合，内部擦除类型，取回时用 any_cast 做运行期检查；std::variant 是封闭集合，类型在编译期列出，用 visit 访问且不会堆分配。两者都要求所存类型可拷贝（variant 的成员可拷贝即可）。",
      },
    ],
    interview: [
      {
        q: "请描述一个值语义类型擦除包装器的内部结构，以及 clone 在其中扮演的角色。",
        a: "外层是普通值类型，只持有一个 unique_ptr<Concept>，对外暴露固定接口；Concept 是私有抽象基类，声明接口、虚析构与 clone；Model<T> 是模板实现，保存具体的 T 并把调用转发给它。模板构造函数把任意满足接口的类型包进 Model，调用方完全看不到 T。clone 让值语义成立：拷贝构造和拷贝赋值通过 clone 得到一份新的 Model 副本，而不是共享指针；move 操作默认转移 unique_ptr，不产生分配。代价是每次拷贝都可能分配，且调用经过一次间接跳转。",
      },
      {
        q: "std::function 在性能敏感代码里有哪些坑？你会如何替代？",
        a: "坑主要有三：小对象优化不被标准保证，捕获稍大就堆分配；调用是间接的，通常无法内联，热循环里开销明显；它要求可调用对象可拷贝，move-only 的 lambda 与捕获 unique_ptr 的闭包装不进去。替代方案按场景选：回调只需要在调用期间有效时，用非拥有的 function_ref 视图（C++26 的 std::function_ref 或各家已有的实现），完全避免分配；类型集合封闭时用 variant 加 visit；模板参数直接接收可调用类型，能内联且零开销，代价是接口变成模板；需要跨 ABI 或运行期替换时，才回到 std::function，并把捕获控制在一个指针以内。",
      },
    ],
  },
];
