export const CORE_EXTENDED_LESSONS = [
  {
    id: "expressions",
    trackId: "core",
    order: 0,
    chapter: "C01 / 表达式与求值",
    title: "表达式、求值顺序与位运算",
    subtitle: "把一行代码拆成语法树、副作用与类型转换三件事。",
    difficulty: 2,
    minutes: 32,
    tags: ["operators", "evaluation-order", "integer-promotion", "bitwise"],
    objectives: [
      "区分优先级、结合性与求值顺序三件不同的事",
      "解释整型提升与有符号/无符号混合运算的真实结果",
      "用 <bit> 与掩码完成 popcount、最低位与循环移位",
      "识别表达式层面的未定义行为并主动拆解",
    ],
    concepts: [
      {
        type: "p",
        text: "表达式是 C++ 程序最小的计算单元。一个表达式同时携带三样信息：结果是什么类型、结果属于左值还是右值、以及求值过程中发生了什么副作用。面试里那句「这行代码结果是多少」，真正考的是你有没有同时看见语法树、副作用次序和类型转换这三层，而不是背一张优先级表。",
      },
      {
        type: "h",
        text: "优先级只决定语法树，不决定谁先执行",
      },
      {
        type: "table",
        headers: ["级别", "运算符", "结合性"],
        rows: [
          ["1", "a[i] a.b p->m f() x++", "左"],
          ["2", "! ~ ++ -- + - * & sizeof", "右"],
          ["3", "* / %", "左"],
          ["4", "+ -", "左"],
          ["5", "<< >>", "左"],
          ["6", "< <= > >=", "左"],
          ["7", "== !=", "左"],
          ["8", "&", "左"],
          ["9", "^", "左"],
          ["10", "|", "左"],
          ["11", "&&", "左"],
          ["12", "||", "左"],
          ["13", "?:", "右"],
          ["14", "= += -= *= ...", "右"],
          ["15", ",", "左"],
        ],
      },
      {
        type: "p",
        text: "a + b * c 解析成 a + (b * c)，这是语法层面的确定事实；但 f() + g() 先调用谁，语法没有规定，编译器可以按任意顺序求值。C++ 只对少数运算符给出顺序保证：&& 和 || 严格短路，左侧先算，右侧可能完全不执行；条件运算符只求值被选中的那个分支，C++17 还进一步明确了它的求值顺序。其余大多数运算符只要求操作数「不交错」，并不规定先后。",
      },
      {
        type: "code",
        title: "同一个表达式里塞多个副作用",
        code: `int i = 0;
i = i++ + 1;        // C++17 起仍属未定义行为

int f();
int g();
int x = f() + g();  // 先调用 f 还是 g 未指定，但不会交错

int a[10];
a[i] = i++;         // C++17 前未定义；C++17 起右侧先于左侧
                    // 仍然不建议这么写`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要考验编译器",
        text: "只要一个标量在两次未排序的求值之间被修改，行为就是未定义。正确做法不是背规则，而是把副作用拆成独立语句：先自增，再赋值。可读性在这里等于可移植性。",
      },
      {
        type: "p",
        text: "整型提升是第二个高频陷阱。bool、char、short 这类小于 int 的类型参与算术时，会先提升为 int（如果 int 装得下），再参与运算。因此两个 char 相加得到的是 int，而不是 char。紧接着是寻常算术转换：当有符号与无符号混合时，若二者转换等级相同，有符号一方会被转换成无符号，负数于是变成一个巨大的正数。",
      },
      {
        type: "code",
        title: "无符号把负数吃掉",
        code: `int i = -1;
unsigned u = 1;
std::cout << (i < u);        // 输出 0：i 被转换为 UINT_MAX

std::vector<int> v;
// for (int k = 0; k < v.size() - 1; ++k)  // 空容器时 size()-1 回绕
for (std::size_t k = 0; k + 1 < v.size(); ++k) { /* 安全 */ }

// C++20 <utility>：按数学值比较，避免隐式转换
std::cout << std::cmp_less(-1, 1u);  // 1`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "有符号溢出是未定义行为",
        text: "int 溢出不是「回绕成负数」那么简单，标准规定它是未定义行为，优化器可以假设它永不发生。无符号溢出才是良定义的模 2^N 回绕。需要检测加法溢出时，用 __builtin_add_overflow 或先比较边界，别等溢出发生后再说。",
      },
      {
        type: "p",
        text: "位运算几乎是面试的必答题。x & (x - 1) 清掉最低位的 1，因此 x && !(x & (x - 1)) 可以判断正整数是否为 2 的幂；x & (~x + 1) 只保留最低位的 1，常用于树状数组和位图。C++20 的 <bit> 提供了 std::popcount、std::countr_zero、std::rotl 等可移植封装，比手写内建函数更值得默认使用。移位量必须落在 [0, 位宽) 内，否则是未定义行为；对负数左移同样未定义，右移负数则是实现定义。浮点表达式则遵循 IEEE 754：0.1 + 0.2 不等于 0.3，NaN 与任何值比较都为 false（包括它自己），-0.0 == 0.0 为 true。比较浮点数应使用相对或绝对误差；面试还可能追问为什么 (a + b) + c 与 a + (b + c) 结果不同，答案是浮点加法不满足结合律，而 -ffast-math 会进一步允许编译器重排。",
      },
      {
        type: "code",
        title: "位报告的三个原语",
        code: `#include <bit>
#include <cstdint>

std::uint32_t rotate_left(std::uint32_t x, int k) {
    const int n = ((k % 32) + 32) % 32;   // 规范化，允许负移位
    if (n == 0) return x;
    return (x << n) | (x >> (32 - n));
}

std::uint32_t lowest_set(std::uint32_t x) {
    return x & (~x + 1u);                 // 等价于 x & -x
}

int bits = std::popcount(0xF0u);          // 4
int zeros = std::countr_zero(0x80000000u); // 31`,
      },
      {
        type: "table",
        headers: ["写法", "结果", "用途与边界"],
        rows: [
          ["x & (x - 1)", "清除最低位的 1", "x = 0 时结果为 0，可用于判 2 的幂"],
          ["x & (~x + 1)", "只保留最低位的 1", "建议在无符号类型上使用"],
          ["x | (x + 1)", "把最低位的 0 置 1", "位图分配器常用"],
          ["std::popcount(x)", "1 的个数", "返回 int，参数必须是无符号整型"],
          ["std::countr_zero(x)", "末尾 0 的个数", "x = 0 时返回位宽"],
          ["std::rotl(x, k)", "循环左移 k 位", "k 可以为负，按位宽取模"],
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "sequenced-before：C++17 到底保证了什么" },
      {
        type: "p",
        text: "C++17 用 sequenced-before 取代了旧的「序列点」说法。赋值表达式中，右侧先于左侧求值；移位的左操作数先于右操作数；函数调用的后缀表达式先于实参；实参之间是 indeterminately sequenced，即某个实参整体先算完再算另一个，但谁先谁后未指定。这套规则解决了 a[i] = i++ 这类写法，却没有让 i++ + i++ 合法，因为两个自增副作用之间仍然没有先后关系。",
      },
      {
        type: "code",
        title: "未指定与未定义的分界",
        code: `int f(), g();
int x = f() + g();          // 未指定：两种顺序都合法
std::cout << f() << g();    // 未指定：先算哪个实参由实现决定

int i = 0;
int y = i++ + i++;          // 未定义：两个副作用未排序
int z = i++ + 1;            // C++17 起合法，但仍难读

int n = 1;
// int bad = n << 32;       // 未定义：移位量不小于位宽`,
      },
      {
        type: "table",
        headers: ["类别", "含义", "典型例子"],
        rows: [
          ["未定义行为", "标准不规定任何结果，程序无效", "有符号溢出、越界、移位越界"],
          ["未指定行为", "标准给出若干合法结果，实现选一个", "f() + g() 的调用顺序"],
          ["实现定义行为", "实现必须文档化其选择", "负数右移、char 是否有符号"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "用工具定位，而不是靠背诵",
        text: "clang++ -fsanitize=undefined 会在运行时报告有符号溢出、非法移位、空指针解引用等问题。把 -fsanitize=address,undefined -fno-omit-frame-pointer -g 加进开发构建，比在面试里回忆规则更可靠。",
      },
      {
        type: "p",
        text: "延伸追问一：如何判断 2 的幂？x > 0 && (x & (x - 1)) == 0。追问二：XOR 交换两数有什么坑？当两个参数是同一个变量时，a ^= a 会把它清零，所以只在确定不是同一对象时使用。追问三：std::rotl(x, -1) 合法吗？合法，标准要求按位宽取模，负移位等价于反方向旋转。追问四：为什么不能用 x < y 比较有符号和无符号？因为隐式转换会先把有符号值变成无符号，std::cmp_less 才是表达数学比较的正确工具。",
      },
    ],
    interview: [
      {
        q: "为什么 C++ 不规定大多数二元运算符的求值顺序？",
        a: "标准把顺序留给实现，是为了让编译器能按目标 ISA 的延迟和寄存器压力重排独立子表达式，而不必假装存在一个固定的从左到右模型。代价是程序员必须自己拆开带副作用的表达式；只有 &&、||、条件运算符等语义上依赖顺序的地方，标准才给出保证。",
      },
      {
        q: "工程代码里如何安全地做整数加法，避免溢出 UB？",
        a: "对无符号类型可以直接依赖模 2^N 回绕，但要在加法前检查 a > max - b；对有符号类型，用 __builtin_add_overflow 一次拿到结果和溢出标志，或提升到更宽类型后判断范围。C++20 的 std::cmp_less 只解决比较，不解决加法，不要混为一谈。",
      },
    ],
    quiz: [
      {
        q: "表达式 i++ + i++（i 为 int）在 C++17 中的行为是？",
        options: [
          "先算左边再算右边，结果确定",
          "两个副作用未排序，属于未定义行为",
          "编译错误",
          "结果总是 2 * i + 1",
        ],
        answer: 1,
        explanation:
          "两个自增都修改同一个标量，且彼此之间没有 sequenced-before 关系，因此是未定义行为。C++17 的顺序规则并没有覆盖这种情况。",
      },
      {
        q: "int i = -1; unsigned u = 1; 表达式 i < u 的结果是？",
        options: ["true", "false", "未定义行为", "编译错误"],
        answer: 1,
        explanation:
          "寻常算术转换会把 i 转成 unsigned，-1 变成 UINT_MAX，因此比较结果为 false。想按数学值比较应使用 std::cmp_less。",
      },
    ],
    exercise: {
      title: "32 位位报告",
      brief:
        "读取一个无符号 32 位整数 n 和移位量 k，输出 n 的 popcount、最低有效位以及循环左移 k 位后的值。练习掩码、<bit> 与无符号语义。",
      requirements: [
        "读取 n（0 到 4294967295）与整数 k，k 可以为 0、32 或其他值",
        "第一行输出 popcount: <1 的个数>",
        "第二行输出 lowest_set: 0x<8 位小写十六进制>；n 为 0 时输出 lowest_set: none",
        "第三行输出 rotate_left: 0x<8 位小写十六进制>，k 按 32 取模",
        "只使用无符号运算，不依赖有符号溢出",
      ],
      starter: `#include <bit>
#include <cstdint>
#include <iomanip>
#include <iostream>

std::uint32_t rotateLeft(std::uint32_t value, int shift) {
    // TODO: 把 shift 规范化到 [0, 31]，处理 shift 为 0 的情况
    return value;
}

void printHex(std::uint32_t value) {
    // TODO: 输出 0x 加 8 位小写十六进制，不足补 0
}

int main() {
    std::uint32_t n = 0;
    int k = 0;
    std::cin >> n >> k;

    // TODO: 输出 popcount、lowest_set、rotate_left
    return 0;
}`,
      solution: `#include <bit>
#include <cstdint>
#include <iomanip>
#include <iostream>

std::uint32_t rotateLeft(std::uint32_t value, int shift) {
    const int amount = ((shift % 32) + 32) % 32;
    if (amount == 0) return value;
    return (value << amount) | (value >> (32 - amount));
}

void printHex(std::uint32_t value) {
    std::cout << "0x" << std::hex << std::setw(8) << std::setfill('0')
              << value << std::dec << std::setfill(' ');
}

int main() {
    std::uint32_t n = 0;
    int k = 0;
    if (!(std::cin >> n >> k)) return 0;

    std::cout << "popcount: " << std::popcount(n) << '\\n';

    std::cout << "lowest_set: ";
    if (n == 0) {
        std::cout << "none\\n";
    } else {
        printHex(n & (~n + 1u));
        std::cout << '\\n';
    }

    std::cout << "rotate_left: ";
    printHex(rotateLeft(n, k));
    std::cout << '\\n';
    return 0;
}`,
      hint: "移位量先做 ((k % 32) + 32) % 32，避免负数和 32 的倍数。最低位用 n & (~n + 1u)。十六进制输出用 setw(8) 与 setfill('0')，记得把 fill 复位。",
      success: "你已经能在位级别控制一个 32 位字，并且不用任何平台相关的内建函数。下一步，把同样的严谨带到数组与迭代器边界。",
      tests: [
        {
          name: "常规位型",
          stdin: "37 3\n",
          expected:
            "popcount: 3\nlowest_set: 0x00000001\nrotate_left: 0x00000128\n",
        },
        {
          name: "零值边界",
          stdin: "0 5\n",
          expected:
            "popcount: 0\nlowest_set: none\nrotate_left: 0x00000000\n",
        },
        {
          name: "最高位与跨位宽移位",
          stdin: "2147483648 33\n",
          expected:
            "popcount: 1\nlowest_set: 0x80000000\nrotate_left: 0x00000001\n",
        },
      ],
    },
  },
  {
    id: "arrays-iterators",
    trackId: "core",
    order: 0,
    chapter: "C02 / 数组与迭代器",
    title: "数组退化、指针算术与迭代器区间",
    subtitle: "读懂 [first, last)，才算真正读懂标准库。",
    difficulty: 2,
    minutes: 34,
    tags: ["array", "pointer-arithmetic", "iterator", "span"],
    objectives: [
      "解释数组在什么语境下退化、在什么语境下保留长度",
      "用半开区间描述空区间、单元素区间与越界边界",
      "区分随机访问迭代器与连续迭代器的能力",
      "在遍历中安全删除元素并避免迭代器失效",
    ],
    concepts: [
      {
        type: "p",
        text: "数组是元素类型相同、内存连续、长度固定的对象序列。它的类型里带着长度，int[4] 与 int[8] 是不同类型。但数组在大多数表达式里会退化（decay）成指向首元素的指针，长度信息随之丢失。这个设计继承自 C，也是理解标准库迭代器区间的起点。",
      },
      {
        type: "code",
        title: "退化发生在哪些地方",
        code: `int a[4]{1, 2, 3, 4};
int* p = a;              // 退化为 &a[0]
sizeof(a);               // 16：整个数组
sizeof(p);               // 8：一个指针
&a;                      // int(*)[4]，不是 int**
std::size(a);            // 4，C++17

void f(int a[4]);        // 参数被调整为 int*
void g(int (&a)[4]);     // 引用保留长度`,
      },
      {
        type: "table",
        headers: ["类型", "拥有数据", "长度信息", "典型用途"],
        rows: [
          ["int a[4]", "是", "编译期", "局部固定大小缓冲区"],
          ["std::array<int, 4>", "是", "编译期", "需要值语义与迭代器"],
          ["int* + size_t", "否", "运行时", "C API、底层内存"],
          ["std::span<int>", "否", "运行时", "不挑容器的只读/只写视图"],
        ],
      },
      {
        type: "h",
        text: "指针算术以元素为单位",
      },
      {
        type: "p",
        text: "p + 1 前进的是 sizeof(T) 字节，而不是 1 字节。合法的指针算术只允许发生在同一个数组对象（包含 one-past-end）内部：可以形成末尾后一个位置的指针，可以比较它，但不能解引用。两个指向同一数组的指针相减得到 ptrdiff_t，表示元素距离；指向不同数组的指针相减是未定义行为，用 < 比较则是未指定结果。空指针参与算术同样未定义。面试常追问 a + 1 与 &a + 1 的区别：前者按元素前进，后者按整个数组前进，因为 &a 的类型是 int(*)[N]。这也是 std::size(a) 比手写 sizeof 除法更安全的原因。",
      },
      {
        type: "code",
        title: "区间与距离",
        code: `int a[5]{};
int* first = a;
int* last = a + 5;             // one-past-end，可比较、不可解引用
ptrdiff_t n = last - first;    // 5

int* p = std::next(first, 2);  // 等价于 first + 2
auto d = std::distance(first, last);  // 随机访问为 O(1)

// 对链表等非随机访问迭代器，std::distance 是 O(n)
// 不要用 last - first 去算 std::list 的长度`,
      },
      {
        type: "h",
        text: "半开区间 [first, last)",
      },
      {
        type: "p",
        text: "标准库几乎所有算法都接受半开区间：first 指向第一个元素，last 指向最后一个元素的下一个位置。空区间自然表示为 first == last，不需要任何特判；遍历的终止条件统一写成 it != last。代价是 last 永远不能被解引用，调用者必须保证它确实可达。迭代器类别决定了区间能支持哪些操作：输入迭代器只能单遍读取，前向迭代器可以重复遍历，双向迭代器支持 --，随机访问迭代器支持 + n、下标与大小比较。",
      },
      {
        type: "table",
        headers: ["类别", "典型来源", "额外能力"],
        rows: [
          ["输入", "istream_iterator", "单遍读取，*it 只保证读一次"],
          ["前向", "forward_list", "多遍遍历，支持 ++"],
          ["双向", "list、map、set", "支持 --，可反向遍历"],
          ["随机访问", "deque、vector", "支持 + n、下标、< 比较"],
          ["连续", "vector、array、string", "data() 可取地址，指针算术合法"],
        ],
      },
      {
        type: "code",
        title: "遍历中删除元素的三种写法",
        code: `// 1. 手动推进：erase 返回下一个有效位置
for (auto it = v.begin(); it != v.end(); ) {
    if (*it % 2 == 0) it = v.erase(it);
    else ++it;
}

// 2. erase-remove 惯用法
v.erase(std::remove_if(v.begin(), v.end(),
                       [](int x) { return x % 2 == 0; }),
        v.end());

// 3. C++20 容器统一接口
std::erase_if(v, [](int x) { return x % 2 == 0; });`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "越界与失效都通向未定义行为",
        text: "operator[] 不做边界检查，at() 才抛 std::out_of_range。vector 一旦重新分配，所有迭代器、指针和引用立即失效；erase 会让被删位置及其后的迭代器失效。不要把 end() 缓存在循环外再 push_back，也不要在范围 for 里修改容器结构。ASan 能抓堆越界，_GLIBCXX_ASSERTIONS 能把部分越界变成断言。调试时优先用 at() 或带边界检查的 span 定位，再把确认无问题的热点换回 operator[]。",
      },
      {
        type: "p",
        text: "双指针是数组章节最重要的算法模板：一个读指针扫描，一个写指针维护已处理区间。以有序数组去重为例，写指针永远不会超过读指针，因此原地覆盖不会破坏尚未读取的数据；每个元素只被比较一次，时间复杂度 O(n)，额外空间 O(1)。同类模板还能解决原地删除、合并两个有序数组、滑动窗口和分区问题。面试追问通常是：为什么写指针安全？答案是要么 write <= read 恒成立，要么写入位置已经在读指针之前。如果数组本身无序，去重就必须先排序或借助哈希表，时间复杂度会上升到 O(n log n)，或者付出 O(n) 额外空间。无论哪种写法，写指针之前的元素始终是已经确认的答案。",
      },
    ],
    deepDive: [
      { type: "h", text: "数组为什么不能按值传递" },
      {
        type: "p",
        text: "C 语言没有数组值语义，函数参数中的数组声明会被调整为指针，调用者传进来的只是首地址。C++ 为了兼容保留了这个规则，于是 void f(int a[10]) 与 void f(int* a) 完全等价，10 只是注释。想保留长度，可以使用数组引用模板、std::array 或 std::span。",
      },
      {
        type: "code",
        title: "三种保留长度的方式",
        code: `template <std::size_t N>
void byRef(int (&a)[N]);       // 只接受真正的数组

void byArray(const std::array<int, 4>& a);  // 长度属于类型

void bySpan(std::span<const int> a);        // 运行时长度，不拥有

std::vector<int> v{1, 2, 3};
bySpan(v);                     // 从容器隐式构造
bySpan({v.data(), v.size()});  // 显式构造`,
      },
      {
        type: "table",
        headers: ["接口", "是否检查长度", "能否接容器", "生命周期责任"],
        rows: [
          ["int* + n", "否", "需手动传", "调用者"],
          ["std::array<T,N>", "编译期固定", "否", "值语义拥有"],
          ["std::span<T>", "运行时", "是", "调用者必须保证存活"],
          ["const std::vector<T>&", "是", "是", "调用者"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "span 不延长生命周期",
        text: "std::span 只保存指针和长度，不拥有数据。std::span<const int> s = makeVector(); 会在临时 vector 销毁后悬垂。返回 span 的函数必须保证底层缓冲区比 span 活得更久，或者干脆返回值类型。",
      },
      {
        type: "p",
        text: "延伸追问一：为什么 vector 的迭代器在实现上通常就是指针？因为 vector 要求连续存储，指针天然满足随机访问迭代器的全部要求，而且 std::sort、std::lower_bound 等算法可以对指针做优化。追问二：insert 在没有扩容时安全吗？不安全，插入点之后的迭代器仍然失效，因为元素被搬移了。追问三：为什么 std::list 的 sort 是成员函数？标准算法要求随机访问迭代器，而 list 只提供双向迭代器。",
      },
    ],
    interview: [
      {
        q: "为什么标准库算法统一使用半开区间 [first, last)？",
        a: "半开区间让空区间自然表示为 first == last，不需要额外特判；遍历终止条件统一成 it != last；last 允许是 one-past-end，不指向真实元素，因此可以表示任意切片和空范围。代价是 last 不可解引用，调用者必须保证区间有效。",
      },
      {
        q: "std::span 能完全替代 const std::vector<int>& 作为参数吗？",
        a: "作为只读视图可以，它不绑定具体容器、不拥有数据、构造开销恒定，还能接 C 数组和指针区间。但它不延长生命周期，传入临时 vector 会悬垂；需要容器接口或所有权时仍应使用 vector。跨 ABI 传递时也不能把 span 当成稳定布局。",
      },
    ],
    quiz: [
      {
        q: "void f(int a[10]) 中参数 a 的实际类型是？",
        options: ["int[10]", "int*", "int(&)[10]", "std::array<int, 10>"],
        answer: 1,
        explanation:
          "数组参数会被调整（decay）为指向首元素的指针，长度 10 只是文档意义，不参与类型。想保留长度应使用数组引用或 std::span。",
      },
      {
        q: "两个指针分别指向两个不同数组的元素，对它们做减法会怎样？",
        options: [
          "得到字节距离",
          "得到元素距离",
          "未定义行为",
          "编译错误",
        ],
        answer: 2,
        explanation:
          "指针减法只对同一数组（含 one-past-end）内的指针有定义。跨数组相减是未定义行为；跨数组用关系运算符比较则是未指定结果。",
      },
    ],
    exercise: {
      title: "有序数组原地去重",
      brief:
        "读取一个非递减整数序列，用双指针原地删除重复元素，输出去重后的长度、删除个数和序列。禁止使用额外数组。",
      requirements: [
        "读取 n，再读取 n 个非递减排列的整数",
        "使用双指针原地修改 vector，额外空间 O(1)",
        "输出 unique: <去重后长度>",
        "输出 removed: <被删除的元素个数>",
        "输出 values: 后接去重后的序列，元素间用一个空格分隔",
      ],
      starter: `#include <iostream>
#include <vector>

std::size_t deduplicate(std::vector<int>& data) {
    if (data.empty()) return 0;
    std::size_t write = 1;
    for (std::size_t read = 1; read < data.size(); ++read) {
        // TODO: 若 data[read] 与写指针前一个元素不同，写回并推进 write
    }
    // TODO: 截断到 write 并返回新的长度
    return data.size();
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> data(static_cast<std::size_t>(n));
    for (int& value : data) std::cin >> value;

    const std::size_t unique = deduplicate(data);

    std::cout << "unique: " << unique << '\\n';
    // TODO: 输出 removed 与 values
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>

std::size_t deduplicate(std::vector<int>& data) {
    if (data.empty()) return 0;
    std::size_t write = 1;
    for (std::size_t read = 1; read < data.size(); ++read) {
        if (data[read] != data[write - 1]) {
            data[write] = data[read];
            ++write;
        }
    }
    data.resize(write);
    return write;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<int> data(static_cast<std::size_t>(n));
    for (int& value : data) std::cin >> value;

    const std::size_t unique = deduplicate(data);

    std::cout << "unique: " << unique << '\\n';
    std::cout << "removed: " << static_cast<std::size_t>(n) - unique << '\\n';
    std::cout << "values:";
    for (int value : data) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "write 从 1 开始，read 从 1 扫描；比较 data[read] 与 data[write-1]。不同则写回 data[write] 并自增。最后 resize(write) 截断尾部。",
      success: "你已经用 O(1) 额外空间完成原地压缩。双指针的价值不只在去重，而在于它把「读」和「写」解耦成两个可推理的游标。",
      tests: [
        {
          name: "混合重复",
          stdin: "6\n1 1 2 2 2 5\n",
          expected: "unique: 3\nremoved: 3\nvalues: 1 2 5\n",
        },
        {
          name: "全部相同",
          stdin: "5\n-3 -3 -3 -3 -3\n",
          expected: "unique: 1\nremoved: 4\nvalues: -3\n",
        },
        {
          name: "空输入",
          stdin: "0\n",
          expected: "unique: 0\nremoved: 0\nvalues:\n",
        },
      ],
    },
  },
  {
    id: "strings-streams",
    trackId: "core",
    order: 0,
    chapter: "C03 / 字符串与流",
    title: "std::string、string_view 与流式解析",
    subtitle: "文本处理的正确性，藏在所有权、生命周期和流状态里。",
    difficulty: 2,
    minutes: 36,
    tags: ["string", "string_view", "iostream", "parsing"],
    objectives: [
      "说清 string 的拥有语义与 c_str 的生命周期",
      "用 string_view 表达不拥有、零拷贝的只读视图",
      "正确处理 >> 与 getline 混用时的流状态",
      "用 from_chars 或 stoll 完成可校验的数值解析",
    ],
    concepts: [
      {
        type: "p",
        text: "std::string 拥有一段连续的字符缓冲区，同时维护 size 与 capacity。它是值类型：拷贝是深拷贝，成本 O(n)；移动通常只交换指针与长度，成本 O(1)。C++11 起 c_str() 保证返回以 NUL 结尾的缓冲区，C++17 起 data() 也可写。很多实现还有小字符串优化（SSO），把短字符串直接放在对象内部，避免一次堆分配，所以 sizeof(std::string) 并不等于一个指针加一个长度。容量通常按几何级数增长，push_back 的均摊复杂度是 O(1)，但单次触发扩容时仍然是 O(n) 的搬移。",
      },
      {
        type: "code",
        title: "常用操作与代价",
        code: `std::string s = "hello";
s += ", world";                  // 追加，均摊 O(1)，可能扩容
auto pos = s.find("world");      // 6，找不到返回 npos
std::string sub = s.substr(0, 5); // O(n) 拷贝
s.replace(0, 5, "hi");           // 可能搬移尾部

std::string t = std::string("a") + "b";  // 正确：左边是 string
using namespace std::string_literals;
std::string u = "a"s + "b";      // 字面量后缀，同样正确`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "字面量不能直接相加",
        text: "\"a\" + \"b\" 是两个 const char* 相加，编译器会直接报错；至少有一边要是 std::string。另一个常见错误是保存 c_str() 返回的指针后再修改字符串：一旦扩容，旧缓冲区被释放，指针立即悬垂。",
      },
      {
        type: "p",
        text: "std::string_view 是 C++17 引入的非拥有视图，内部只有一个指针和一个长度。构造、拷贝、截取子串都是 O(1)，不会分配内存。它不保证以 NUL 结尾，也没有 c_str()，因此不能直接传给要求 C 字符串的接口。string_view 适合做只读参数：void parse(std::string_view line)，既能接 string，也能接字面量和字符数组，还不会为临时对象付出拷贝成本。",
      },
      {
        type: "table",
        headers: ["类型", "拥有数据", "保证 NUL 结尾", "典型成本"],
        rows: [
          ["std::string", "是", "是（c_str）", "构造与拷贝 O(n)"],
          ["std::string_view", "否", "否", "复制 O(1)，零分配"],
          ["const char*", "否", "按约定", "需 strlen 才能知道长度"],
          ["char[N]", "是", "通常", "固定长度，传参会退化"],
        ],
      },
      {
        type: "h",
        text: "iostream 是一台状态机",
      },
      {
        type: "p",
        text: "流对象维护 goodbit、eofbit、failbit、badbit 四种状态。operator>> 默认跳过前导空白，再按目标类型解析；解析失败会置 failbit，且不一定消耗掉出错字符。std::getline 读取到分隔符为止，把分隔符从流中取走但不会存进字符串。于是 cin >> n 之后缓冲区里还留着换行符，紧接着的 getline 会立刻读到空行，这是最经典的输入 bug。解决办法是 ignore 掉剩余字符，或者用 std::ws 跳过空白。判断读取是否成功要看流本身，而不是只看字符串内容。分隔符不会被存入结果，连续空行会得到空串而不是被自动跳过。格式化输入一旦失败，后续读取通常会继续失败，必须 clear() 状态并处理剩余字符后才能恢复。",
      },
      {
        type: "code",
        title: "混用 >> 与 getline 的正确姿势",
        code: `int n = 0;
std::cin >> n;

std::string line;
std::getline(std::cin >> std::ws, line);  // 跳过残留换行与空白

// 逐行读取直到 EOF：流可转换为 bool
while (std::getline(std::cin, line)) {
    if (line.empty()) continue;
    // 处理 line
}

// 等价写法：先 ignore 掉当前行剩余内容
// std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\\n');`,
      },
      {
        type: "h",
        text: "解析、格式化与常见陷阱",
      },
      {
        type: "p",
        text: "stoi / stoll 接受一个可选的 pos 指针，用来报告解析停止的位置；它们会抛 invalid_argument 或 out_of_range。关键陷阱是 stoi(\"12abc\") 会安静地返回 12，只有检查 pos 是否到达字符串末尾，才能发现尾部垃圾。from_chars 是更现代的选择：不抛异常、不分配、不受 locale 影响，返回 error_code 与停止指针，适合高性能解析。按分隔符切分则可以用 istringstream 配合 getline(ss, token, ',')。格式化输出方面，setw 只影响下一个输出项，setfill 会持续生效；fixed 与 setprecision 控制小数位；需要拼出复杂字符串时，ostringstream 往往比一串 << 更好维护。输入规模很大时，ios::sync_with_stdio(false) 与 cin.tie(nullptr) 能显著减少流缓冲和刷新开销，但关闭同步后不要再混用 C 风格 I/O 并依赖其顺序。",
      },
      {
        type: "code",
        title: "可校验的 key=value 解析",
        code: `#include <charconv>
#include <string>
#include <string_view>

bool parseValue(std::string_view text, long long& out) {
    const char* first = text.data();
    const char* last = text.data() + text.size();
    auto [ptr, ec] = std::from_chars(first, last, out);
    return ec == std::errc{} && ptr == last;
}

std::string line = "alpha=42";
const std::size_t eq = line.find('=');
if (eq != std::string::npos) {
    std::string key = line.substr(0, eq);
    long long value = 0;
    if (parseValue(std::string_view(line).substr(eq + 1), value)) {
        // 使用 key 与 value
    }
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "string_view 不延长任何东西的生命周期",
        text: "std::string_view sv = makeString(); 或 return std::string_view(localString); 都会在底层 string 销毁后悬垂。string_view 只适合做函数参数或短期局部变量；需要跨越作用域保存时，转成 std::string 拥有数据。",
      },
    ],
    deepDive: [
      { type: "h", text: "SSO、COW 与字符串的移动" },
      {
        type: "p",
        text: "SSO 把短字符串的内联缓冲区放进 string 对象内部，典型实现是 libstdc++ 的 15 字节和 libc++ 的 22 字节，但标准没有规定阈值。它解释了为什么短字符串构造不分配、为什么 sizeof(string) 偏大、为什么移动一个短字符串仍可能复制内联缓冲区。C++11 的迭代器失效规则与线程安全要求实际上排除了写时复制（COW），因为 COW 会让 operator[] 的引用语义和并发只读访问变得难以定义，所以不要期待两个拷贝共享缓冲区。",
      },
      {
        type: "code",
        title: "所有权与生命周期",
        code: `std::string make();
std::string_view bad() {
    std::string local = "temporary";
    return local;                 // 悬垂：local 已销毁
}

std::string good() {
    return make();                // 返回值拥有数据
}

std::string s = "hello";
const char* p = s.c_str();
s += " world";                    // 可能扩容
// p 现在可能悬垂，不能再使用`,
      },
      {
        type: "table",
        headers: ["操作", "复杂度", "备注"],
        rows: [
          ["find / rfind", "最坏 O(n*m)", "朴素匹配，长文本可考虑其他算法"],
          ["substr", "O(n)", "拷贝出新 string"],
          ["append / push_back", "均摊 O(1)", "扩容时搬移全部字符"],
          ["insert / erase 中间", "O(n)", "尾部搬移"],
          ["string_view::substr", "O(1)", "只调整指针与长度"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "参数用 string_view，存储用 string",
        text: "只读参数用 std::string_view 可以避免临时 string 分配；一旦需要保存、修改或返回，就转成 std::string。函数返回类型永远不要是 string_view，除非它能证明底层缓冲区比返回值活得更久，例如返回某个静态常量。",
      },
      {
        type: "p",
        text: "延伸追问一：为什么 getline 返回 istream& 而不是 string？为了支持链式调用和 while (getline(...)) 的状态判断，同时避免返回时再拷贝一次；读取失败时字符串内容可能是部分数据，必须以流状态为准。追问二：eofbit 与 failbit 有什么区别？读到文件末尾才置 eofbit，格式化解析失败置 failbit；getline 在 EOF 且一个字符都没读到时会同时置 eofbit 与 failbit。追问三：UTF-8 下 string 的 size 是什么？是字节数，不是字符数；按字节截断可能把一个多字节码点切成两半。",
      },
    ],
    interview: [
      {
        q: "为什么 std::getline 返回流引用而不是 std::string？",
        a: "返回流引用支持链式调用，也让 while (std::getline(cin, line)) 能借助流到 bool 的转换判断读取是否成功，同时避免多一次字符串拷贝。注意读取失败时 line 里可能是部分内容，正确性应以流状态为准。",
      },
      {
        q: "string_view 作为函数参数应该传值还是传 const 引用？",
        a: "传值。它通常只有指针和长度两个机器字，拷贝成本极低，传值还能避免引用别名和悬垂引用带来的心智负担。真正的风险不在参数形式，而在返回或长期保存指向临时字符串的 view。",
      },
    ],
    quiz: [
      {
        q: "int n; std::cin >> n; std::string line; std::getline(std::cin, line); 之后 line 的内容通常是？",
        options: [
          "下一行的完整内容",
          "空字符串，因为换行符还留在流里",
          "数字 n 的文本形式",
          "未定义行为",
        ],
        answer: 1,
        explanation:
          "operator>> 解析完数字后不消费行尾换行符，getline 立即遇到它并返回空串。应先 ignore 或使用 std::ws。",
      },
      {
        q: "关于 std::string_view，哪项描述正确？",
        options: [
          "它拥有字符缓冲区并负责释放",
          "它保证以 NUL 结尾",
          "它不拥有字符，底层缓冲区必须比它活得久",
          "它只能从 std::string 构造",
        ],
        answer: 2,
        explanation:
          "string_view 只是指针加长度的视图，不拥有数据、不保证 NUL 结尾，可从 string、字面量、字符数组等构造；底层销毁后视图即悬垂。",
      },
    ],
    exercise: {
      title: "key=value 聚合器",
      brief:
        "读取 n 行 key=value，按键累加整数值，最后按字典序输出每个键的合计与总和。练习 getline、字符串切分与 64 位累加。",
      requirements: [
        "第一行读取整数 n，随后读取 n 行，每行形如 key=value",
        "key 不含空格与等号，value 为可能为负的十进制整数",
        "同一个 key 出现多次时累加其 value",
        "按 key 的字典序输出 key: sum，每行一个",
        "最后输出 total: sum，总和用 long long 保存",
      ],
      starter: `#include <iostream>
#include <map>
#include <string>

int main() {
    int n = 0;
    std::cin >> n;

    std::string line;
    std::getline(std::cin, line);  // 吃掉第一行剩余换行

    std::map<std::string, long long> totals;
    for (int i = 0; i < n; ++i) {
        std::getline(std::cin, line);
        // TODO: 找到 '='，拆出 key 与 value，累加到 totals
    }

    long long total = 0;
    for (const auto& entry : totals) {
        // TODO: 输出 key: value，并累加 total
    }
    std::cout << "total: " << total << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string line;
    std::getline(std::cin, line);  // 吃掉第一行剩余换行

    std::map<std::string, long long> totals;
    for (int i = 0; i < n && std::getline(std::cin, line); ++i) {
        const std::size_t eq = line.find('=');
        if (eq == std::string::npos || eq == 0) continue;
        const std::string key = line.substr(0, eq);
        const long long value = std::stoll(line.substr(eq + 1));
        totals[key] += value;
    }

    long long total = 0;
    for (const auto& [key, sum] : totals) {
        std::cout << key << ": " << sum << '\\n';
        total += sum;
    }
    std::cout << "total: " << total << '\\n';
    return 0;
}`,
      hint: "先 getline 吃掉第一行换行。每行用 find('=') 定位，substr 切出 key 与 value，stoll 转成 long long 后累加。map 已经按 key 排序。",
      success: "你已经把非结构化文本拆成结构化数据，并用 64 位累加避免了溢出。下一步，用类型而不是注释来表达数据约束。",
      tests: [
        {
          name: "重复键与负数",
          stdin: "4\nalpha=3\nbeta=-1\nalpha=4\ngamma=10\n",
          expected: "alpha: 7\nbeta: -1\ngamma: 10\ntotal: 16\n",
        },
        {
          name: "空输入",
          stdin: "0\n",
          expected: "total: 0\n",
        },
        {
          name: "总和超过 int",
          stdin: "5\na=1\nb=2\na=-1\nc=1500000000\nd=1500000000\n",
          expected:
            "a: 0\nb: 2\nc: 1500000000\nd: 1500000000\ntotal: 3000000002\n",
        },
      ],
    },
  },
  {
    id: "structs-enums",
    trackId: "core",
    order: 0,
    chapter: "C04 / 聚合与强类型",
    title: "struct、enum class 与排序契约",
    subtitle: "让字段顺序、类型边界和比较规则一起为正确性服务。",
    difficulty: 2,
    minutes: 33,
    tags: ["struct", "enum-class", "layout", "sorting"],
    objectives: [
      "用聚合初始化与指定初始化器构造数据对象",
      "解释对齐、填充与成员声明顺序对 sizeof 的影响",
      "用 enum class 建立不可隐式转换的强类型",
      "写出满足严格弱序的比较器并正确打破平局",
    ],
    concepts: [
      {
        type: "p",
        text: "struct 把一组有名字的字段组合成一个类型，默认 public；class 的唯一区别是默认 private，以及默认继承方式。把 struct 用作纯数据聚合、把 class 用作维护不变量的封装，是常见的工程约定，但语言并不强制。理解聚合初始化、布局和比较规则，是从「会定义结构体」走向「能设计值类型」的分水岭。",
      },
      {
        type: "code",
        title: "聚合初始化与指定初始化器",
        code: `struct Point {
    int x = 0;
    int y = 0;
};

Point a{1, 2};                 // 聚合初始化
Point b{.x = 3, .y = 4};       // C++20 指定初始化器
Point c{.x = 5};               // y 使用默认成员初始值 0
// Point d{.y = 1, .x = 2};    // 错误：指示符顺序必须与声明一致

struct Student {
    std::string name;
    int score = 0;
};`,
      },
      {
        type: "table",
        headers: ["构造", "默认访问", "典型用途", "注意"],
        rows: [
          ["struct", "public", "数据聚合、值对象", "字段多时注意布局"],
          ["class", "private", "封装不变量", "需要接口而不是裸字段"],
          ["union", "public", "同一存储的多种视图", "需手动管理生命周期"],
          ["enum class", "public", "强类型常量集合", "不隐式转换为整数"],
        ],
      },
      {
        type: "h",
        text: "布局、对齐与填充",
      },
      {
        type: "p",
        text: "标准布局类型的非静态成员按声明顺序排列，但编译器会在成员之间插入填充字节，使每个成员的地址满足其对齐要求。结构体的对齐等于最大成员对齐，总大小必须是最大对齐的整数倍，因此末尾也可能有填充。把大的成员放前面、小的放后面，通常能减少填充；但这会改变内存布局，跨库边界时不能随意重排。offsetof 只对标准布局类型有定义，空类的大小至少是 1，空基类优化可以让空基类不占额外空间。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要用 memcpy 序列化结构体",
        text: "填充字节的值是不确定的，直接写文件或发网络会把垃圾数据一起带出去；不同编译器的对齐、端序和 ABI 也可能不同。含指针、虚函数或 std::string 的结构体更不能按字节拷贝。正确做法是逐字段序列化，并显式规定字节序与版本。",
      },
      {
        type: "h",
        text: "enum class：把常量关进类型里",
      },
      {
        type: "p",
        text: "无作用域 enum 的枚举名会泄漏到外层作用域，而且可以隐式转换成 int，两个不同枚举之间也能互相比较，类型系统几乎不起作用。enum class 把枚举名限制在作用域内，禁止隐式转换，必须显式 static_cast 才能取出底层值。它还可以指定底层类型，例如 enum class Grade : std::uint8_t，从而控制大小并支持前置声明。代价是输出、算术和数组下标都需要显式转换，但这正是强类型想要你付出的成本。",
      },
      {
        type: "code",
        title: "强类型枚举与 switch",
        code: `enum class Grade : std::uint8_t { A, B, C, F };

const char* toString(Grade g) {
    switch (g) {
        case Grade::A: return "A";
        case Grade::B: return "B";
        case Grade::C: return "C";
        case Grade::F: return "F";
    }
    return "?";
}

Grade g = Grade::B;
// int x = g;                        // 错误：不隐式转换
int x = static_cast<int>(g);         // 显式取出底层值
bool pass = (g == Grade::A || g == Grade::B);`,
      },
      {
        type: "p",
        text: "排序的比较器是另一个容易被低估的契约。std::sort 要求 comp 满足严格弱序：comp(x, x) 必须为 false，comp(x, y) 与 comp(y, x) 不能同时为 true，且等价关系要可传递。比较器返回 true 的含义是「x 必须排在 y 前面」，相等时应该返回 false。用 a.score <= b.score 会把相等元素也判成「小于」，违反不可自反性，可能让排序越界或陷入循环，属于未定义行为。std::sort 不保证稳定，需要保持同分元素的原始顺序时用 std::stable_sort。",
      },
      {
        type: "code",
        title: "先按分数降序，再按名字升序",
        code: `std::sort(students.begin(), students.end(),
          [](const Student& a, const Student& b) {
              if (a.score != b.score) return a.score > b.score;
              return a.name < b.name;   // 平局时用第二关键字
          });

// C++20 三路比较：按成员声明顺序逐项比较
struct Version {
    int major = 0;
    int minor = 0;
    auto operator<=>(const Version&) const = default;
};`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "比较器捕获的引用必须活得够久",
        text: "lambda 按引用捕获外部状态时，sort 执行期间该状态必须有效。sort 是同步调用，通常没问题；但把比较器存进容器或异步任务后再用，就可能悬垂。另一个常见错误是比较器里修改元素，这会让排序算法基于不断变化的值做决策。",
      },
    ],
    deepDive: [
      { type: "h", text: "标准布局、平凡复制与 bit_cast" },
      {
        type: "p",
        text: "trivially copyable 表示对象可以按字节复制，复制出的对象与原对象值相同；standard-layout 约束成员顺序、访问控制和虚函数，使布局更可预测；aggregate 则决定能否用花括号初始化。三者经常被混为一谈，但标准里是不同概念。即使是 trivially copyable 类型，也不能用 memcmp 比较，因为填充字节没有确定值。",
      },
      {
        type: "table",
        headers: ["类型特征", "大致含义", "工程意义"],
        rows: [
          ["is_trivially_copyable", "可按字节复制", "可 memcpy，可跨边界传原始字节"],
          ["is_standard_layout", "布局规则可预测", "offsetof 有定义，便于与 C 互操作"],
          ["is_aggregate", "无自定义构造/私有成员", "支持花括号与指定初始化"],
          ["is_empty", "没有非静态数据与虚函数", "可触发空基类优化"],
        ],
      },
      {
        type: "code",
        title: "编译期检查与按位重解释",
        code: `#include <array>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <type_traits>

struct Header {
    std::uint32_t magic;
    std::uint16_t version;
    std::uint16_t flags;
};

static_assert(std::is_trivially_copyable_v<Header>);
static_assert(std::is_standard_layout_v<Header>);
static_assert(sizeof(Header) == 8);

Header h{0x4D5A, 1, 0};
auto bits = std::bit_cast<std::array<std::byte, 8>>(h);`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "#pragma pack 不是免费的",
        text: "pack(1) 能消除填充，让结构体大小等于字段之和，但会产生非对齐访问。x86 上通常只是变慢，ARM 某些配置会直接触发异常；编译器只能退化成逐字节读写。网络协议解析应显式按字节读取，而不是依赖打包后的结构体布局。",
      },
      {
        type: "p",
        text: "延伸追问一：为什么空类 sizeof 是 1？标准要求同类型的不同对象地址不同，空类必须占至少一个字节；作为基类时可以被优化到不占空间。追问二：多态类的对象里有什么？通常有一个指向虚函数表的指针，因此 sizeof 会增加一个指针大小，且拷贝语义要特别小心。追问三：多重继承下派生类指针转基类指针为什么可能调整地址？因为不同基类子对象在派生对象中的偏移不同，转换需要加上偏移量。",
      },
    ],
    interview: [
      {
        q: "为什么调整 struct 成员顺序能减小 sizeof，跨库时却又不能随便调？",
        a: "编译器按每个成员的对齐要求插入填充，把大成员放前面通常能减少内部空洞，所以 sizeof 会变小。但成员偏移是 ABI 的一部分，已经编译好的调用方会按旧偏移读写字段，重排会破坏二进制兼容。对外暴露的结构体应固定布局、使用固定宽度类型，并通过版本化协议演进。",
      },
      {
        q: "给 enum class 指定底层类型 : std::uint8_t，收益和风险分别是什么？",
        a: "收益是大小固定、可以前置声明，嵌入结构体或协议字段时更省空间，布局也更可控。风险是取值范围变窄，新增枚举值可能溢出；跨 ABI 或跨语言传递时，双方必须约定同一个底层类型，序列化时按固定宽度显式写出，而不是按对象字节拷贝。",
      },
    ],
    quiz: [
      {
        q: "enum class 相比无作用域 enum 的核心优势是？",
        options: [
          "枚举值一定更小",
          "枚举名有作用域且不会隐式转换为整数",
          "支持更多枚举值",
          "自动生成字符串",
        ],
        answer: 1,
        explanation:
          "enum class 把枚举名限制在作用域内，并禁止隐式转换到整数或其他枚举，必须显式 static_cast；它还允许指定底层类型。",
      },
      {
        q: "排序比较器写成 a.score <= b.score 最直接的后果是？",
        options: [
          "排序结果一定稳定",
          "相等元素顺序反转",
          "违反严格弱序，行为未定义",
          "编译错误",
        ],
        answer: 2,
        explanation:
          "相等时 <= 返回 true，破坏 comp(x,x) == false 的要求，排序算法可能越界或死循环。相等应返回 false。",
      },
    ],
    exercise: {
      title: "学生成绩榜",
      brief:
        "读取 n 名学生的姓名与分数，按分数降序、同分按姓名升序排序，并输出分数对应的等级。练习聚合、enum class 与比较器。",
      requirements: [
        "读取 n，随后 n 行，每行是 name score",
        "分数为 0 到 100 的整数，姓名不含空格",
        "按 score 降序排序；score 相同时按 name 的字典序升序",
        "用 enum class Grade 表示等级：>=90 A，>=80 B，>=60 C，其余 F",
        "每行输出 name score grade，三者用一个空格分隔",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

enum class Grade { A, B, C, F };

Grade gradeOf(int score) {
    // TODO: 按 90 / 80 / 60 三个分界返回等级
    return Grade::F;
}

const char* toString(Grade grade) {
    // TODO: 用 switch 覆盖四个枚举值
    return "?";
}

struct Student {
    std::string name;
    int score = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Student> students;
    students.reserve(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        Student student;
        std::cin >> student.name >> student.score;
        // TODO: 放入 students
    }

    // TODO: 排序：分数降序，同分姓名升序
    // TODO: 输出 name score grade
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <string>
#include <utility>
#include <vector>

enum class Grade { A, B, C, F };

Grade gradeOf(int score) {
    if (score >= 90) return Grade::A;
    if (score >= 80) return Grade::B;
    if (score >= 60) return Grade::C;
    return Grade::F;
}

const char* toString(Grade grade) {
    switch (grade) {
        case Grade::A: return "A";
        case Grade::B: return "B";
        case Grade::C: return "C";
        case Grade::F: return "F";
    }
    return "?";
}

struct Student {
    std::string name;
    int score = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Student> students;
    students.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Student student;
        std::cin >> student.name >> student.score;
        students.push_back(std::move(student));
    }

    std::sort(students.begin(), students.end(),
              [](const Student& a, const Student& b) {
                  if (a.score != b.score) return a.score > b.score;
                  return a.name < b.name;
              });

    for (const Student& student : students) {
        std::cout << student.name << ' ' << student.score << ' '
                  << toString(gradeOf(student.score)) << '\\n';
    }
    return 0;
}`,
      hint: "比较器先比较分数：不同则返回 a.score > b.score；相同再返回 a.name < b.name。等级函数按 90、80、60 从高到低判断。",
      success: "你定义了一个有名字的值类型，并为它写下了可被标准库依赖的比较契约。下一步，学习如何在它出错时快速定位。",
      tests: [
        {
          name: "同分按姓名排序",
          stdin: "5\nZoe 75\nAlice 92\nBob 88\nCara 88\nDan 59\n",
          expected:
            "Alice 92 A\nBob 88 B\nCara 88 B\nZoe 75 C\nDan 59 F\n",
        },
        {
          name: "全部同分",
          stdin: "3\ncharlie 70\nalpha 70\nbravo 70\n",
          expected:
            "alpha 70 C\nbravo 70 C\ncharlie 70 C\n",
        },
        {
          name: "等级边界",
          stdin: "4\nD 59\nA 90\nC 60\nB 89\n",
          expected:
            "A 90 A\nB 89 B\nC 60 C\nD 59 F\n",
        },
      ],
    },
  },
  {
    id: "debugging",
    trackId: "core",
    order: 0,
    chapter: "C05 / 调试与错误处理",
    title: "assert、optional 与消毒器",
    subtitle: "先让错误可见，再让错误不可能悄悄发生。",
    difficulty: 3,
    minutes: 38,
    tags: ["assert", "optional", "sanitizer", "debugging"],
    objectives: [
      "区分开发期断言、可预期缺失与真正的运行时错误",
      "用 std::optional 表达可能没有结果的计算",
      "用 ASan 与 UBSan 把未定义行为变成可定位的报告",
      "建立复现、最小化、假设、验证的调试循环",
    ],
    concepts: [
      {
        type: "p",
        text: "调试不是盯着代码发呆，而是一个可重复的实验循环：先稳定复现，再把输入或代码范围二分缩小，提出一个能被证伪的假设，最后用日志、断点或消毒器验证。第一步永远是看退出码和 stderr，而不是从第一行源码开始读。编译错误看第一条，链接错误看缺失符号，运行错误看崩溃栈和内存报告，三类问题的入口完全不同。定位复杂 bug 时，先做输入最小化：用二分法删掉无关的行、字段和步骤，直到剩下仍然能复现的最小样例；再做版本二分，确认哪个提交、哪个依赖升级、哪个编译选项引入了问题。运行期可以用 gdb/lldb 的 break、watch、bt、frame 和 core dump，也可以分层加日志，但日志要带上下文而不是只打印「here」。每次只改一个变量，改完立即验证，避免同时改动多处导致无法归因。",
      },
      {
        type: "h",
        text: "assert 是开发期的契约，不是输入校验",
      },
      {
        type: "p",
        text: "assert 用来声明「这里绝不应该发生」的内部不变量，例如索引必须小于长度、状态机不可能进入某个分支。它在定义 NDEBUG 时会被预处理掉，因此绝不能把必要逻辑或副作用写进断言。用户输入、文件格式、网络数据这些外部条件应该用返回码、异常或 optional 处理，而不是 assert。static_assert 则在编译期检查类型大小、常量表达式等条件，不产生运行时代价。",
      },
      {
        type: "code",
        title: "两种断言，两种时机",
        code: `#include <cassert>
#include <cstddef>
#include <type_traits>
#include <vector>

int at(const std::vector<int>& values, std::size_t index) {
    assert(index < values.size() && "index out of range");
    return values[index];
}

static_assert(sizeof(int) == 4, "本项目要求 32 位 int");
static_assert(std::is_trivially_copyable_v<int>);`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "断言里的副作用会消失",
        text: "assert(++i < n) 在 release 构建里连 ++i 都不会执行，程序逻辑随之改变。断言只应读取状态，不应修改状态、不应调用有副作用的函数，也不应依赖它完成任何初始化。",
      },
      {
        type: "h",
        text: "optional：把「可能没有」写进类型",
      },
      {
        type: "p",
        text: "std::optional<T> 表示一个可能有值、也可能为空的对象，它不分配堆内存，空状态不携带错误原因。它适合「找不到」「没有配置」「输入为空」这类可预期的缺失，而不是用来替代异常处理所有错误。访问空 optional 的 value() 会抛 std::bad_optional_access，operator* 则不检查，空时是未定义行为。optional<T&> 不合法，需要引用语义时用 T* 或 reference_wrapper。optional<bool> 有三态：有 true、有 false、无值，这正是它比 bool 加哨兵值更安全的地方。",
      },
      {
        type: "code",
        title: "用 optional 表达可失败的除法",
        code: `#include <iostream>
#include <limits>
#include <optional>

std::optional<long long> safeDivide(long long a, long long b) {
    if (b == 0) return std::nullopt;
    if (a == std::numeric_limits<long long>::min() && b == -1) {
        return std::nullopt;   // 结果无法用 long long 表示
    }
    return a / b;
}

if (auto q = safeDivide(7, 2)) {
    std::cout << *q << '\\n';       // 3
} else {
    std::cout << "no result\\n";
}`,
      },
      {
        type: "p",
        text: "错误处理手段应该按语义分层：assert 表示程序 bug，optional 表示正常的缺失，error_code 表示系统调用或库的失败码，异常表示构造失败或无法在本地恢复的错误，C++23 的 expected 则同时携带值与错误原因。选择哪一种，取决于调用者是否需要知道「为什么失败」，以及失败是否属于正常控制流。把所有失败都塞进 bool 返回值，最终会丢失定位问题所需的信息。",
      },
      {
        type: "table",
        headers: ["工具", "主要检测", "典型报告", "相对开销"],
        rows: [
          ["AddressSanitizer", "越界、悬垂、double free、泄漏", "heap-use-after-free", "约 2 倍"],
          ["UndefinedBehaviorSanitizer", "有符号溢出、非法移位、空指针、对齐", "runtime error: signed integer overflow", "较小"],
          ["ThreadSanitizer", "数据竞争、锁顺序问题", "data race on variable", "5 到 10 倍"],
          ["MemorySanitizer", "读取未初始化内存", "use-of-uninitialized-value", "约 3 倍"],
        ],
      },
      {
        type: "p",
        text: "ASan 通过编译期插桩和影子内存记录每一块内存的可访问性，在堆、栈、全局对象周围布置红区，因此能精确报告越界和 use-after-free；LeakSanitizer 通常在 ASan 退出时顺带检查泄漏。UBSan 检查语言层面的未定义行为，例如有符号整数溢出、移位量越界、空指针解引用和对齐错误。它们可以组合使用，但 ASan 与 TSan 不能同时开启。开发构建建议使用 -O1 -g -fno-omit-frame-pointer，既保留可读栈又不过度优化掉现场。",
      },
      {
        type: "code",
        title: "把消毒器加进开发构建",
        code: `clang++ -std=c++20 -O1 -g -fsanitize=address,undefined -fno-omit-frame-pointer main.cpp -o main

# 让 ASan 在第一次错误时直接 abort，便于断点与 core
ASAN_OPTIONS=abort_on_error=1 ./main

# 单独跑 UBSan 并打印完整栈
clang++ -std=c++20 -O1 -g -fsanitize=undefined main.cpp -o main`,
      },
    ],
    deepDive: [
      { type: "h", text: "optional 的实现与语义陷阱" },
      {
        type: "p",
        text: "典型实现用一块足够容纳 T 的对齐存储加一个 bool 标志，因此 sizeof(optional<T>) 通常大于 sizeof(T)，但不会发生堆分配。空 optional 与「T 的默认值」是两件不同的事：0 是有效值，nullopt 才是没有值。比较时 nullopt 小于任何有值对象；两个有值对象按 T 的规则比较。不要用 optional 表示错误原因，也不要在热路径里反复构造销毁大对象。",
      },
      {
        type: "code",
        title: "空值与解引用的边界",
        code: `std::optional<int> maybe;
// int x = *maybe;          // 未定义行为：没有值
// int y = maybe.value();   // 抛 std::bad_optional_access

int z = maybe.value_or(-1); // 安全，返回默认值
if (maybe.has_value()) {
    int w = maybe.value();
}

std::optional<std::string> name;
name.emplace("Ada");        // 原地构造，避免临时对象
name.reset();               // 重新变为空`,
      },
      {
        type: "table",
        headers: ["方案", "能表达错误原因", "运行期开销", "适用场景"],
        rows: [
          ["assert", "否", "release 为零", "内部不变量、程序 bug"],
          ["optional", "否", "很小", "可预期的缺失"],
          ["error_code", "是（错误码）", "很小", "系统调用、库边界"],
          ["expected", "是（任意错误类型）", "中等", "需要携带上下文（C++23）"],
          ["异常", "是（类型与消息）", "抛出时较高", "构造失败、跨层传播"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "异常不是控制流",
        text: "不要用异常处理「找不到」这种正常分支，也不要在析构函数里抛出异常。noexcept 会影响 vector 在扩容时选择移动还是拷贝；关闭异常（-fno-exceptions）后，optional::value 在空值时的行为会变成终止程序。",
      },
      {
        type: "p",
        text: "延伸追问一：为什么只在 -O2 出现的 bug 优先怀疑未定义行为？因为优化器可以假设有符号溢出、越界、严格别名违规不会发生，从而删除或重排代码；-O0 只是碰巧保留了“看起来正确”的指令。追问二：读到 heap-use-after-free 报告先看什么？先看 READ/WRITE 发生在哪一行，再看 freed by 的调用栈确认谁释放了对象，最后看 allocated by 确认所有权归属。追问三：use-after-scope 与普通悬垂有什么区别？前者指向已经离开作用域的栈变量，ASan 需要开启 use-after-scope 检测才能报告。",
      },
    ],
    interview: [
      {
        q: "只在 -O2 出现、-O0 正常的 bug 应该怎么查？",
        a: "优先怀疑未定义行为：有符号溢出、越界、未初始化读取、严格别名违规或数据竞争。优化器会基于“UB 不会发生”重排和删除代码，-O0 只是碰巧保留了直觉上的结果。用 -O2 加 UBSan/ASan 复现，再对比关闭特定优化选项来缩小范围。",
      },
      {
        q: "读到 ASan 的 heap-use-after-free 报告，第一步看什么？",
        a: "先看访问类型和源码行（READ/WRITE of size），再看 freed by 的调用栈确认谁释放了对象，最后看 allocated by 确认生命周期归属。修复方向通常是明确所有权、延长对象寿命或缩短借用期限，而不是简单删掉 delete。",
      },
    ],
    quiz: [
      {
        q: "定义 NDEBUG 后，assert(++i < n) 会发生什么？",
        options: [
          "断言仍然执行，只是不打印",
          "整个表达式被移除，++i 不会执行",
          "编译错误",
          "运行时抛异常",
        ],
        answer: 1,
        explanation:
          "NDEBUG 下 assert 被预处理为无操作，参数表达式完全消失，因此副作用也不会发生。这正是断言里不能写副作用的原因。",
      },
      {
        q: "对空的 std::optional 调用 value() 会怎样？",
        options: [
          "返回 T 的默认值",
          "返回 nullopt",
          "抛 std::bad_optional_access",
          "未定义行为",
        ],
        answer: 2,
        explanation:
          "value() 在无值时抛 bad_optional_access；operator* 不检查，空值时才是未定义行为。value_or 则返回调用者提供的默认值。",
      },
    ],
    exercise: {
      title: "安全整数除法",
      brief:
        "读取 n 组整数对，用返回 std::optional 的函数完成除法，分别处理除零与 LLONG_MIN / -1 溢出，输出商或错误原因。",
      requirements: [
        "读取 n，随后 n 行，每行两个 long long：a b",
        "实现 std::optional<long long> safeDivide(long long a, long long b)",
        "b 为 0 时输出 error: division by zero",
        "a 为 LLONG_MIN 且 b 为 -1 时输出 error: overflow",
        "其余情况输出 q: <a / b>，遵循 C++ 向零截断的整数除法",
      ],
      starter: `#include <iostream>
#include <limits>
#include <optional>

std::optional<long long> safeDivide(long long a, long long b) {
    // TODO: 处理 b == 0 与 LLONG_MIN / -1 两种失败
    return std::nullopt;
}

int main() {
    int n = 0;
    std::cin >> n;
    for (int i = 0; i < n; ++i) {
        long long a = 0;
        long long b = 0;
        std::cin >> a >> b;
        // TODO: 输出商或对应错误
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <limits>
#include <optional>

std::optional<long long> safeDivide(long long a, long long b) {
    if (b == 0) return std::nullopt;
    if (a == std::numeric_limits<long long>::min() && b == -1) {
        return std::nullopt;
    }
    return a / b;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    for (int i = 0; i < n; ++i) {
        long long a = 0;
        long long b = 0;
        std::cin >> a >> b;

        if (b == 0) {
            std::cout << "error: division by zero\\n";
            continue;
        }
        const auto quotient = safeDivide(a, b);
        if (quotient) {
            std::cout << "q: " << *quotient << '\\n';
        } else {
            std::cout << "error: overflow\\n";
        }
    }
    return 0;
}`,
      hint: "先判 b == 0，再判 a 是否等于 numeric_limits<long long>::min() 且 b == -1。optional 的 operator bool 只表示是否有值，值为 0 时仍然为 true。",
      success: "你把「失败」编码进了返回类型，而不是靠调用者猜。下一步，看看预处理器如何在编译之前改变你写的代码。",
      tests: [
        {
          name: "正常、除零与溢出",
          stdin: "4\n7 2\n-7 2\n1 0\n-9223372036854775808 -1\n",
          expected:
            "q: 3\nq: -3\nerror: division by zero\nerror: overflow\n",
        },
        {
          name: "零商与负除数",
          stdin: "3\n0 5\n5 -5\n-9223372036854775808 1\n",
          expected:
            "q: 0\nq: -1\nq: -9223372036854775808\n",
        },
        {
          name: "最大商",
          stdin: "1\n9223372036854775807 1\n",
          expected: "q: 9223372036854775807\n",
        },
      ],
    },
  },
  {
    id: "preprocessor",
    trackId: "core",
    order: 0,
    chapter: "C06 / 预处理与构建",
    title: "预处理、ODR 与 constexpr 替代宏",
    subtitle: "在编译器看到代码之前，预处理器已经改写了它。",
    difficulty: 3,
    minutes: 35,
    tags: ["preprocessor", "macro", "odr", "constexpr"],
    objectives: [
      "说清 #include、#define 与条件编译的真实行为",
      "用 include guard 与 inline 变量避免重复定义",
      "解释 ODR 对头文件、模板与 constexpr 的约束",
      "用 constexpr、inline 与 if constexpr 替代大部分宏",
    ],
    concepts: [
      {
        type: "p",
        text: "预处理发生在语法分析和类型检查之前，本质是记号级的文本替换。#include 把目标文件的内容原样复制进当前翻译单元，#define 把记号序列替换成另一段记号，条件编译则决定哪些行进入编译。预处理器不理解作用域、类型、重载和生命周期，它只认识记号、宏和条件。理解这一点，才能解释为什么宏错误总是看起来「莫名其妙」。",
      },
      {
        type: "h",
        text: "宏的展开规则与代价",
      },
      {
        type: "p",
        text: "函数式宏的参数会被替换进宏体，但不会做类型检查，也不会只求值一次。# 把参数变成字符串字面量，## 把两个记号拼接成一个新记号。宏体必须给每个参数和整体表达式加括号，多语句宏要用 do { ... } while (0) 包起来，否则在 if/else 中展开会破坏语法。宏参数的副作用是最危险的：SQUARE(i++) 会让 i 自增两次，而 constexpr 函数或 inline 函数不会。",
      },
      {
        type: "code",
        title: "坏宏、可用宏与更好的替代",
        code: `#define SQUARE(x) x * x
int a = SQUARE(1 + 2);        // 1 + 2 * 1 + 2 = 5，不是 9

#define TWICE(x) ((x) + (x))
int b = TWICE(i++);           // i 被自增两次，语义错误

constexpr int square(int x) { return x * x; }  // 推荐

#define LOG(msg) do { std::cout << msg << '\\n'; } while (0)
if (ready) LOG("done");       // 展开后仍是完整语句
else LOG("wait");`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "max 宏会毁掉模板推导",
        text: "#define max(a, b) ((a) > (b) ? (a) : (b)) 不仅让参数求值两次，还会在包含 <algorithm> 后与 std::max 冲突，甚至把 std::max<int> 里的逗号当成宏参数分隔符。标准库用模板函数而不是宏，正是为了类型安全和可调试性。",
      },
      {
        type: "h",
        text: "include guard、inline 与 ODR",
      },
      {
        type: "p",
        text: "同一个头文件可能在同一个翻译单元里被包含多次，导致类或函数被重复定义，include guard 用条件编译保证只展开一次。#pragma once 更简洁，但不是标准语法，只是被主流编译器广泛支持。更根本的规则是 ODR：非 inline 函数和变量在全程序只能有一个定义；类定义、模板、inline 函数和 inline 变量可以在多个翻译单元出现，但每个定义必须记号级完全相同。头文件因此适合放声明、类定义、模板和 inline 实体，不适合放普通函数或全局变量的定义。",
      },
      {
        type: "code",
        title: "一个可被多处包含的头文件",
        code: `// math.hpp
#ifndef PROJECT_MATH_HPP
#define PROJECT_MATH_HPP

inline constexpr int kMax = 100;   // C++17：全程序一个实体

constexpr int square(int x) { return x * x; }  // 隐式 inline
inline int add(int a, int b) { return a + b; } // 允许多个相同定义

#endif`,
      },
      {
        type: "table",
        headers: ["手段", "类型安全", "有作用域", "参数会多次求值", "典型用途"],
        rows: [
          ["宏", "否", "否", "会", "条件编译、字符串化、日志"],
          ["constexpr 函数", "是", "是", "不会", "编译期常量与纯计算"],
          ["inline 函数", "是", "是", "不会", "小函数放头文件"],
          ["enum class", "是", "是", "不会", "命名常量集合"],
        ],
      },
      {
        type: "p",
        text: "条件编译用来隔离平台差异和可选依赖。#if defined(FOO) 与 #ifdef FOO 等价，但前者能组合多个条件；#if 中未定义的标识符会被替换成 0，所以 #if FEATURE_LEVEL > 1 在宏未定义时不会报错。__has_include 可以检测头文件是否存在，__cplusplus 可以判断语言标准。关键原则是把平台差异集中在少量配置头或构建脚本里，而不是散落在业务代码中；能用 if constexpr 表达的分支，就不要用 #if，因为前者仍然参与类型检查。构建系统应通过 target_compile_definitions 或集中式配置头注入宏，而不是在源文件里散落 #define；发布构建还要避免依赖 __DATE__ 这类不稳定输入。",
      },
      {
        type: "code",
        title: "集中式条件编译",
        code: `#if defined(__ANDROID__)
constexpr const char* kPlatform = "android";
#elif defined(_WIN32)
constexpr const char* kPlatform = "windows";
#else
constexpr const char* kPlatform = "posix";
#endif

#if __cplusplus >= 202002L
constexpr bool kHasCxx20 = true;
#endif

#ifdef NDEBUG
constexpr bool kDebugBuild = false;
#else
constexpr bool kDebugBuild = true;
#endif`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "版本宏不是时间戳",
        text: "__DATE__ 与 __TIME__ 会让每次编译产生不同结果，破坏可复现构建与缓存。需要版本信息时，由构建系统注入固定的版本号或提交哈希，而不是让预处理器读取编译时刻。",
      },
    ],
    deepDive: [
      { type: "h", text: "宏展开顺序与 # / ## 的细节" },
      {
        type: "p",
        text: "函数式宏在替换前会先对参数做宏展开，但如果参数紧邻 # 或 ##，则不展开：因为字符串化和记号拼接需要的是参数的原始记号。替换完成后，整个结果会被重新扫描，继续展开其中出现的宏。想对 __LINE__ 这类宏做字符串化，必须写两层宏：外层负责展开参数，内层负责 #。C++20 的 __VA_OPT__ 可以优雅处理可变参数为空时多余的逗号。",
      },
      {
        type: "code",
        title: "两层字符串化与可变参数",
        code: `#define STRINGIFY_IMPL(x) #x
#define STRINGIFY(x) STRINGIFY_IMPL(x)

STRINGIFY(__LINE__)        // "42"，而不是 "__LINE__"

#define LOG(fmt, ...) std::printf(fmt __VA_OPT__(,) __VA_ARGS__)
LOG("hello\\n");
LOG("x = %d\\n", 42);      // 没有参数时不产生多余逗号`,
      },
      {
        type: "table",
        headers: ["宏", "含义", "注意"],
        rows: [
          ["__FILE__", "当前源文件名", "可能是相对或绝对路径"],
          ["__LINE__", "当前行号", "受 #line 影响"],
          ["__cplusplus", "标准版本，如 202002L", "用于条件编译"],
          ["__DATE__ / __TIME__", "编译日期与时间", "破坏可复现构建"],
          ["NDEBUG", "release 断言开关", "通常由构建系统定义"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "#if 不是 C++ 表达式",
        text: "预处理器只做整数常量表达式求值，不能使用 sizeof、类型名、模板、函数调用或字符串比较。判断类型大小要用 static_assert，判断编译期分支要用 if constexpr，不要试图在 #if 里写运行期逻辑。",
      },
      {
        type: "p",
        text: "延伸追问一：constexpr 函数一定在编译期执行吗？不一定，它只是「可以」在常量表达式语境中求值；传入运行期参数时仍在运行期执行。想强制编译期求值，用 consteval。追问二：constinit 解决什么问题？它要求变量在静态初始化阶段完成初始化，避免静态初始化顺序问题，但不要求常量表达式。追问三：宏能做而 constexpr 不能做的事是什么？条件编译、字符串化、记号拼接和包含文件，这些都属于预处理阶段，只能用宏或构建系统完成。",
      },
    ],
    interview: [
      {
        q: "宏和 inline 函数的本质区别是什么？",
        a: "宏是预处理期的文本替换，没有类型检查、作用域和调试信息，参数可能被多次求值；inline 函数是真正的函数，有类型与作用域，inline 只影响链接规则（允许多个翻译单元定义同一函数），并不保证一定内联。能用 constexpr 或 inline 函数表达的逻辑不应写成宏。",
      },
      {
        q: "头文件里定义变量，怎样避免 ODR 问题？",
        a: "C++17 起用 inline 变量（或 inline constexpr），全程序只有一个实体；普通命名空间作用域的 constexpr 变量默认是内部链接，每个翻译单元各有一份，虽然 ODR 安全但地址不同。用 static 放在头文件里并不是共享，而是每个翻译单元一份，容易造成状态不一致。",
      },
    ],
    quiz: [
      {
        q: "#define SQUARE(x) x * x 之后，SQUARE(1 + 2) 的值是？",
        options: ["9", "5", "6", "编译错误"],
        answer: 1,
        explanation:
          "宏直接做文本替换，展开为 1 + 2 * 1 + 2，按优先级计算得 5。正确写法是 ((x) * (x))，但仍有参数多次求值的问题。",
      },
      {
        q: "include guard 的主要作用是？",
        options: [
          "加快编译速度",
          "防止同一翻译单元重复包含头文件导致重复定义",
          "保证头文件只被一个源文件包含",
          "自动生成 #pragma once",
        ],
        answer: 1,
        explanation:
          "include guard 通过条件编译让头文件在同一个翻译单元中只展开一次，避免类或 inline 实体被重复定义；它不限制跨翻译单元的使用。",
      },
    ],
    exercise: {
      title: "编译期阶乘",
      brief:
        "用 constexpr 函数在编译期计算阶乘，并用 static_assert 验证结果，再读取 n 输出 n!。练习用类型安全的编译期计算替代宏。",
      requirements: [
        "实现 constexpr unsigned long long factorial(int n)，支持 n >= 0",
        "至少写两条 static_assert，分别验证 0! == 1 与 5! == 120",
        "读取一个 0 到 20 之间的整数 n",
        "输出一行 n! = <阶乘值>，不要使用宏来计算阶乘",
        "20! 必须能放入 unsigned long long",
      ],
      starter: `#include <iostream>

constexpr unsigned long long factorial(int n) {
    unsigned long long result = 1;
    for (int i = 2; i <= n; ++i) {
        // TODO: 累乘到 result
    }
    return result;
}

// TODO: 添加 static_assert 验证 0! 与 5!

int main() {
    int n = 0;
    std::cin >> n;
    // TODO: 输出 n! = factorial(n)
    return 0;
}`,
      solution: `#include <iostream>

constexpr unsigned long long factorial(int n) {
    unsigned long long result = 1;
    for (int i = 2; i <= n; ++i) {
        result *= static_cast<unsigned long long>(i);
    }
    return result;
}

static_assert(factorial(0) == 1, "0! must be 1");
static_assert(factorial(5) == 120, "5! must be 120");
static_assert(factorial(20) == 2432902008176640000ULL,
              "20! must fit in unsigned long long");

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::cout << n << "! = " << factorial(n) << '\\n';
    return 0;
}`,
      hint: "result 从 1 开始，循环从 2 乘到 n。static_assert 放在函数定义之后、main 之前；20! 的字面量要加 ULL 后缀。",
      success: "你没有用一条宏，却得到了编译期验证 + 运行期复用的双重保障。到这里，核心语言、标准库与构建规则的闭环已经形成。",
      tests: [
        {
          name: "常规阶乘",
          stdin: "5\n",
          expected: "5! = 120\n",
        },
        {
          name: "零的阶乘",
          stdin: "0\n",
          expected: "0! = 1\n",
        },
        {
          name: "64 位上界",
          stdin: "20\n",
          expected: "20! = 2432902008176640000\n",
        },
      ],
    },
  },
];
