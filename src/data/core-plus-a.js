export const CORE_PLUS_A_LESSONS = [
  {
    id: "scope-lifetime",
    trackId: "core",
    title: "作用域与生命周期：名字消失之后，对象还在吗",
    subtitle: "把「看得见」和「还活着」拆成两条时间线，悬垂与析构就不再神秘。",
    difficulty: 2,
    minutes: 34,
    tags: ["scope", "lifetime", "storage-duration", "dangling", "raii"],
    objectives: [
      "区分作用域（名字可见性）与生命周期（对象存活期）",
      "说出自动、静态、线程与动态四种存储期的起止时机",
      "识别返回局部引用、引用临时对象等悬垂写法",
      "用 RAII 与析构顺序解释资源为什么能自动释放",
    ],
    concepts: [
      {
        type: "p",
        text: "作用域回答的是「这个名字在这里能不能被看见」，生命周期回答的是「这个对象在这里还存不存在」。两者经常重合，却不是同一件事：局部变量在右花括号处离开作用域，析构函数随即执行；而通过引用或指针逃出去的名字，仍可能在别处指向一块已经失效的存储。例如函数返回的引用、类成员保存的指针，都可能让一个名字活得比对象更久。把这两条时间线分开画，绝大多数悬垂问题都会现形。更准确地说，作用域在翻译期就确定，编译器用它做名字查找和重载解析；生命周期要等程序跑起来才展开，由构造与析构的时机决定。",
      },
      {
        type: "h",
        text: "作用域是编译期的名字可见范围",
      },
      {
        type: "code",
        title: "遮蔽与名字查找",
        code: `int main() {
    int value = 1;              // 外层 value
    {
        int value = 2;          // 遮蔽：内层是另一个对象
        std::cout << value;     // 2
    }                           // 内层 value 析构
    std::cout << value;         // 1

    for (int i = 0; i < 3; ++i) {
        // i 的作用域只到循环体结束
    }
    // 这里既看不到 i，也看不到循环体里的名字
}`,
      },
      {
        type: "p",
        text: "名字查找从最内层作用域逐层向外，找到即停；因此内层同名变量会完整遮住外层，而不是「合并」或「覆盖」。遮蔽偶尔能让代码更短，但读代码的人必须在脑子里维护一张栈，代价通常不划算，打开 -Wshadow 往往能省下几次代码评审。另外，局部变量按声明顺序初始化，析构则按声明的逆序进行；类的成员同样按声明顺序初始化，与初始化列表的书写顺序无关，写反了可能读到未初始化值，这是未定义行为。调试时若看到某个变量突然变成垃圾值，先检查它所在块是否已经结束，而不是怀疑编译器。",
      },
      {
        type: "h",
        text: "生命周期由存储期决定",
      },
      {
        type: "table",
        headers: ["存储期", "开始", "结束", "典型对象"],
        rows: [
          ["自动", "进入声明所在块", "离开块（含异常展开）", "局部变量、函数参数"],
          ["静态", "程序启动前或首次经过声明", "程序结束", "全局变量、static 局部变量"],
          ["线程", "线程启动", "线程结束", "thread_local 变量"],
          ["动态", "new 或 malloc 成功", "delete、free 或进程结束", "堆对象、容器内部缓冲区"],
        ],
      },
      {
        type: "code",
        title: "静态局部变量只初始化一次",
        code: `int& call_counter() {
    static int calls = 0;   // 首次执行到这里时初始化，线程安全
    return ++calls;
}

void prepare() {
    static int ready = compute();  // 延迟到第一次调用
    (void)ready;
}

thread_local int tls = 0;          // 每个线程各有一份
int* heap = new int(7);            // 动态存储期，delete 才结束
delete heap;`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "返回局部变量的引用",
        text: "int& bad() { int x = 1; return x; } 返回的是栈上对象，函数一返回存储就结束，调用方拿到的是悬垂引用。返回 const 引用绑定临时对象同样危险：临时对象只活到创建它的完整表达式结束，不会因为函数返回而延长。编译器可能不会报错，ASan 的 stack-use-after-scope 才有机会抓住它。GCC 与 Clang 的 -Wreturn-local-addr 能在编译期抓住最直接的返回局部变量地址或引用的写法。",
      },
    ],
    exercise: {
      title: "作用域栈：让名字的生死可执行",
      brief:
        "实现一个迷你作用域解释器：维护作用域栈，处理 let、{、} 与 print 查询。它把「遮蔽」和「绑定随作用域结束」变成可观察的输出。",
      requirements: [
        "用 vector<unordered_map<string,int>> 维护作用域栈，初始含一个全局作用域",
        "let <name> <value> 只写入当前最内层作用域，同层同名直接覆盖",
        "print <name> 从内到外查找，输出 <name>=<value>；未找到输出 <name>=?",
        "} 弹出最内层作用域；只剩全局作用域时输出 error: scope underflow",
        "读到 end 停止；除 print 结果与错误外不输出任何内容",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

int main() {
    std::vector<std::unordered_map<std::string, int>> scopes(1);

    std::string command;
    while (std::cin >> command) {
        if (command == "end") break;

        if (command == "{") {
            scopes.emplace_back();
        } else if (command == "}") {
            // TODO: 只剩全局作用域时输出 error: scope underflow，否则弹出
        } else if (command == "let") {
            // TODO: 读取 name 与 value，写入当前最内层作用域
        } else if (command == "print") {
            // TODO: 从内到外查找，输出 name=value 或 name=?
        }
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

int main() {
    std::vector<std::unordered_map<std::string, int>> scopes(1);

    std::string command;
    while (std::cin >> command) {
        if (command == "end") break;

        if (command == "let") {
            std::string name;
            int value = 0;
            std::cin >> name >> value;
            scopes.back()[name] = value;
        } else if (command == "{") {
            scopes.emplace_back();
        } else if (command == "}") {
            if (scopes.size() == 1) {
                std::cout << "error: scope underflow\\n";
            } else {
                scopes.pop_back();
            }
        } else if (command == "print") {
            std::string name;
            std::cin >> name;
            bool found = false;
            int value = 0;
            for (auto it = scopes.rbegin(); it != scopes.rend(); ++it) {
                const auto hit = it->find(name);
                if (hit != it->end()) {
                    found = true;
                    value = hit->second;
                    break;
                }
            }
            std::cout << name << '=';
            if (found) {
                std::cout << value;
            } else {
                std::cout << '?';
            }
            std::cout << '\\n';
        }
    }
    return 0;
}`,
      hint: "查找时用 reverse_iterator 从 scopes.rbegin() 开始，找到就 break；let 直接写 scopes.back()[name]。作用域栈的深度天然对应嵌套层数。",
      success: "你已经把「名字可见性」变成可执行模型。下一步把计算本身也提前到编译期。",
      tests: [
        {
          name: "遮蔽与回溯",
          stdin: "let a 1\nlet b 2\n{\n  let a 10\n  print a\n  print b\n}\nprint a\nend\n",
          expected: "a=10\nb=2\na=1\n",
        },
        {
          name: "内层绑定随作用域结束",
          stdin: "{\n  let x 7\n  print x\n}\nprint x\nend\n",
          expected: "x=7\nx=?\n",
        },
        {
          name: "同层覆盖与三层嵌套",
          stdin:
            "let n 1\n{\n  let n 2\n  {\n    let n 3\n    print n\n    let n 4\n    print n\n  }\n  print n\n}\nprint n\nend\n",
          expected: "n=3\nn=4\nn=2\nn=1\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "析构顺序、RAII 与异常安全" },
      {
        type: "p",
        text: "局部对象在离开作用域时按声明的逆序析构，成员按声明逆序析构，基类在派生类之后析构。这个顺序不是随意规定：后构造的对象可能依赖先构造的对象，逆序销毁保证依赖仍然有效。RAII 正是把「释放」绑定到这个确定时刻：文件、锁、堆内存、JNI 局部引用都交给对象的析构函数，于是提前 return 和异常展开都不会漏掉清理。析构函数应当不抛异常；如果析构中可能失败，就把失败记录成状态，在显式的 close() 里处理。标准库的 std::lock_guard、std::unique_ptr、std::vector 都依赖这条规则：即使中途抛出异常，栈展开也会逐个调用析构函数。RAII 的另一个好处是让「资源」和「作用域」一一对应，评审时只需看对象的生存范围，就能判断释放路径是否完整。",
      },
      {
        type: "code",
        title: "构造与析构的逆序",
        code: `struct Trace {
    std::string name;
    ~Trace() { std::cout << "leave " << name << '\\n'; }
};

void run() {
    Trace a{"a"};
    Trace b{"b"};
    // 离开 run 时先输出 leave b，再输出 leave a
}`,
      },
      {
        type: "p",
        text: "临时对象的生命周期延长是最容易被忽略的细节。const T& 绑定到临时对象时，临时对象的寿命延长到引用的作用域；但这条规则不适用于「函数返回引用」，也不适用于把临时对象绑定到类的引用成员——成员初始化结束后临时对象就销毁，成员立刻悬垂。范围 for 的 range 表达式生命周期在 C++20 与 C++23 之间有差异，跨标准写库代码时应显式把容器存成局部变量，而不是依赖延长。例如 struct S { const std::string& ref; }; 用临时 string 构造 S，构造完成后成员立刻悬垂，这是编译器和静态分析都很难完全拦住的一类错误。把临时对象传给 const 引用参数是安全的，因为临时对象活到整个调用结束；但若函数把引用存起来，调用结束就悬垂。同一条规则也解释了为什么 lambda 捕获引用时必须保证被捕获对象存活到调用时刻。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用工具而不是直觉检查生命周期",
        text: "AddressSanitizer 的 stack-use-after-scope 能发现返回局部变量的引用；-Wdangling-field、-Wdangling-gsl 能提示部分成员悬垂；UBSan 对空指针与对齐问题更敏感。把 -fsanitize=address,undefined 加进调试构建，比背诵规则更可靠。libstdc++ 的 _GLIBCXX_DEBUG 与 libc++ 的 _LIBCPP_DEBUG 还能检查迭代器越界与失效。生命周期 bug 往往在优化开启后才显现，调试构建下内存还没被复用，现象会骗人。",
      },
    ],
    quiz: [
      {
        q: "以下哪一项正确描述了「作用域」与「生命周期」的关系？",
        options: [
          "作用域结束一定意味着对象析构，二者等价",
          "生命周期结束一定意味着名字不可见",
          "对象可以在作用域结束后仍然存活，例如通过指针访问堆对象",
          "作用域是运行期概念，生命周期是编译期概念",
        ],
        answer: 2,
        explanation:
          "作用域是编译期的名字可见性，生命周期是运行期的对象存活期。堆对象在 delete 之前一直存活，即使创建它的指针早已离开作用域；反过来，名字可见也不保证对象仍然有效，悬垂引用就是例子。",
      },
      {
        q: "函数内的 static 局部变量 calls 在什么时候初始化？",
        options: [
          "每次函数调用时",
          "程序启动时，无论函数是否被调用",
          "第一次执行到该声明时，且只初始化一次",
          "每次进入作用域时重新初始化",
        ],
        answer: 2,
        explanation:
          "静态局部变量采用延迟初始化：首次经过声明时初始化，C++11 起该初始化是线程安全的；销毁发生在程序结束时，而不是离开函数时。",
      },
    ],
    interview: [
      {
        q: "为什么局部对象的析构顺序是构造的逆序？",
        a: "后构造的对象可能持有先构造对象的引用或依赖其资源，逆序销毁能保证依赖在被依赖者之前消失。语言还保证成员按声明逆序析构、基类在派生类之后析构，这样析构函数访问自己的成员和基类子对象时它们仍然有效。",
      },
      {
        q: "返回 const std::string& 绑定一个临时 string，会发生什么？",
        a: "临时对象在创建它的完整表达式结束时销毁，而函数返回的引用不会延长它的寿命；调用方拿到的是悬垂引用，之后任何读取都是未定义行为。const 引用延长寿命只适用于直接绑定到临时对象的引用变量，不适用于函数返回值。",
      },
    ],
  },
  {
    id: "constexpr-basics",
    trackId: "core",
    title: "constexpr：把计算提前到编译期",
    subtitle: "从 const 到 consteval，分清「只读」「可编译期求值」与「必须编译期求值」。",
    difficulty: 2,
    minutes: 32,
    tags: ["constexpr", "consteval", "static_assert", "编译期", "常量表达式"],
    objectives: [
      "区分 const、constexpr、consteval 与 constinit 的约束",
      "写出能在编译期求值的函数并覆盖边界输入",
      "用 static_assert 把关键不变量固化在编译期",
      "判断一段代码为什么不能出现在常量表达式里",
    ],
    concepts: [
      {
        type: "p",
        text: "const 表示「通过这个接口不能修改」，它并不承诺值在编译期已知：const int n = read(); 完全合法。constexpr 表示「可以出现在常量表达式里」：constexpr 变量必须由常量表达式初始化，因此它的值在编译期就确定。正因如此，constexpr 变量可以用于数组长度、模板非类型实参和 case 标号，而普通 const 变量不行。把「只读」和「编译期可知」混为一谈，是理解 constexpr 的第一道坎。反过来，constexpr 变量一定是 const，但 const 变量不一定能用于常量表达式；数组长度、模板实参、case 标号这些位置只认后者。",
      },
      {
        type: "code",
        title: "const、constexpr、consteval 与 constinit",
        code: `const int runtime = read();       // 只读，但编译期未知
constexpr int kSize = 16;         // 编译期已知

constexpr int square(int x) { return x * x; }
static_assert(square(4) == 16);

consteval int must_be_constant(int x) { return x * 2; }
// must_be_constant(runtime);      // 错误：实参不是常量表达式

constinit static int g = square(3);  // 初始化在编译期，变量本身可改
g += 1;`,
      },
      {
        type: "h",
        text: "常量表达式允许什么",
      },
      {
        type: "list",
        items: [
          "字面量、constexpr 变量、枚举值，以及由它们组成的运算",
          "constexpr 函数在实参均为常量表达式时的调用",
          "不涉及未定义行为的算术、比较、逻辑与位运算",
          "满足字面类型要求的对象：析构平凡、没有虚函数等",
          "C++20 起允许 constexpr 函数内使用 new 与 delete，但分配必须在同一次求值内释放",
          "对 constexpr 变量取地址或绑定引用时，目标必须具有静态存储期，且在同一次求值内有效",
        ],
      },
      {
        type: "p",
        text: "constexpr 函数不是「只能编译期调用」：同一份代码既能编译期求值，也能在运行期调用，是否提前计算取决于上下文。这个设计让「编译期校验 + 运行期复用」成为可能。编译期求值中的错误是编译错误，这反而是优势：越界、溢出、非法移位在构建阶段就暴露，而不是等到线上。判断标准不是函数有没有写 constexpr，而是这次调用的实参和求值过程是否都满足常量表达式的要求。编译器是否真的在编译期求值，可以用 static_assert 或把结果放进常量表达式来验证；只写 constexpr 不保证一定提前计算。",
      },
      {
        type: "table",
        headers: ["关键字", "含义", "变量可变", "求值时机"],
        rows: [
          ["const", "只读视图", "否（经该名字）", "运行期或编译期"],
          ["constexpr", "可用于常量表达式", "否", "能编译期就编译期，否则退化为运行期"],
          ["consteval", "立即函数，必须编译期调用", "不适用", "只能编译期"],
          ["constinit", "初始化必须是常量表达式", "可以", "初始化在编译期"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "编译期求值不是免费的",
        text: "constexpr 循环会参与模板实例化和常量求值，显著增加编译时间和常量求值内存；在头文件里放大型 constexpr 表，还会让每个包含它的翻译单元都重复计算与存储。小表适合 constexpr，大表更适合用脚本生成源文件并加构建缓存。把常量求值限制在真正需要校验的小范围，是控制编译时间最直接的手段。如果发现编译时间异常增长，先用 -ftime-report 定位是模板实例化还是常量求值。",
      },
      {
        type: "code",
        title: "用 static_assert 锁住结果",
        code: `constexpr int count_primes(int limit) {
    int count = 0;
    for (int n = 2; n <= limit; ++n) {
        bool prime = true;
        for (int d = 2; d * d <= n; ++d) {
            if (n % d == 0) { prime = false; break; }
        }
        if (prime) ++count;
    }
    return count;
}

static_assert(count_primes(100) == 25);
static_assert(count_primes(1) == 0);`,
      },
    ],
    exercise: {
      title: "编译期质数表",
      brief:
        "实现三个 constexpr 函数，让质数统计既能在 static_assert 中编译期验证，也能在运行期查询。输入 n，输出不超过 n 的质数个数、最大质数与总和。",
      requirements: [
        "实现 constexpr bool is_prime(int)，正确处理 n < 2、2 与偶数",
        "实现 constexpr int count_primes(int) 与 constexpr long long sum_primes(int)",
        "至少写一条 static_assert 验证 count_primes(100) == 25",
        "读取 n，依次输出 count、largest、sum 三行",
        "没有质数时 largest 输出 none",
      ],
      starter: `#include <iostream>

constexpr bool is_prime(int n) {
    // TODO: 处理 n < 2、偶数，再试除到 d * d <= n
    return false;
}

constexpr int count_primes(int limit) {
    // TODO: 统计 [2, limit] 中的质数
    return 0;
}

constexpr long long sum_primes(int limit) {
    // TODO: 对 [2, limit] 中的质数求和
    return 0;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    // TODO: 计算 count、sum、largest，并输出三行

    return 0;
}`,
      solution: `#include <iostream>

constexpr bool is_prime(int n) {
    if (n < 2) return false;
    if (n % 2 == 0) return n == 2;
    for (int divisor = 3; divisor * divisor <= n; divisor += 2) {
        if (n % divisor == 0) return false;
    }
    return true;
}

constexpr int count_primes(int limit) {
    int count = 0;
    for (int value = 2; value <= limit; ++value) {
        if (is_prime(value)) ++count;
    }
    return count;
}

constexpr long long sum_primes(int limit) {
    long long sum = 0;
    for (int value = 2; value <= limit; ++value) {
        if (is_prime(value)) sum += value;
    }
    return sum;
}

static_assert(is_prime(97));
static_assert(count_primes(100) == 25);
static_assert(sum_primes(10) == 17);

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    const int count = count_primes(n);
    const long long sum = sum_primes(n);

    int largest = 0;
    for (int value = n; value >= 2; --value) {
        if (is_prime(value)) {
            largest = value;
            break;
        }
    }

    std::cout << "count: " << count << '\\n';
    std::cout << "largest: ";
    if (largest == 0) {
        std::cout << "none";
    } else {
        std::cout << largest;
    }
    std::cout << '\\n';
    std::cout << "sum: " << sum << '\\n';
    return 0;
}`,
      hint: "先处理 n < 2 与 n == 2，再只枚举奇数因子，循环条件写 divisor * divisor <= n。static_assert 放在函数定义之后，才能使用它们。",
      success: "你已让同一份代码在编译期和运行期都成立，并且用断言锁住了结果。下一步把有限取值收进类型。",
      tests: [
        { name: "十以内质数", stdin: "10\n", expected: "count: 4\nlargest: 7\nsum: 17\n" },
        { name: "最小质数边界", stdin: "2\n", expected: "count: 1\nlargest: 2\nsum: 2\n" },
        { name: "没有质数", stdin: "1\n", expected: "count: 0\nlargest: none\nsum: 0\n" },
      ],
    },
    deepDive: [
      { type: "h", text: "编译期求值的边界：指针、分配与异常" },
      {
        type: "p",
        text: "常量表达式里的指针只能指向静态存储期对象、空指针或同一次求值中创建的临时对象；取局部变量地址会让表达式立刻失去常量性。reinterpret_cast、对 union 非活跃成员的读取、dynamic_cast 多态类型等也都被排除。C++20 允许 constexpr 函数使用 new，但要求分配与释放在同一次常量求值内配对，否则表达式不是常量表达式。这也解释了为什么同一个函数在编译期能算、在运行期调用时却可能触发断言：两条路径共享代码，但检查时机不同。常量求值对浮点也有约束：涉及舍入模式或环境访问的运算通常不能在编译期完成，跨平台一致性要求高时应改用整数定点。",
      },
      {
        type: "code",
        title: "哪些写法无法成为常量表达式",
        code: `int local = 3;
// constexpr int a = local;          // 错误：local 不是常量表达式
// constexpr int* p = &local;        // 错误：不能取自动变量地址

constexpr int* q = nullptr;           // 可以
static int global = 7;
constexpr int* r = &global;           // 可以：静态存储期

// constexpr int f() { throw 1; }     // 常量求值中抛异常，非良构
constexpr int g() { return 1; }       // 可以`,
      },
      {
        type: "table",
        headers: ["限制", "原因", "替代"],
        rows: [
          ["读取非 constexpr 变量", "值在编译期未知", "改为参数或 constexpr 变量"],
          ["取局部变量地址", "地址随调用变化", "用索引或静态存储期对象"],
          ["reinterpret_cast", "结果依赖具体平台", "用 std::bit_cast（C++20）"],
          ["未定义行为", "常量求值必须合法", "先修边界，再谈编译期"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "把大计算留在运行期",
        text: "consteval 适合做格式串、配置项、协议字段的编译期校验：错误在构建时就出现，且不会进入二进制。大表生成则更适合独立脚本，避免每个翻译单元重复求值。用 -ftime-report 可以看到常量求值占用的编译时间。延伸追问一：if constexpr 与 constexpr 函数是一回事吗？不是，if constexpr 是编译期分支，丢弃的分支不会被实例化，常用于模板；constexpr 函数描述的是「可以编译期求值」的能力。追问二：编译期除零会怎样？它让表达式不再是常量表达式，触发编译错误，而不是产生运行时陷阱。追问三：constexpr 变量默认具有内部链接吗？命名空间作用域的 constexpr 变量隐含 const，因而默认内部链接，需要跨翻译单元共享时加 inline。追问四：consteval 函数能调用 constexpr 函数吗？可以，反之则不行。",
      },
    ],
    quiz: [
      {
        q: "constexpr 函数是否只能在编译期调用？",
        options: [
          "是，constexpr 函数不能运行期调用",
          "否，同一函数可以运行期调用，取决于实参是否为常量表达式",
          "只在开启优化时可以在运行期调用",
          "只有 consteval 函数可以运行期调用",
        ],
        answer: 1,
        explanation:
          "constexpr 描述的是能力而非限制：实参是常量表达式且上下文要求常量时，编译器在编译期求值；否则退化为普通函数调用。consteval 才是必须编译期求值。",
      },
      {
        q: "constinit 与 constexpr 的关键区别是什么？",
        options: [
          "constinit 要求变量只读，constexpr 不要求",
          "constinit 只要求初始化是常量表达式，变量之后可以修改",
          "constexpr 只能用于函数，constinit 只能用于变量",
          "两者完全等价，只是写法不同",
        ],
        answer: 1,
        explanation:
          "constinit 保证静态初始化在编译期完成，避免动态初始化顺序问题；它不要求变量不可变。constexpr 变量则既在编译期初始化，又不可修改。",
      },
    ],
    interview: [
      {
        q: "为什么 C++14 之后 constexpr 函数允许 if 和循环，而模板元编程时代要用递归？",
        a: "C++11 的 constexpr 函数体限制为单个 return 表达式，复杂逻辑只能靠递归模板在类型层面展开。C++14 放宽为允许局部变量、分支和循环，编译期计算可以写成普通命令式代码，可读性和编译速度都更好；模板递归仍然用于类型计算和需要类型分派的场景。",
      },
      {
        q: "编译期求值过程中发生未定义行为，会发生什么？",
        a: "该表达式不再是常量表达式，程序非良构，编译器必须给出诊断。这比运行期静默产生垃圾值更安全，也是用 constexpr 做边界校验的价值；但注意只有真正走到常量求值的路径才会检查，运行期调用仍需自己保证输入合法。",
      },
    ],
  },
  {
    id: "enum-switch",
    trackId: "core",
    title: "枚举与 switch：让非法状态难以表示",
    subtitle: "把字符串协议收进 enum class，再用穷尽分支换编译器一次检查。",
    difficulty: 2,
    minutes: 30,
    tags: ["enum-class", "switch", "optional", "状态机", "类型安全"],
    objectives: [
      "用 enum class 替代裸整数与字符串常量",
      "解释 switch 相比 if 链在枚举分发上的优势",
      "在输入边界把未知符号转换成 std::optional",
      "写出覆盖所有枚举值且能处理非法值的分支",
    ],
    concepts: [
      {
        type: "p",
        text: "当一组取值在概念上有限且互斥时，枚举比整数更能表达意图。enum class 把枚举名关进自己的作用域，并且拒绝隐式转换成 int：函数签名写成 Op，调用方就无法随手传一个 3 进来。编译器于是能在边界上替你检查，而不是等运行期落到一个没有处理的分支。枚举值本身是编译期常量，可以安全地用于 case 标号、数组大小和模板参数。枚举的每个值还有一个稳定的整数编号，默认从 0 递增；需要和外部协议对齐时，显式写出编号，别让插入新值悄悄改变旧值。",
      },
      {
        type: "code",
        title: "enum class 的基本形态",
        code: `enum class Op { Add, Sub, Mul, Div };
enum class Color : std::uint8_t { Red, Green, Blue };

// Op op = 1;                    // 错误：不会隐式转换
Op add = Op::Add;                // 必须写限定名
std::uint8_t raw = static_cast<std::uint8_t>(Color::Green);

// 与旧式枚举对比：Red 会泄漏到外层作用域，且可隐式转 int
enum LegacyColor { Red, Green, Blue };`,
      },
      {
        type: "table",
        headers: ["写法", "作用域", "隐式转 int", "可指定底层类型"],
        rows: [
          ["enum Color { Red };", "无，Red 泄漏到外层", "是", "是"],
          ["enum class Color { Red };", "有，必须写 Color::Red", "否", "是"],
          ["constexpr int kRed = 0;", "无", "是", "不适用"],
        ],
      },
      {
        type: "p",
        text: "switch 对枚举做整型提升后逐一比较，每个 case 标号必须是常量表达式。它比一长串 if 更适合枚举分发：分支只比较一次，编译器还能检查覆盖性。若漏掉某个枚举值且没有 default，GCC 与 Clang 的 -Wswitch 会警告；因此内部枚举建议不写 default，让新增枚举值在编译期立刻暴露。面向外部输入时，则先在边界把整数校验并转换成枚举，再进入无 default 的 switch。switch 的表达式只求值一次，这也是它比 if 链更高效的原因之一；if 链每层都要重新比较。如果枚举值来自外部，switch 的 default 就不是「多余」，而是唯一能兜住脏数据的地方。",
      },
      {
        type: "code",
        title: "穷尽 switch 与显式 fallthrough",
        code: `const char* name(Op op) {
    switch (op) {
        case Op::Add: return "add";
        case Op::Sub: return "sub";
        case Op::Mul: return "mul";
        case Op::Div: return "div";
    }
    return "unknown";   // 防御未来新增值
}

switch (op) {
    case Op::Add:
    case Op::Sub:
        std::puts("additive");
        break;
    case Op::Mul:
        [[fallthrough]];   // 明确告诉编译器这是故意的
    case Op::Div:
        std::puts("multiplicative");
        break;
}`,
      },
      {
        type: "p",
        text: "输入边界是枚举最容易出错的地方。字符、整数、JSON 字段都不是 Op，必须先解析：解析函数返回 std::optional<Op>，调用方用 if (!op) 处理未知输入，而不是把任意整数 static_cast 成枚举。解析函数只做字符串到枚举的映射，不掺杂业务判断，边界才清晰。边界函数应当返回错误码或 optional，而不是在解析失败时返回一个「看起来合法」的默认枚举，否则调用方无法区分。错误信息里带上原始符号，排查时能直接定位是哪个输入不合法。optional 把「可能没有合法值」写进类型，比用 -1 或空字符串当哨兵更难被忽略。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用魔法数字代替枚举",
        text: "协议里的数值必须稳定，所以枚举应显式指定底层值和编号；但业务代码内部不要反过来拿 int 当枚举用。函数参数一旦退化成 int，所有取值检查都只能靠运行期断言，类型系统帮不上忙。",
      },
      {
        type: "p",
        text: "枚举也是状态机的自然表示：Idle、Running、Stopped 三个状态配上 switch，每个事件的处理路径一目了然；非法转移在 default 里返回错误或断言。当每个状态还要携带不同数据时，再考虑用 std::variant 把状态与载荷绑定，而不是给枚举配一堆并行变量。状态机之外，枚举也适合做错误码与日志级别，但前提是取值集合真的有限。日志里打印枚举时，最好提供一个 to_string 函数，并用 switch 保证新增值不会打印成数字。",
      },
    ],
    exercise: {
      title: "四则运算：从字符到枚举",
      brief:
        "读取形如 a op b 的表达式，把运算符解析成 enum class Op，用穷尽 switch 计算。覆盖未知运算符与除零两条错误路径。",
      requirements: [
        "定义 enum class Op { Add, Sub, Mul, Div }",
        "实现 parse_op(char) 返回 std::optional<Op>，未知符号返回 nullopt",
        "实现 apply(Op, long long, long long) 返回 std::optional<long long>，除数为 0 返回 nullopt",
        "成功输出 result: <值>；未知运算符输出 error: unknown operator；除零输出 error: division by zero",
        "switch 覆盖全部枚举值，不使用魔法数字或字符串比较分发",
      ],
      starter: `#include <iostream>
#include <optional>

enum class Op { Add, Sub, Mul, Div };

std::optional<Op> parse_op(char symbol) {
    // TODO: 把 '+', '-', '*', '/' 映射到 Op，其它返回 std::nullopt
    (void)symbol;
    return std::nullopt;
}

std::optional<long long> apply(Op op, long long lhs, long long rhs) {
    // TODO: 用 switch 实现四则运算，除数为 0 返回 std::nullopt
    (void)op;
    (void)lhs;
    (void)rhs;
    return std::nullopt;
}

int main() {
    long long lhs = 0;
    long long rhs = 0;
    char symbol = 0;
    if (!(std::cin >> lhs >> symbol >> rhs)) {
        std::cout << "error: invalid input\\n";
        return 0;
    }

    // TODO: 解析运算符、处理未知运算符与除零、输出 result

    return 0;
}`,
      solution: `#include <iostream>
#include <optional>

enum class Op { Add, Sub, Mul, Div };

std::optional<Op> parse_op(char symbol) {
    switch (symbol) {
        case '+': return Op::Add;
        case '-': return Op::Sub;
        case '*': return Op::Mul;
        case '/': return Op::Div;
        default: return std::nullopt;
    }
}

std::optional<long long> apply(Op op, long long lhs, long long rhs) {
    switch (op) {
        case Op::Add: return lhs + rhs;
        case Op::Sub: return lhs - rhs;
        case Op::Mul: return lhs * rhs;
        case Op::Div:
            if (rhs == 0) return std::nullopt;
            return lhs / rhs;
    }
    return std::nullopt;
}

int main() {
    long long lhs = 0;
    long long rhs = 0;
    char symbol = 0;
    if (!(std::cin >> lhs >> symbol >> rhs)) {
        std::cout << "error: invalid input\\n";
        return 0;
    }

    const std::optional<Op> op = parse_op(symbol);
    if (!op) {
        std::cout << "error: unknown operator\\n";
        return 0;
    }
    if (*op == Op::Div && rhs == 0) {
        std::cout << "error: division by zero\\n";
        return 0;
    }

    const std::optional<long long> result = apply(*op, lhs, rhs);
    if (!result) {
        std::cout << "error: invalid input\\n";
        return 0;
    }
    std::cout << "result: " << *result << '\\n';
    return 0;
}`,
      hint: "先解析运算符，再特判除零，最后调用 apply。整数除法向零截断，-7 / 2 得到 -3，不是 -4。switch 里每个 case 直接 return，可以省掉 break。",
      success: "你已把字符协议收紧成类型，并把错误路径显式建模。下一步用位把多个布尔状态压进一个整数。",
      tests: [
        { name: "加法", stdin: "12 + 5\n", expected: "result: 17\n" },
        { name: "负数整除向零截断", stdin: "-7 / 2\n", expected: "result: -3\n" },
        { name: "除以零", stdin: "9 / 0\n", expected: "error: division by zero\n" },
      ],
    },
    deepDive: [
      { type: "h", text: "底层类型、ABI 与序列化" },
      {
        type: "p",
        text: "enum class 默认以 int 为底层类型，但标准只规定它要能容纳所有枚举值，并未要求固定大小。跨进程、跨语言传输时，应显式指定 std::uint8_t 之类的底层类型，并把数值写进协议，而不是直接 dump 枚举对象的内存。指定底层类型还有两个好处：结构体布局稳定，sizeof 可预测；可以前置声明枚举，减少头文件依赖。前置声明枚举时也必须指定底层类型，否则编译器不知道它的大小。如果枚举用于跨模块接口，新增值要放在末尾并避免重排，旧版本收到未知值时应走 default 分支。序列化时应写显式数值而不是枚举名：名字重排不影响协议，数值重排会。",
      },
      {
        type: "code",
        title: "固定布局与安全反序列化",
        code: `enum class Status : std::uint8_t { Ok = 0, Busy = 1, Failed = 2 };

static_assert(sizeof(Status) == 1);
static_assert(static_cast<std::uint8_t>(Status::Failed) == 2);

std::optional<Status> status_from_wire(std::uint8_t raw) {
    switch (raw) {
        case 0: return Status::Ok;
        case 1: return Status::Busy;
        case 2: return Status::Failed;
        default: return std::nullopt;
    }
}`,
      },
      {
        type: "table",
        headers: ["错误", "后果", "正确做法"],
        rows: [
          ["static_cast<Op>(99)", "没有对应分支，行为不可依赖", "边界校验后返回 optional"],
          ["switch 漏 case 且无 default", "-Wswitch 警告，运行落空", "开启 -Wswitch 并补全分支"],
          ["case 末尾忘了 break", "意外 fallthrough", "显式 [[fallthrough]] 或拆分函数"],
          ["把枚举当位掩码", "组合值落到枚举范围外", "改用位掩码或标志枚举"],
          ["枚举做数组下标", "隐式转 size_t，越界风险", "先校验范围或改用 map"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "越界转换不是免费的",
        text: "对没有固定底层类型的枚举，转换成范围外的值是未定义行为；有固定底层类型时，转换结果由底层类型决定，但仍可能没有对应的枚举值。不要把网络或文件里的整数直接 static_cast 成枚举，先做范围校验。延伸追问一：enum class 能重载运算符吗？能，但需要自己写 |、& 等，编译器不会自动生成；C++23 的 std::to_underlying 可以替代冗长的 static_cast。追问二：枚举能作为 map 的 key 吗？可以，enum class 有内置比较，默认按底层值排序。追问三：switch 的 case 标号可以是枚举的什么形式？必须是转换后的常量表达式，Op::Add 可以，运行期变量不行。追问四：枚举能前置声明吗？可以，但必须指定底层类型。",
      },
    ],
    quiz: [
      {
        q: "enum class Op 与 int 之间的关系是？",
        options: [
          "可以双向隐式转换",
          "只能显式转换，不能隐式转换",
          "完全不能转换",
          "会自动转换成字符串",
        ],
        answer: 1,
        explanation:
          "enum class 不会隐式转换成整数，必须使用 static_cast；这避免了与其它枚举或整数混用，也让重载解析更可控。",
      },
      {
        q: "内部 switch 漏掉一个枚举值且没有 default，最可能发生什么？",
        options: [
          "一定是编译错误",
          "通常是 -Wswitch 警告，开启 -Werror 时构建失败",
          "运行时自动跳到第一个分支",
          "枚举值被自动忽略，程序继续执行",
        ],
        answer: 1,
        explanation:
          "标准不要求诊断，但 GCC 与 Clang 的 -Wswitch 会警告未覆盖的枚举值；把警告提升为错误，就能在新增枚举值时强制补全分支。",
      },
    ],
    interview: [
      {
        q: "为什么推荐在内部 switch 中省略 default？",
        a: "省略 default 后，新增枚举值会触发 -Wswitch，编译器强制你处理新情况；如果写了 default，新值会静默走进兜底分支，问题被推迟到运行期。面向外部输入时则相反：边界处必须先校验并转换，不能让任意整数进入枚举。",
      },
      {
        q: "如何安全地把网络字节反序列化成 enum class？",
        a: "先按协议读取固定宽度的无符号整数，再逐值比较（switch 或查表），命中才转换为枚举，否则返回 std::optional 或错误码。不要直接 static_cast，也不要依赖枚举对象的内存布局做 memcpy。",
      },
    ],
  },
  {
    id: "bitmask-flags",
    trackId: "core",
    title: "位掩码：用一组位表达组合状态",
    subtitle: "移位、掩码与无符号运算，写出没有分支的权限模型。",
    difficulty: 2,
    minutes: 32,
    tags: ["bitmask", "flags", "unsigned", "popcount", "权限模型"],
    objectives: [
      "用 1u << k 构造互不重叠的标志位",
      "用 & | ^ ~ 完成查、置、清、翻四类操作",
      "解释有符号移位与整型提升带来的陷阱",
      "用 std::popcount 与掩码校验组合状态",
    ],
    concepts: [
      {
        type: "p",
        text: "当多个状态可以同时成立时（可读、可写、可执行），用一个整数的每一位表示一个布尔量，比一组 bool 或 vector<bool> 更紧凑，也更容易一次性传递、比较和持久化。位掩码的核心约束只有一条：每个标志必须占据互不重叠的位，所有运算都围绕这一点展开。一个 32 位掩码能表达 32 个独立开关，一次比较就能判断组合；代价是可读性，所以位值必须有名字，操作必须封装成函数，而不是散落在业务代码里的十六进制常量。掩码的每一位都应当有名字，否则半年后没人记得 0x04 代表什么。位运算没有分支，高频路径上几乎不产生跳转。掩码还能直接作为哈希键或数据库列，读写成本很低。",
      },
      {
        type: "code",
        title: "把权限定义成位",
        code: `enum class Perm : std::uint32_t {
    Read  = 1u << 0,   // 0b0001
    Write = 1u << 1,   // 0b0010
    Exec  = 1u << 2,   // 0b0100
    Admin = 1u << 3,   // 0b1000
};

constexpr std::uint32_t mask_of(Perm perm) {
    return static_cast<std::uint32_t>(perm);
}`,
      },
      {
        type: "h",
        text: "四个基本操作",
      },
      {
        type: "table",
        headers: ["操作", "表达式", "说明"],
        rows: [
          ["查", "(mask & bit) != 0", "结果非 0 表示该位置位"],
          ["置", "mask |= bit", "幂等，重复置位无副作用"],
          ["清", "mask &= ~bit", "~bit 其余位为 1，不影响别的标志"],
          ["翻", "mask ^= bit", "异或：0 变 1，1 变 0"],
          ["测试全部位", "(mask & required) == required", "缺一不可"],
          ["测试任一位", "(mask & required) != 0", "至少一位"],
          ["计数", "std::popcount(mask)", "C++20 <bit>，返回 int"],
        ],
      },
      {
        type: "p",
        text: "位运算必须坚持无符号类型。1 << 31 对 int 是未定义行为，因为结果超出了有符号可表示范围；写成 1u << 31 才是良定义的。~mask 在 std::uint8_t 上会先整型提升为 int，高位全变成 1，再截回窄类型才安全。统一用 std::uint32_t 表示掩码，移位量用常量并确保小于 32；运行期移位先对位宽取模，避免越界。当标志超过 32 个时，考虑 std::bitset 或分段掩码；当标志需要跨语言传输时，固定用无符号 32 位或 64 位并写明字节序，不要依赖枚举的内存表示。取反前先想清楚位宽：对 32 位掩码取反会把高 32 位也翻掉，若之后提升到 64 位就会带上垃圾。不同语言的整数宽度不同，协议里必须写清 32 位还是 64 位。跨线程传递时按值拷贝即可，不需要额外加锁。",
      },
      {
        type: "code",
        title: "无分支的四则操作",
        code: `constexpr bool has(std::uint32_t mask, Perm perm) {
    return (mask & mask_of(perm)) != 0;
}

constexpr std::uint32_t set(std::uint32_t mask, Perm perm) {
    return mask | mask_of(perm);
}

constexpr std::uint32_t clear(std::uint32_t mask, Perm perm) {
    return mask & ~mask_of(perm);
}

constexpr std::uint32_t toggle(std::uint32_t mask, Perm perm) {
    return mask ^ mask_of(perm);
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "别在窄类型上直接取反",
        text: "std::uint8_t flags = 0x0f; flags = ~flags; 中 ~flags 的类型是 int，值是 0xfffffff0，赋回 uint8_t 才截断成 0xf0。如果必须操作窄类型，先 static_cast<std::uint32_t>，运算完再截回。对 std::uint64_t 取反同理，先确认位宽再运算。若中间拿去比较或传参，得到的是 32 位结果。始终先转成固定宽度的无符号类型再运算。",
      },
      {
        type: "p",
        text: "校验组合状态时，判断「是否包含全部所需位」要写 (mask & required) == required；直接写 mask & required 只说明「至少有一位重合」，非零不代表全部满足，这是权限检查里最危险的错误之一。序列化时用十六进制打印，读取时按位解析；如果权限模型还需要区分「未授予」与「显式拒绝」，单靠掩码不够，要另加拒绝列表或三态表示。工程上通常把「全部满足」封装成 has_all(mask, required)，把「任一满足」封装成 has_any，名字本身就能防止误用；权限变更要记审计日志时，记录旧掩码、新掩码与操作者，而不是只记最终值。权限检查要放在服务端或可信边界，客户端传来的掩码只能当作请求，不能当作已授权的事实。审计之外，还要在入口处把未知位清零，避免客户端传入高位垃圾影响后续判断。",
      },
    ],
    exercise: {
      title: "权限掩码",
      brief:
        "用四个标志位表示 read、write、exec、admin，读取初始掩码后执行 set、clear、toggle、has、mask、count 命令，输出查询结果。",
      requirements: [
        "定义 enum class Perm : std::uint32_t，四个值由 1u << k 生成",
        "实现 has_flag、set_flag、clear_flag、toggle_flag 四个 constexpr 纯函数",
        "读取初始掩码，循环处理命令直到 end",
        "has 输出 has <name>=yes/no；mask 输出两位小写十六进制 0xNN；count 输出置位个数",
        "全部运算使用无符号 32 位类型，不使用有符号移位",
      ],
      starter: `#include <cstdint>
#include <iomanip>
#include <iostream>
#include <string>

enum class Perm : std::uint32_t {
    Read  = 1u << 0,
    Write = 1u << 1,
    Exec  = 1u << 2,
    Admin = 1u << 3,
};

constexpr std::uint32_t mask_of(Perm perm) {
    return static_cast<std::uint32_t>(perm);
}

constexpr bool has_flag(std::uint32_t mask, Perm perm) {
    // TODO: 判断掩码是否包含该位
    (void)mask;
    (void)perm;
    return false;
}

constexpr std::uint32_t set_flag(std::uint32_t mask, Perm perm) {
    // TODO: 置位
    (void)perm;
    return mask;
}

constexpr std::uint32_t clear_flag(std::uint32_t mask, Perm perm) {
    // TODO: 清位
    (void)perm;
    return mask;
}

constexpr std::uint32_t toggle_flag(std::uint32_t mask, Perm perm) {
    // TODO: 翻转
    (void)perm;
    return mask;
}

int main() {
    std::uint32_t mask = 0;
    std::cin >> mask;

    std::string command;
    while (std::cin >> command) {
        if (command == "end") break;
        // TODO: 处理 mask、count、set、clear、toggle、has
    }
    return 0;
}`,
      solution: `#include <bit>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <string>

enum class Perm : std::uint32_t {
    Read  = 1u << 0,
    Write = 1u << 1,
    Exec  = 1u << 2,
    Admin = 1u << 3,
};

constexpr std::uint32_t mask_of(Perm perm) {
    return static_cast<std::uint32_t>(perm);
}

constexpr bool has_flag(std::uint32_t mask, Perm perm) {
    return (mask & mask_of(perm)) != 0;
}

constexpr std::uint32_t set_flag(std::uint32_t mask, Perm perm) {
    return mask | mask_of(perm);
}

constexpr std::uint32_t clear_flag(std::uint32_t mask, Perm perm) {
    return mask & ~mask_of(perm);
}

constexpr std::uint32_t toggle_flag(std::uint32_t mask, Perm perm) {
    return mask ^ mask_of(perm);
}

bool parse_perm(const std::string& name, Perm& out) {
    if (name == "read") { out = Perm::Read; return true; }
    if (name == "write") { out = Perm::Write; return true; }
    if (name == "exec") { out = Perm::Exec; return true; }
    if (name == "admin") { out = Perm::Admin; return true; }
    return false;
}

void print_mask(std::uint32_t mask) {
    std::cout << "mask=0x" << std::hex << std::setw(2) << std::setfill('0')
              << mask << std::dec << std::setfill(' ') << '\\n';
}

int main() {
    std::uint32_t mask = 0;
    if (!(std::cin >> mask)) return 0;

    std::string command;
    while (std::cin >> command) {
        if (command == "end") break;
        if (command == "mask") {
            print_mask(mask);
            continue;
        }
        if (command == "count") {
            std::cout << "count=" << std::popcount(mask) << '\\n';
            continue;
        }

        std::string name;
        std::cin >> name;
        Perm perm = Perm::Read;
        if (!parse_perm(name, perm)) {
            std::cout << "error: unknown permission\\n";
            continue;
        }

        if (command == "set") {
            mask = set_flag(mask, perm);
        } else if (command == "clear") {
            mask = clear_flag(mask, perm);
        } else if (command == "toggle") {
            mask = toggle_flag(mask, perm);
        } else if (command == "has") {
            std::cout << "has " << name << '=' << (has_flag(mask, perm) ? "yes" : "no") << '\\n';
        } else {
            std::cout << "error: unknown command\\n";
        }
    }
    return 0;
}`,
      hint: "mask 输出用 std::hex、setw(2)、setfill('0')，结束后恢复 std::dec。count 用 <bit> 里的 std::popcount。命令先处理无参数的 mask 与 count，再读取权限名。",
      success: "你已经能在位级别表达组合状态，并避开有符号移位与窄类型取反的坑。下一步用引用让函数真正修改调用方的对象。",
      tests: [
        {
          name: "置位与查询",
          stdin: "0\nset read\nset write\nhas read\nmask\nend\n",
          expected: "has read=yes\nmask=0x03\n",
        },
        {
          name: "清位与计数",
          stdin: "15\nclear exec\nhas exec\ncount\nend\n",
          expected: "has exec=no\ncount=3\n",
        },
        {
          name: "翻转与十六进制",
          stdin: "5\ntoggle write\ntoggle read\nmask\nhas admin\nend\n",
          expected: "mask=0x06\nhas admin=no\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "位宽、提升与 ABI" },
      {
        type: "p",
        text: "位域与掩码常被混为一谈，但位域的布局由实现定义，不能拿来做协议；掩码的位布局由你定义，跨平台稳定。掩码的底层类型决定函数签名与重载：参数写 std::uint32_t，别写 unsigned long，后者在 LLP64 与 LP64 上宽度不同。C++20 的 <bit> 还提供 countl_zero、rotl、byteswap 等工具，不要手写平台相关的内建函数。另外，枚举的底层类型不同会让重载产生不同签名，跨模块传递掩码时统一用 std::uint32_t，避免一方用 unsigned int、另一方用 uint64_t。调试时把掩码按二进制打印，比十六进制更容易看出哪一位错。把掩码写入日志时同时打印二进制，排查时不必心算。",
      },
      {
        type: "code",
        title: "给 enum class 补上位运算",
        code: `constexpr Perm operator|(Perm a, Perm b) {
    return static_cast<Perm>(mask_of(a) | mask_of(b));
}

constexpr Perm operator&(Perm a, Perm b) {
    return static_cast<Perm>(mask_of(a) & mask_of(b));
}

static_assert(mask_of(Perm::Read | Perm::Exec) == 0b0101u);
static_assert(has(0b0110u, Perm::Write));
static_assert(!has(0b0110u, Perm::Admin));`,
      },
      {
        type: "table",
        headers: ["陷阱", "表现", "修正"],
        rows: [
          ["1 << 31", "有符号溢出，未定义行为", "1u << 31"],
          ["~uint8_t", "提升为 int，高位为 1", "先转 uint32_t 再取反"],
          ["mask & required 当 bool", "部分满足也非零", "(mask & required) == required"],
          ["移位量 >= 位宽", "未定义行为", "运行期先对位宽取模"],
          ["用位域做协议", "布局实现定义", "显式掩码 + 固定宽度整数"],
          ["用 enum 做位掩码但不指定底层", "宽度与符号不确定", "显式 uint32_t 加转换函数"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "让编译器帮你检查",
        text: "-Wconversion 与 -Wsign-conversion 能抓出窄化与符号混用；把掩码类型统一成 std::uint32_t 后，这两类警告会大幅减少。处理网络序时用 std::byteswap（C++23）或显式移位，不要依赖主机字节序。打开这些警告后，位运算里的隐式窄化几乎无处可藏。必要时写 static_assert 固定每个标志的位值，防止重构时错位。延伸追问一：如何判断恰好一个位？mask != 0 && std::popcount(mask) == 1，或 (mask & (mask - 1)) == 0。追问二：如何做子集判断？(a & b) == a 表示 a 是 b 的子集。追问三：为什么权限检查要区分「全部满足」与「任一满足」？因为前者是授权的前提，后者只是能力探测，含义完全不同。追问四：如何只保留低 8 位？mask & 0xffu。追问五：如何交换两个位？a ^= b; b ^= a; a ^= b; 仅当两者不是同一位时成立。",
      },
    ],
    quiz: [
      {
        q: "std::uint8_t flags = 0x0f; flags = ~flags; 之后 flags 的值是？",
        options: ["0xf0", "0xfffffff0", "0x00", "未定义行为"],
        answer: 0,
        explanation:
          "~flags 先把 uint8_t 提升为 int，得到 0xfffffff0，赋回 uint8_t 时按模 256 截断成 0xf0。结果正确，但中间值容易在比较或传参时造成误解。",
      },
      {
        q: "判断 mask 是否包含 required 中的全部位，正确写法是？",
        options: ["mask & required", "mask | required", "(mask & required) == required", "mask == required"],
        answer: 2,
        explanation:
          "mask & required 只说明至少有一位重合；与 required 全等才表示全部位都置位。mask == required 又过严，会拒绝包含额外权限的掩码。",
      },
    ],
    interview: [
      {
        q: "为什么位掩码参数通常用 std::uint32_t 而不是 int？",
        a: "无符号类型的移位与溢出都是良定义的模运算，1u << 31 合法；有符号左移溢出是未定义行为，编译器可以假设它不发生。固定宽度还保证跨平台大小一致，便于序列化和 ABI 稳定。",
      },
      {
        q: "如何设计一个可扩展的权限模型？",
        a: "用互不重叠的位表示可授予的能力，集中定义位值与解析函数；检查时用 (mask & required) == required 表达「全部满足」。若需要显式拒绝，再加拒绝掩码或三态；若权限超过 64 种，改用位集合或分层能力表，而不是继续加宽整数。",
      },
    ],
  },
  {
    id: "references",
    trackId: "core",
    title: "引用：别名、参数与所有权边界",
    subtitle: "引用不是指针的语法糖，它决定接口如何表达读写意图。",
    difficulty: 2,
    minutes: 30,
    tags: ["reference", "const-reference", "parameter", "lifetime", "swap"],
    objectives: [
      "区分左值引用、const 引用与右值引用的绑定规则",
      "用引用参数表达原地修改与输出参数",
      "解释引用与指针在接口设计和 ABI 上的差异",
      "识别返回局部引用与容器扩容导致的悬垂",
    ],
    concepts: [
      {
        type: "p",
        text: "引用是已存在对象的别名，必须在初始化时绑定，之后不能改绑；合法程序里不存在「空引用」这一状态。它主要出现在参数、返回值与范围 for 中，用来表达「我要修改你」或「我不想拷贝你」。把引用当成「会自动解引用的指针」，会在需要可空、可改绑、可保存时选错工具。引用不是对象，不能取引用的引用，也不能定义引用的数组；模板与 typedef 里的引用会被折叠。引用的类型也携带 const 与值类别信息：int&、const int&、int&& 在重载解析里是三张不同的票。",
      },
      {
        type: "code",
        title: "三种引用绑定",
        code: `int value = 1;
int& ref = value;          // 左值引用
const int& cref = value;   // 只读别名
int&& rref = 42;           // 右值引用，绑定临时对象

ref = 2;                   // value 变成 2
std::cout << cref;         // 2

// int& bad;               // 错误：引用必须初始化
// ref = other;            // 这是赋值，不是改绑`,
      },
      {
        type: "table",
        headers: ["维度", "引用", "指针"],
        rows: [
          ["能否为空", "否（合法程序）", "可以 nullptr"],
          ["能否改绑", "否", "可以"],
          ["是否占空间", "通常实现为指针", "显式对象"],
          ["指针算术", "不支持", "支持"],
          ["接口语义", "别名、输出参数", "可空、可遍历"],
        ],
      },
      {
        type: "p",
        text: "const T& 参数是最常见的只读接口：不拷贝、能接临时对象、调用方不需要取地址。代价是生命周期契约：函数不能把这个引用保存下来，调用结束后它可能立刻悬垂。输出参数用 T&，但更推荐返回结构体或 std::optional，只有在需要多返回值且性能敏感时才用引用输出，并且要在函数名或注释里写清哪个参数是输出。输出参数超过两个时，返回一个 struct 通常比塞三个引用更清晰，也更容易被结构化绑定接住。const T& 还能绑定字面量和表达式结果，这让接口调用更自然；代价是每次调用可能产生临时对象。引用参数也不能绑定字面量，除非它是 const 引用。",
      },
      {
        type: "code",
        title: "swap 与输出参数",
        code: `void swap_values(int& a, int& b) {
    const int tmp = a;
    a = b;
    b = tmp;
}

void min_max(const std::vector<int>& data, int& lo, int& hi) {
    lo = data.front();
    hi = data.front();
    for (int value : data) {
        if (value < lo) lo = value;
        if (value > hi) hi = value;
    }
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "容器扩容会让引用失效",
        text: "vector 重新分配后，之前保存的元素引用、指针和迭代器全部失效；erase 让被删位置及其后的引用失效。把引用存进类成员或长期容器，必须明确谁保证底层对象活着。引用不会延长被引用对象的生命周期，这一点与 const 引用绑定临时对象不同。",
      },
      {
        type: "p",
        text: "返回引用适合 operator[]、链式调用与单例；不要返回局部变量或临时对象的引用。const 引用可以延长临时对象寿命，但只在「直接绑定到引用变量」时有效，函数返回引用不会延长。引用成员会让类难以赋值，因为引用一旦绑定就无法改绑，拷贝赋值只能复制值，通常改用指针或 std::reference_wrapper。返回引用时要在注释里写清有效期：是返回成员、静态对象，还是调用方传入的对象。如果类确实需要引用语义，可以用 std::reference_wrapper<T> 成员，它可拷贝、可赋值，并且保留引用语义。",
      },
      {
        type: "p",
        text: "范围 for 里，for (auto& x : v) 修改元素，for (const auto& x : v) 只读且不拷贝，for (auto x : v) 会拷贝。结构化绑定 auto& [key, value] 同样遵循引用或值语义，写错一个符号就可能在不经意间拷贝整个 pair。引用与 auto 的推导也会互相影响：auto& 会保留 const，auto&& 在泛型语境里才是转发引用。for (auto&& x : v) 在泛型代码里常用，它能同时接左值和右值，但普通业务代码里 const auto& 更易读。引用是接口意图的一部分，选它之前先问：需不需要修改、能不能为空、要不要保存。",
      },
    ],
    exercise: {
      title: "引用式最小/最大与原地排序",
      brief:
        "用引用参数完成三件事：交换两个整数、通过输出参数返回最小/最大值、对 vector 做选择排序。每个函数都必须真正修改调用方的对象。",
      requirements: [
        "实现 void swap_values(int&, int&)，不使用 std::swap",
        "实现 void min_max(const vector<int>&, int& lo, int& hi)",
        "实现 selection_sort(vector<int>&)，交换必须调用 swap_values",
        "输出 min、max 与升序 values 三行",
        "values 行格式为 values: 后接空格分隔的整数",
      ],
      starter: `#include <iostream>
#include <vector>

void swap_values(int& a, int& b) {
    // TODO: 用临时变量交换 a 与 b
    (void)a;
    (void)b;
}

void min_max(const std::vector<int>& data, int& lo, int& hi) {
    // TODO: 用 data.front() 初始化 lo 与 hi，再遍历更新
    (void)data;
    lo = 0;
    hi = 0;
}

void selection_sort(std::vector<int>& data) {
    for (std::size_t i = 0; i + 1 < data.size(); ++i) {
        std::size_t best = i;
        for (std::size_t j = i + 1; j < data.size(); ++j) {
            // TODO: 更新 best，并在 best != i 时调用 swap_values
        }
        (void)best;
    }
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<int> data(static_cast<std::size_t>(n));
    for (int& value : data) std::cin >> value;

    int lo = 0;
    int hi = 0;
    // TODO: 调用 min_max 与 selection_sort，输出三行

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>

void swap_values(int& a, int& b) {
    const int tmp = a;
    a = b;
    b = tmp;
}

void min_max(const std::vector<int>& data, int& lo, int& hi) {
    lo = data.front();
    hi = data.front();
    for (int value : data) {
        if (value < lo) lo = value;
        if (value > hi) hi = value;
    }
}

void selection_sort(std::vector<int>& data) {
    for (std::size_t i = 0; i + 1 < data.size(); ++i) {
        std::size_t best = i;
        for (std::size_t j = i + 1; j < data.size(); ++j) {
            if (data[j] < data[best]) best = j;
        }
        if (best != i) swap_values(data[i], data[best]);
    }
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<int> data(static_cast<std::size_t>(n));
    for (int& value : data) std::cin >> value;

    int lo = 0;
    int hi = 0;
    min_max(data, lo, hi);
    selection_sort(data);

    std::cout << "min: " << lo << '\\n';
    std::cout << "max: " << hi << '\\n';
    std::cout << "values:";
    for (int value : data) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "min_max 必须先把 lo 与 hi 都设成 data.front()，不能设成 0，否则全负数时 max 会错。选择排序每轮找最小下标，best != i 时调用 swap_values。",
      success: "你已经用引用把「修改调用方」写进函数签名。下一步处理不拥有数据的字符串视图。",
      tests: [
        {
          name: "混合正负数",
          stdin: "5\n3 -1 4 1 5\n",
          expected: "min: -1\nmax: 5\nvalues: -1 1 3 4 5\n",
        },
        {
          name: "全部相等",
          stdin: "4\n7 7 7 7\n",
          expected: "min: 7\nmax: 7\nvalues: 7 7 7 7\n",
        },
        {
          name: "全为负数",
          stdin: "3\n-5 -2 -9\n",
          expected: "min: -9\nmax: -2\nvalues: -9 -5 -2\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "引用在 ABI 层通常就是指针" },
      {
        type: "p",
        text: "引用参数在常见调用约定里按地址传递，但语言层不允许空值，编译器可以据此做优化；把空指针解引用后绑定成引用是未定义行为，不要构造「空引用」。需要可空语义时用指针，并在解引用前检查。引用与指针在 ABI 层可以互相转换，但语言层的语义差别不能忽略。sizeof(引用) 得到的是被引用对象的大小，&ref 得到对象地址，引用本身不参与对象的生命周期管理。",
      },
      {
        type: "code",
        title: "引用的地址与大小",
        code: `int x = 1;
int& r = x;
int* p = &r;          // 指向 x
assert(p == &x);
assert(sizeof(r) == sizeof(int));

int* null = nullptr;
// int& bad = *null;  // 未定义行为，别构造「空引用」

std::vector<int> v{1, 2, 3};
int& first = v[0];
v.push_back(4);       // 可能重新分配
// first 现在可能悬垂，不要再使用`,
      },
      {
        type: "table",
        headers: ["场景", "建议", "理由"],
        rows: [
          ["只读大对象参数", "const T&", "避免拷贝，接受临时对象"],
          ["需要修改调用方", "T&", "语义清晰，不能传空"],
          ["可选参数", "T* 或 std::optional", "引用无法表达「没有」"],
          ["需要保存或改绑", "指针或 reference_wrapper", "引用成员无法赋值"],
          ["返回容器元素", "T& 或 const T&", "注意扩容与 erase 失效"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "const 引用不等于线程安全",
        text: "const 只约束经该引用不可写，别的线程仍可能通过非 const 途径修改同一对象；共享数据仍需互斥或原子操作。把 const 引用当成「只读快照」是并发 bug 的常见来源。延伸追问一：引用和指针性能一样吗？通常一样，引用在实现上就是地址，但语言层给了更强的保证，让编译器省掉空值检查。追问二：std::reference_wrapper 解决什么问题？它让引用语义可以拷贝、可以放进容器和 std::function。追问三：右值引用与移动语义是什么关系？右值引用是绑定临时对象的能力，移动构造借它把资源窃取过来，这是另一章的主题。追问四：只读共享数据怎么表达？用 shared_ptr<const T>，而不是裸引用。",
      },
    ],
    quiz: [
      {
        q: "以下哪种写法在合法程序中是允许的？",
        options: [
          "声明一个未初始化的引用",
          "让引用绑定空指针解引用的结果",
          "让 const 引用绑定一个临时对象",
          "给引用重新绑定到另一个对象",
        ],
        answer: 2,
        explanation:
          "const int& r = 42; 合法，临时对象寿命延长到 r 的作用域。引用必须初始化、不能改绑；绑定空指针解引用是未定义行为。",
      },
      {
        q: "vector 扩容后，之前取得的元素引用会怎样？",
        options: [
          "继续有效，因为引用跟随元素",
          "自动更新到新地址",
          "失效，继续使用是未定义行为",
          "变成空引用",
        ],
        answer: 2,
        explanation:
          "扩容会重新分配缓冲区并搬移元素，旧地址上的对象生命周期结束；之前的引用、指针、迭代器全部失效。需要跨扩容保存时，改用索引或先 reserve。",
      },
    ],
    interview: [
      {
        q: "函数参数什么时候用 const T&，什么时候按值传 T？",
        a: "只读且拷贝成本高时用 const T&；需要修改副本、类型很小（如 int、指针）或要做移动时按值传。const T& 能接受临时对象，但不延长调用结束后的生命周期，函数不能保存它。",
      },
      {
        q: "为什么引用成员会让类难以赋值？",
        a: "引用一旦绑定就不能改绑，编译器生成的拷贝赋值会试图给被引用对象赋值，而不是让成员指向新对象；这往往不符合预期，甚至无法生成。需要可改绑或可空时用指针，需要引用语义又可拷贝时用 std::reference_wrapper。",
      },
    ],
  },
  {
    id: "string-view",
    trackId: "core",
    title: "string_view：零拷贝的字符串视图",
    subtitle: "用指针加长度描述文本，同时承担它不拥有数据的后果。",
    difficulty: 2,
    minutes: 30,
    tags: ["string-view", "零拷贝", "生命周期", "tokenize", "substr"],
    objectives: [
      "解释 string_view 的布局与不拥有语义",
      "用 string_view 切分与解析文本，避免临时 string",
      "识别悬垂视图与缺少空字符终止的陷阱",
      "在接口边界正确选择 string_view 与 const std::string&",
    ],
    concepts: [
      {
        type: "p",
        text: "std::string_view 只是「指针 + 长度」，拷贝它不拷贝字符；substr 返回的仍是原缓冲区上的一段，复杂度 O(1)。它适合只读、短生命周期、频繁切分的场景，例如解析一行配置、扫描日志字段或统计词频。它不拥有字符，也不管理生命周期，这一点决定了它的全部风险。它不提供 c_str()，也没有修改接口，这两点正是「视图」定位的体现。它常被误认为「更现代的 const string&」，但两者传递的是不同的契约：一个借数据，一个借对象。它的大小通常是两个机器字。视图的迭代器支持随机访问，计算长度和切片都很便宜。",
      },
      {
        type: "code",
        title: "视图的构造与切片",
        code: `std::string text = "hello world";
std::string_view view(text);                 // 不拷贝
std::string_view word = view.substr(0, 5);   // 仍指向 text

const char* data = view.data();              // 不保证以 '\\0' 结尾
std::size_t size = view.size();              // 指针 + 长度
std::string copy(view);                      // 需要所有权时物化

view.remove_prefix(6);                       // "world"
view.remove_suffix(1);                       // "worl"`,
      },
      {
        type: "table",
        headers: ["类型", "拥有数据", "可修改", "空字符结尾", "典型用途"],
        rows: [
          ["std::string", "是", "是", "是（c_str）", "需要所有权或修改"],
          ["std::string_view", "否", "否", "否", "只读解析、参数"],
          ["const char*", "否", "否", "取决于来源", "C API 边界"],
        ],
      },
      {
        type: "p",
        text: "string_view 不保证 data()[size()] == '\\0'，所以不能直接传给 printf(\"%s\") 或 POSIX 接口；需要时先构造 std::string，或调用带长度的接口。std::cout << view 会按长度输出，这个方向是安全的。另一个常见误解是「string_view 比 string 快」：构造和切片确实零分配，但若随后又拷贝成 string，收益就消失了。还有一个细节：空视图的 data() 可能是 nullptr，也可能不是，标准没有统一规定；判断空视图只应看 size 与 empty。若确实需要以空字符结尾，构造 std::string 是唯一可靠的做法。从 const char* 构造时，string_view 会调用 strlen，长度仍是 O(n)；从 string 构造才是 O(1)。需要修改字符时 string_view 完全无能为力，应改用 span<char> 或 std::string。",
      },
      {
        type: "code",
        title: "无分配切分一行文本",
        code: `std::string line = "the quick brown fox";
std::size_t pos = 0;
while (pos < line.size()) {
    while (pos < line.size() && line[pos] == ' ') ++pos;
    if (pos >= line.size()) break;

    std::size_t end = line.find(' ', pos);
    if (end == std::string::npos) end = line.size();

    std::string_view word(line.data() + pos, end - pos);
    use(word);
    pos = end;
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "视图不延长生命周期",
        text: "std::string_view v = std::string(\"temp\"); 临时 string 在该完整表达式结束就销毁，v 立刻悬垂。返回局部 string 的 view、把 view 存进成员或全局容器，都有同样的问题。函数返回 string_view 时，必须在文档里写清「调用方保证底层缓冲区存活」。",
      },
      {
        type: "p",
        text: "接口选择可以归纳成一句话：只读、不需要所有权、调用期间对象存活，就按值传 string_view；需要保存或修改，就用 std::string；需要 C 字符串，就用 const char* 或 string::c_str()。不要把 string_view 存进异步任务或缓存，除非同时持有底层 string，最好直接持有 string 的共享所有权。如果接口需要同时接受 string 和字面量，string_view 比 const string& 少一次临时对象构造。接口文档里写一句「view 仅在本次调用期间有效」，比任何注释都更能约束调用方。",
      },
      {
        type: "p",
        text: "map<string_view, int> 可以工作，因为比较按内容进行；但 key 指向的外部缓冲区必须比 map 活得久，而且字符串一旦被修改或重新分配，所有 key 都可能失效。跨 DLL 或 ABI 边界传 string_view 也要谨慎，布局与标准库版本必须一致。视图是借用，不是所有权。跨 DLL 传递时，最好在边界处转成 std::string，避免两套标准库对布局或调试模式的理解不同。map 的 key 用 string_view 时，查找必须提供同类型的 key，传 string 可能触发转换或编译错误。缓存 view 往往比缓存 string 更危险，因为失效是静默的。接口返回的 view 若来自参数，必须保证参数比返回值活得久。",
      },
    ],
    exercise: {
      title: "零拷贝词频",
      brief:
        "读取一整行文本，用 string_view 切分单词并统计词频，输出总词数、不同词数与出现最多的词。目标是不为每个单词构造 string。",
      requirements: [
        "用 std::getline 读取整行，只读一次",
        "用 std::string_view 切分单词，map 的 key 使用 string_view，不构造 string 副本",
        "输出 words、unique 与 top 三行",
        "top 取出现次数最多者；并列时取字典序更小者；没有单词输出 top: none",
        "连续空格与行首行尾空格都要正确跳过",
      ],
      starter: `#include <cctype>
#include <iostream>
#include <map>
#include <string>
#include <string_view>

int main() {
    std::string line;
    if (!std::getline(std::cin, line)) return 0;

    std::map<std::string_view, int> frequency;
    std::size_t word_count = 0;

    std::size_t pos = 0;
    while (pos < line.size()) {
        // TODO: 跳过空白，切出一个 string_view，累加 frequency 与 word_count
        break;  // 占位，实现后删除
    }

    // TODO: 找出出现次数最多、并列取字典序更小的词

    std::cout << "words: " << word_count << '\\n';
    std::cout << "unique: " << frequency.size() << '\\n';
    std::cout << "top: none\\n";
    return 0;
}`,
      solution: `#include <cctype>
#include <iostream>
#include <map>
#include <string>
#include <string_view>

int main() {
    std::string line;
    if (!std::getline(std::cin, line)) return 0;

    std::map<std::string_view, int> frequency;
    std::size_t word_count = 0;

    std::size_t pos = 0;
    while (pos < line.size()) {
        while (pos < line.size() && std::isspace(static_cast<unsigned char>(line[pos]))) {
            ++pos;
        }
        if (pos >= line.size()) break;

        std::size_t end = pos;
        while (end < line.size() && !std::isspace(static_cast<unsigned char>(line[end]))) {
            ++end;
        }

        const std::string_view word(line.data() + pos, end - pos);
        ++frequency[word];
        ++word_count;
        pos = end;
    }

    std::string_view top;
    int top_count = 0;
    for (const auto& entry : frequency) {
        if (entry.second > top_count) {
            top = entry.first;
            top_count = entry.second;
        }
    }

    std::cout << "words: " << word_count << '\\n';
    std::cout << "unique: " << frequency.size() << '\\n';
    std::cout << "top: ";
    if (frequency.empty()) {
        std::cout << "none\\n";
    } else {
        std::cout << top << ' ' << top_count << '\\n';
    }
    return 0;
}`,
      hint: "先跳过空白，再从 pos 扫描到下一个空白得到 [pos, end)；map 按字典序遍历，用严格大于更新 top，就能在并列时保留字典序更小的词。",
      success: "你已经用视图完成零拷贝解析，并明确了「谁保证缓冲区存活」这条契约。至此，语言基础这条主线补齐了从作用域到字符串视图的关键一环。",
      tests: [
        {
          name: "高频词",
          stdin: "the quick the fox the\n",
          expected: "words: 5\nunique: 3\ntop: the 3\n",
        },
        { name: "空行", stdin: "\n", expected: "words: 0\nunique: 0\ntop: none\n" },
        {
          name: "并列时取字典序更小",
          stdin: "b a b a c\n",
          expected: "words: 5\nunique: 3\ntop: a 2\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "生命周期契约与悬垂" },
      {
        type: "p",
        text: "string_view 不做引用计数，它和迭代器一样是「借用」。常见悬垂有：从临时 string 构造、返回局部 string 的 substr、把 view 存进 vector 后在另一个函数使用、底层 string 被修改或重新分配。AddressSanitizer 能抓堆和栈的越界访问，但逻辑上的悬垂（内存仍可读）未必能定位，所以契约要靠接口设计和代码评审来守。一个实用规则是：view 的生命周期绝不超过产生它的 string，凡是需要越过函数边界保存的场景，一律物化。",
      },
      {
        type: "code",
        title: "安全与不安全的返回",
        code: `std::string_view bad() {
    std::string local = "temporary";
    return local;                 // 悬垂
}

std::string_view also_bad() {
    return std::string("temp");   // 临时对象在 return 后销毁
}

std::string_view ok(const std::string& text) {
    return std::string_view(text).substr(0, 4);  // 调用方保证 text 存活
}

std::string_view literal() {
    return "static storage";      // 安全：静态存储期
}`,
      },
      {
        type: "table",
        headers: ["场景", "是否安全", "说明"],
        rows: [
          ["从字符串字面量构造", "安全", "静态存储期"],
          ["从局部 string 构造并立即使用", "安全", "作用域内有效"],
          ["返回局部 string 的 view", "不安全", "返回即悬垂"],
          ["保存 view 到成员或容器", "需要证明", "底层对象必须更长寿"],
          ["传给 C API 当 char*", "不安全", "不保证以 \\0 结尾"],
          ["用 view 做 map key 后修改原串", "key 内容变化，查找失效", "先物化或保证只读"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "在边界处物化",
        text: "需要长期保存、跨线程、跨模块时，在边界处构造 std::string；热路径只做只读解析时再用 view。C++20 的 constexpr string_view 可以在编译期做前缀判断和格式校验，但同样不拥有数据。静态分析工具通常无法跨函数追踪借用关系，契约只能靠人守。需要长期保存时，把 view 转成 string 并持有它，是最简单也最不容易出错的方案。延伸追问一：string_view 与 span<char> 是什么关系？前者是文本接口，后者是连续内存视图；需要修改内容时用 span<char>。追问二：find 返回什么？返回位置或 std::string_view::npos（size_t 最大值），判断时必须显式比较。追问三：为什么 string_view 的 operator< 按字典序比较内容，而不是比较指针？因为语义是文本，不是地址。追问四：空视图的 substr(0, 0) 合法吗？合法，但 remove_prefix 的长度超过 size 是未定义行为。",
      },
    ],
    quiz: [
      {
        q: "string_view::substr 的时间复杂度是？",
        options: ["O(n)，复制子串", "O(1)，只调整指针与长度", "O(log n)", "取决于是否为空"],
        answer: 1,
        explanation:
          "substr 返回一个新的视图，只调整起始指针与长度，不复制字符，因此是 O(1)。如果之后构造 std::string，才会发生 O(n) 拷贝。",
      },
      {
        q: "为什么不能把 string_view 直接传给 printf(\"%s\")？",
        options: [
          "string_view 不能隐式转换",
          "它不保证以空字符结尾，可能越界读取",
          "printf 不支持 UTF-8",
          "string_view 只能用于 C++ 流",
        ],
        answer: 1,
        explanation:
          "printf 的 %s 依赖空字符终止，而 string_view 只记录指针与长度，data()[size()] 不保证是 0。应先构造 std::string 或使用带长度的接口。",
      },
    ],
    interview: [
      {
        q: "把 string_view 作为函数参数有什么优势和风险？",
        a: "优势是零拷贝、能统一接受 string、字面量和字符区间，并且切片是 O(1)。风险是它不拥有数据：调用期间底层缓冲区必须存活，函数不能保存它，也不能把它当 C 字符串传给依赖空字符的接口。",
      },
      {
        q: "什么时候应该返回 std::string 而不是 std::string_view？",
        a: "当返回值需要独立于输入存活、会被保存或跨线程使用时，返回 std::string 表达所有权；只有返回静态存储期文本、或明确要求调用方保证输入缓冲区存活时，才返回 string_view，并把契约写进注释。",
      },
    ],
  },
];
