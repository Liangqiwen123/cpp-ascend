export const DEEP_DIVES = {
  "hello-cpp": [
    { type: "h", text: "翻译单元、ODR 与头文件" },
    {
      type: "p",
      text: "编译器一次只看到一个翻译单元：一个 .cpp 加上它直接或间接包含的头文件。多个 .cpp 可以各自编译，但同一个非 inline 函数或全局变量如果在多个翻译单元里都有定义，链接时就会违反 ODR（One Definition Rule）。头文件因此通常只放声明、inline 函数、模板和类定义，把实现放进 .cpp。",
    },
    {
      type: "code",
      title: "声明放头文件，定义放源文件",
      code: `// math.hpp
#pragma once
int add(int a, int b);            // 声明

// math.cpp
#include "math.hpp"
int add(int a, int b) { return a + b; } // 定义

// main.cpp
#include "math.hpp"
int main() { return add(1, 2); }`,
    },
    {
      type: "table",
      headers: ["现象", "常见阶段", "第一步排查"],
      rows: [
        ["fatal error: xxx.h: No such file", "预处理", "检查 include path 与引号/尖括号"],
        ["expected ';' before ...", "编译", "看第一条错误，不要从模板内部开始读"],
        ["undefined reference to add", "链接", "确认 math.cpp 参与编译、签名一致"],
        ["multiple definition of add", "链接", "检查头文件是否放了函数定义"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "main 的返回值是进程退出码",
      text: "return 0 表示成功，非零表示失败。Shell、CI 和脚本都依赖这个约定。main 不写 return 时标准保证等价于 return 0，但显式写出来更清楚。",
    },
  ],
  types: [
    { type: "h", text: "初始化方式、auto 与 decltype" },
    {
      type: "p",
      text: "C++ 的初始化语法不止一种：拷贝初始化、直接初始化、列表初始化。列表初始化会拒绝窄化转换，是默认更安全的选择；但对有 initializer_list 构造函数的类型，要留意它可能优先匹配。auto 会丢弃顶层 const 和引用，decltype 则保留表达式的完整类型。",
    },
    {
      type: "code",
      title: "让类型推导可预测",
      code: `int x = 42;
const int cx = x;
auto a = cx;          // int，顶层 const 被丢弃
decltype(cx) b = 7;   // const int

double d{3.14};       // 列表初始化
// int n{d};          // 编译错误：窄化转换
auto n2 = static_cast<int>(d); // 显式转换意图`,
    },
    {
      type: "table",
      headers: ["表达式", "类型", "注意"],
      rows: [
        ["auto x = 1;", "int", "字面量默认 int"],
        ["auto x = 1u;", "unsigned int", "无符号运算的陷阱"],
        ["auto x = 1.0f;", "float", "f 后缀决定精度"],
        ["decltype((x))", "int&", "加括号得到引用类型"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "无符号减法会回绕",
      text: "size() 返回无符号类型。for (int i = 0; i < v.size() - 1; ++i) 在空 vector 上会把 size()-1 变成巨大正数。要么先检查非空，要么使用迭代器 / ssize。",
    },
  ],
  "control-flow": [
    { type: "h", text: "范围 for 只是迭代器循环的语法糖" },
    {
      type: "p",
      text: "范围 for 在编译期展开成 begin/end 迭代器循环。循环体内如果修改容器结构（push_back、erase），迭代器可能失效，行为未定义。需要边遍历边删除时，使用 erase 的返回值或 erase-remove 惯用法。",
    },
    {
      type: "code",
      title: "展开与安全删除",
      code: `for (auto it = v.begin(); it != v.end(); ) {
    if (*it % 2 == 0) it = v.erase(it);
    else ++it;
}

// 更现代：C++20 erase_if
std::erase_if(v, [](int x) { return x % 2 == 0; });`,
    },
    {
      type: "p",
      text: "switch 的 case 只是跳转标签，匹配后不会自动停止，必须显式 break。故意贯穿时应写 [[fallthrough]]，让意图可被编译器和读者识别。",
    },
    {
      type: "callout",
      tone: "warn",
      title: "未定义行为不是“随机结果”",
      text: "有符号整数溢出、越界访问、解引用空指针都是未定义行为。优化器可以假设它们永远不会发生，从而生成看似违背直觉的代码。用 -fsanitize=undefined,address 在开发期把它们抓出来。",
    },
  ],
  functions: [
    { type: "h", text: "重载决议、默认参数与链接属性" },
    {
      type: "p",
      text: "重载决议按精确匹配、提升、标准转换、用户定义转换的顺序选择最佳函数。默认参数不参与函数类型，因此不能仅靠默认参数区分重载。inline 的现代含义主要是允许多个翻译单元定义同一函数，而不是强制内联。",
    },
    {
      type: "table",
      headers: ["参数写法", "是否拷贝", "是否可修改", "适用"],
      rows: [
        ["int x", "是（很小）", "局部副本", "小标量"],
        ["const T&", "否", "否", "大对象只读"],
        ["T&", "否", "是", "输出参数/原地修改"],
        ["T&&", "否", "可移动", "完美转发/接收临时对象"],
      ],
    },
    {
      type: "code",
      title: "让接口表达所有权",
      code: `void print(const std::string& text); // 只读，不拥有
void consume(std::string text);      // 需要副本或接管
void fill(std::vector<int>& out);    // 明确输出参数

// 函数指针与 std::function
int (*fn)(int, int) = add;
std::function<int(int, int)> f = add;`,
    },
    {
      type: "callout",
      tone: "tip",
      title: "默认参数只写在声明处",
      text: "默认参数通常在头文件声明中出现一次；在定义处重复写会导致编译错误。调用点看到的默认值在编译期绑定，修改库头文件后需要重新编译调用方。",
    },
  ],
  pointers: [
    { type: "h", text: "数组退化、指针算术与 const 层次" },
    {
      type: "p",
      text: "数组作为函数参数会退化为指向首元素的指针，长度信息丢失。现代 C++ 用 std::span 或模板引用保留长度。指针算术以元素为单位，不是字节；对不指向同一数组的指针做减法同样是未定义行为。",
    },
    {
      type: "code",
      title: "保留长度信息",
      code: `void legacy(int* data, std::size_t n);
void modern(std::span<int> data); // C++20，自带长度

int a[4]{1, 2, 3, 4};
int* p = a;            // 退化为 &a[0]
std::size_t n = std::size(a);`,
    },
    {
      type: "table",
      headers: ["声明", "指针可变", "指向值可变"],
      rows: [
        ["const int* p", "是", "否"],
        ["int* const p", "否", "是"],
        ["const int* const p", "否", "否"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "悬垂指针与严格别名",
      text: "对象销毁后，指向它的指针立即悬垂。通过不相关类型的指针访问对象还可能违反严格别名规则。不要用 reinterpret_cast 绕过类型系统，除非你在实现底层序列化或内核接口。",
    },
  ],
  containers: [
    { type: "h", text: "迭代器失效与容器选择" },
    {
      type: "p",
      text: "不同容器的内存布局决定了迭代器失效规则。vector 扩容会让所有迭代器、指针、引用失效；deque 在两端插入通常只影响被插入端；list/map 的节点稳定，删除只影响被删元素。",
    },
    {
      type: "table",
      headers: ["容器", "随机访问", "插入/删除", "迭代器稳定性"],
      rows: [
        ["vector", "O(1)", "尾部均摊 O(1)，中间 O(n)", "扩容后全部失效"],
        ["deque", "O(1)", "两端 O(1)，中间 O(n)", "两端插入可能影响迭代器"],
        ["list", "否", "已知位置 O(1)", "除被删节点外稳定"],
        ["map/set", "否（有序）", "O(log n)", "除被删节点外稳定"],
        ["unordered_map", "否", "平均 O(1)，最坏 O(n)", "rehash 后迭代器失效"],
      ],
    },
    {
      type: "code",
      title: "容量与大小的区别",
      code: `std::vector<int> v;
v.reserve(100);   // 容量 100，size 仍为 0
v.resize(10);     // size 10，元素值初始化为 0
v.shrink_to_fit();// 请求释放多余容量（非强制）

std::string_view sv = "temporary"; // 不拥有字符，生命周期要保证`,
    },
    {
      type: "callout",
      tone: "warn",
      title: "不要保存指向 vector 元素的指针",
      text: "只要后续发生扩容，之前保存的指针和引用都会悬垂。需要稳定地址时，使用 deque、list、map，或先 reserve 并严格控制不再扩容。",
    },
  ],
  raii: [
    { type: "h", text: "特殊成员函数与 Rule of Five/Zero" },
    {
      type: "p",
      text: "析构、拷贝构造、拷贝赋值、移动构造、移动赋值构成 Rule of Five。只要自定义其中一个，通常需要重新审视另外四个。更好的默认是 Rule of Zero：把资源交给标准容器和智能指针，让编译器生成正确的特殊成员。",
    },
    {
      type: "code",
      title: "拷贝交换与删除",
      code: `class Buffer {
public:
    Buffer(const Buffer& other) : data_(other.data_) {}
    Buffer& operator=(Buffer other) { // 按值接收，复用拷贝/移动
        swap(*this, other);
        return *this;
    }
    friend void swap(Buffer& a, Buffer& b) noexcept {
        using std::swap;
        swap(a.data_, b.data_);
    }
private:
    std::vector<int> data_;
};`,
    },
    {
      type: "table",
      headers: ["操作", "默认行为", "常见错误"],
      rows: [
        ["析构", "逐个销毁成员", "手动 delete 后又让容器管理"],
        ["拷贝构造", "逐成员拷贝", "浅拷贝裸资源"],
        ["移动构造", "逐成员移动", "忘记 noexcept，vector 退回拷贝"],
        ["拷贝赋值", "逐成员赋值", "未处理自赋值与旧资源释放"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "异常安全三档",
      text: "基本保证：失败后对象仍可析构；强保证：失败后状态不变（copy-and-swap）；不抛保证：noexcept。设计资源类时先明确提供哪一档。",
    },
  ],
  "smart-pointers": [
    { type: "h", text: "控制块、删除器与循环引用" },
    {
      type: "p",
      text: "shared_ptr 由对象指针和控制块（引用计数、弱计数、删除器）组成。make_shared 通常一次分配同时容纳对象和控制块，效率更高；用 shared_ptr<T>(new T) 则可能产生两次分配。",
    },
    {
      type: "code",
      title: "定制删除器与弱引用",
      code: `auto deleter = [](FILE* f) { if (f) std::fclose(f); };
std::shared_ptr<FILE> file(std::fopen("a.txt", "r"), deleter);

std::weak_ptr<Node> weak = node;
if (auto locked = weak.lock()) {
    locked->use();
} // 不延长生命周期，避免循环引用`,
    },
    {
      type: "table",
      headers: ["指针", "拷贝", "所有权", "典型用途"],
      rows: [
        ["unique_ptr", "否，可移动", "独占", "工厂、句柄、树节点"],
        ["shared_ptr", "是", "共享", "跨模块共享配置"],
        ["weak_ptr", "是", "不拥有", "观察者、缓存、打破环"],
        ["裸指针", "是", "不表达", "非拥有观察，谨慎使用"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "shared_ptr 不是万能药",
      text: "引用计数是原子操作，频繁拷贝有成本；共享所有权会让生命周期难以推理。默认从 unique_ptr 开始，确实需要共享时再升级。",
    },
  ],
  "move-semantics": [
    { type: "h", text: "值类别、完美转发与 RVO" },
    {
      type: "p",
      text: "左值有名字、可取地址；右值通常是临时对象。std::move 只是把表达式转换为右值引用，本身不移动。转发引用 T&& 在模板推导中可能是左值引用，必须用 std::forward 保持原始值类别。",
    },
    {
      type: "code",
      title: "完美转发",
      code: `template <typename T>
void wrapper(T&& value) {
    consume(std::forward<T>(value));
}

std::string name = "Ada";
wrapper(name);            // T = std::string&，左值
wrapper(std::string{"B"});// T = std::string，右值

std::vector<int> make();  // 返回值通常被省略拷贝（RVO）`,
    },
    {
      type: "table",
      headers: ["值类别", "有身份", "可移动", "例子"],
      rows: [
        ["lvalue", "是", "否", "变量名、解引用"],
        ["prvalue", "否", "是", "字面量、临时对象"],
        ["xvalue", "是", "是", "std::move(x)"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "移动后不要假设对象为空",
      text: "标准只保证被移动对象“有效但未指定”。可以析构、可以重新赋值，但不要依赖它的具体值。自己实现移动操作时，应把源对象置于可安全销毁的状态。",
    },
  ],
  templates: [
    { type: "h", text: "推导、特化与约束" },
    {
      type: "p",
      text: "模板在编译期为每组实参实例化一份代码。函数模板支持自动推导，类模板在 C++17 后也支持 CTAD。模板错误通常发生在实例化点，读错误信息时要沿着 required from 找到真正调用处。",
    },
    {
      type: "code",
      title: "可变参数、折叠表达式与 concepts",
      code: `template <typename... Ts>
auto sum(Ts... values) {
    return (values + ... + 0); // C++17 折叠表达式
}

template <typename T>
concept Addable = requires(T a, T b) { a + b; };

template <Addable T>
T add(T a, T b) { return a + b; }`,
    },
    {
      type: "table",
      headers: ["技术", "解决的问题", "代价"],
      rows: [
        ["函数重载", "同一名字多种参数", "重载决议复杂"],
        ["SFINAE", "按类型启用/禁用模板", "错误信息难读"],
        ["concepts", "显式约束模板参数", "需要 C++20"],
        ["type traits", "编译期类型查询/变换", "模板元编程可读性差"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "模板定义通常放头文件",
      text: "编译器在使用点需要看到完整定义才能实例化。把模板实现放进 .cpp 会导致链接错误，除非进行显式实例化。",
    },
  ],
  algorithms: [
    { type: "h", text: "迭代器分类、ranges 与投影" },
    {
      type: "p",
      text: "标准算法通过迭代器类别表达能力：输入、前向、双向、随机访问、连续。sort 需要随机访问，find 只需要输入迭代器。C++20 ranges 把范围作为第一参数，并支持 views 和投影，代码更接近声明式。",
    },
    {
      type: "code",
      title: "ranges 与投影",
      code: `std::vector<Person> people = ...;
std::ranges::sort(people, {}, &Person::age); // 按 age 排序

auto adults = people
    | std::views::filter([](const Person& p) { return p.age >= 18; })
    | std::views::transform(&Person::name);

for (const auto& name : adults) std::cout << name << '\\n';`,
    },
    {
      type: "table",
      headers: ["算法", "复杂度", "注意"],
      rows: [
        ["find", "O(n)", "找不到返回 end"],
        ["sort", "O(n log n)", "要求随机访问迭代器"],
        ["lower_bound", "O(log n)", "要求已排序"],
        ["accumulate", "O(n)", "初值类型决定返回类型"],
        ["remove_if", "O(n)", "只重排，不真正删除"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "view 可能悬垂",
      text: "views 通常惰性求值，不拥有底层数据。如果底层容器先销毁，view 再遍历就是未定义行为。返回 view 的接口要特别注意生命周期。",
    },
  ],
  concurrency: [
    { type: "h", text: "内存模型、原子与条件变量" },
    {
      type: "p",
      text: "C++ 内存模型定义了多线程下读写操作的可见性与顺序。数据竞争是未定义行为，不是“偶尔读到旧值”。std::atomic 提供原子操作和内存序；mutex 提供互斥与同步；condition_variable 用于等待状态变化。",
    },
    {
      type: "code",
      title: "条件变量与原子计数",
      code: `std::mutex m;
std::condition_variable cv;
bool ready = false;

// 等待方
std::unique_lock lock(m);
cv.wait(lock, [] { return ready; });

// 通知方
{
    std::lock_guard lock(m);
    ready = true;
}
cv.notify_one();

std::atomic<int> counter{0};
counter.fetch_add(1, std::memory_order_relaxed);`,
    },
    {
      type: "table",
      headers: ["工具", "用途", "常见错误"],
      rows: [
        ["mutex", "互斥保护共享数据", "锁顺序不一致导致死锁"],
        ["atomic", "无锁计数/标志", "误用 relaxed 破坏顺序"],
        ["condition_variable", "等待条件成立", "未在循环中检查谓词"],
        ["thread/jthread", "执行流", "忘记 join/detach"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "伪共享",
      text: "两个线程写同一缓存行中的不同变量，会互相使缓存行失效。高频计数器可以为每个线程使用独立缓存行填充，最后再合并。",
    },
  ],
  "cache-layout": [
    { type: "h", text: "缓存层级、缓存行与预取" },
    {
      type: "p",
      text: "CPU 访问 L1 通常几周期，L2 十几周期，L3 数十周期，主存上百周期。硬件以 64 字节左右的缓存行搬运数据，并会预取连续访问。顺序扫描通常比跳跃访问快一个数量级。",
    },
    {
      type: "code",
      title: "AoS 与 SoA",
      code: `struct ParticleAoS { float x, y, z, mass; };
std::vector<ParticleAoS> aos;

struct ParticlesSoA {
    std::vector<float> x, y, z, mass;
};

// 只更新 x 时，SoA 的缓存利用率更高；
// 同时访问一个粒子的全部字段时，AoS 更友好。`,
    },
    {
      type: "table",
      headers: ["层级", "典型容量", "典型延迟", "优化启示"],
      rows: [
        ["寄存器", "几百字节", "<1 cycle", "减少内存操作"],
        ["L1", "32–64 KB", "~4 cycles", "顺序、局部性"],
        ["L2", "256 KB–1 MB", "~12 cycles", "分块、复用"],
        ["L3", "数 MB–数十 MB", "~40 cycles", "减少工作集"],
        ["主存", "GB 级", "100+ cycles", "避免随机访问"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "基准测试要控制变量",
      text: "固定输入规模、CPU 频率、编译选项和预热次数；多次运行取中位数，报告方差。一次“感觉更快”的测量，很可能只是噪声。",
    },
  ],
  simd: [
    { type: "h", text: "NEON 指令族与自动向量化" },
    {
      type: "p",
      text: "NEON 提供 128 位向量寄存器，支持 int8/int16/int32/float 等 lane。编译器在 -O3 下可能自动向量化规则循环；失败常见原因是循环内分支、指针别名、非连续访问和未知 trip count。",
    },
    {
      type: "code",
      title: "一个可向量化的循环",
      code: `void scale(float* __restrict out,
           const float* __restrict in,
           int n, float k) {
    for (int i = 0; i < n; ++i) out[i] = in[i] * k;
}

// 检查是否生成 NEON：
// clang++ -O3 -S -target aarch64-linux-android ...`,
    },
    {
      type: "table",
      headers: ["intrinsic", "作用"],
      rows: [
        ["vld1q_s8", "加载 16 个 int8"],
        ["vmull_s8", "int8 乘法扩展到 int16"],
        ["vpadalq_s16", "成对累加到 int32"],
        ["vaddvq_s32", "水平求和"],
        ["vdotq_s32", "int8 点积（ARMv8.2 dotprod）"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "对齐、尾部与溢出",
      text: "SIMD 内核必须处理不足一个向量的尾部；int8 乘加要提升到 int16/int32；未对齐访问在部分架构上会变慢甚至出错。用标量参考实现做逐元素对拍。",
    },
  ],
  "ndk-cmake": [
    { type: "h", text: "工具链、ABI 与构建产物" },
    {
      type: "p",
      text: "NDK 提供 Clang、sysroot、libc++ 和每个 ABI 的启动代码。CMake 的 target 决定编译选项、链接库和输出类型。最终产物是 .so 或可执行文件，必须与目标设备的 ABI、页面大小和系统版本匹配。",
    },
    {
      type: "code",
      title: "常用构建与检查命令",
      code: `# 指定 ABI 与 API level
cmake -B build -DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake \\
      -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-26

cmake --build build -j

# 检查依赖与符号
readelf -d build/libnative.so
llvm-nm -D --defined-only build/libnative.so`,
    },
    {
      type: "table",
      headers: ["ABI", "架构", "指针", "注意"],
      rows: [
        ["arm64-v8a", "AArch64", "8 字节", "新设备主力，支持 NEON"],
        ["armeabi-v7a", "ARM32", "4 字节", "兼容旧设备，浮点 ABI 需注意"],
        ["x86_64", "x86-64", "8 字节", "模拟器/部分设备"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "隐藏内部符号",
      text: "默认导出所有符号会增加体积和冲突风险。使用 -fvisibility=hidden 只导出 JNI 入口，并用 version script 控制 ABI。发布前检查 .so 是否满足 16 KB page size 对齐要求。",
    },
  ],
  "jni-signature": [
    { type: "h", text: "描述符、引用与异常" },
    {
      type: "p",
      text: "JNI 的 native 方法注册有静态命名和动态注册两种方式。静态命名依赖包名、类名、方法名和下划线转义；动态注册在 JNI_OnLoad 中通过 RegisterNatives 绑定函数指针，更适合大型工程。",
    },
    {
      type: "code",
      title: "动态注册",
      code: `static const JNINativeMethod methods[] = {
    {"nativeAdd", "(II)I", reinterpret_cast<void*>(nativeAdd)},
};

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
    JNIEnv* env = nullptr;
    vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6);
    jclass cls = env->FindClass("com/example/Bridge");
    env->RegisterNatives(cls, methods, 1);
    return JNI_VERSION_1_6;
}`,
    },
    {
      type: "table",
      headers: ["引用", "生命周期", "跨线程", "释放"],
      rows: [
        ["LocalRef", "当前 native 调用", "否", "自动/DeleteLocalRef"],
        ["GlobalRef", "显式删除前", "是", "DeleteGlobalRef"],
        ["WeakGlobalRef", "不阻止 GC", "是", "DeleteWeakGlobalRef"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "异常必须检查",
      text: "调用 Java 方法后如果发生异常，必须用 ExceptionCheck/ExceptionOccurred 检查并处理。C++ 异常不能直接穿过 JNI 边界；应捕获后转换为 Java 异常。",
    },
  ],
  "jni-lifecycle": [
    { type: "h", text: "句柄、线程与内存所有权" },
    {
      type: "p",
      text: "native 对象通常用 jlong 保存指针句柄，由 Java 侧负责调用 create/destroy。句柄表必须线程安全，销毁后再次使用必须被安全拒绝。不要依赖 finalizer 及时释放 native 资源。",
    },
    {
      type: "code",
      title: "线程绑定 JNIEnv",
      code: `JavaVM* g_vm = nullptr;

void worker() {
    JNIEnv* env = nullptr;
    bool attached = false;
    if (g_vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) == JNI_EDETACHED) {
        g_vm->AttachCurrentThread(&env, nullptr);
        attached = true;
    }
    // ... 调用 Java
    if (attached) g_vm->DetachCurrentThread();
}`,
    },
    {
      type: "table",
      headers: ["资源", "所有者", "释放方式"],
      rows: [
        ["jstring 字符", "native 临时", "ReleaseStringUTFChars"],
        ["GlobalRef", "native", "DeleteGlobalRef"],
        ["native new 对象", "C++", "delete/unique_ptr"],
        ["DirectByteBuffer", "Java", "由 GC 管理，native 不 free"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "局部引用表会溢出",
      text: "在循环中创建大量局部引用而不释放，会撑爆 JNI 局部引用表。大循环内用 DeleteLocalRef 或 PushLocalFrame/PopLocalFrame 控制生命周期。",
    },
  ],
  "neon-quant": [
    { type: "h", text: "量化推导与 NEON 内核" },
    {
      type: "p",
      text: "非对称量化中，真实值 ≈ (q - zero_point) × scale。两个张量相乘时，zero_point 必须分别处理，不能只减一个。工程上常把 (a-za)(b-zb) 展开成四项，预处理其中与常量相关的项。",
    },
    {
      type: "code",
      title: "per-channel requantization",
      code: `for (int oc = 0; oc < out_channels; ++oc) {
    int32_t acc = bias[oc];
    for (int i = 0; i < K; ++i)
        acc += (input[i] - input_zp) * (weight[oc][i] - weight_zp);
    const float multiplier = in_scale * w_scale[oc] / out_scale;
    output[oc] = clamp(round(acc * multiplier), -128, 127);
}`,
    },
    {
      type: "table",
      headers: ["数据类型", "范围", "用途"],
      rows: [
        ["int8", "-128..127", "权重/激活"],
        ["uint8", "0..255", "部分量化方案"],
        ["int16", "-32768..32767", "中间累加"],
        ["int32", "约 ±21 亿", "乘加累加器"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "int32 也会溢出",
      text: "大 K、大权重或未归一化输入可能让 int32 累加溢出。确认模型的最大累加范围，必要时分块累加或使用 int64 做离线校验。",
    },
  ],
  "tensor-layout": [
    { type: "h", text: "stride、view 与广播" },
    {
      type: "p",
      text: "张量的逻辑形状和物理布局可以分离。stride 描述每个维度前进一个索引需要跨多少元素；广播通过把某个维度的 stride 设为 0 来复用数据，而不真正复制。理解 stride 才能解释 transpose、slice 和 concat 的成本。",
    },
    {
      type: "code",
      title: "用 stride 表示转置",
      code: `// 原始 NHWC: shape {N,H,W,C}
// stride {H*W*C, W*C, C, 1}

// 逻辑转置为 NCHW，不改内存，只改 stride
// shape  {N,C,H,W}
// stride {H*W*C, 1, W*C, C}`,
    },
    {
      type: "table",
      headers: ["布局", "连续维度", "常见硬件"],
      rows: [
        ["NCHW", "W 最快", "部分 CPU/GPU 卷积"],
        ["NHWC", "C 最快", "移动 GPU/NPU、TensorFlow"],
        ["blocked", "按 tile 重排", "高性能 GEMM/卷积"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "contiguous 是性能边界",
      text: "许多算子要求输入连续。非连续 view 进入算子前可能触发隐式拷贝。融合布局转换、避免不必要的 transpose，往往比优化单个算子更有效。",
    },
  ],
  gemm: [
    { type: "h", text: "Roofline、分块与 microkernel" },
    {
      type: "p",
      text: "GEMM 的算术强度约为 2MNK / (MK+KN+MN) 次浮点运算每字节。矩阵越大，越可能从内存受限转为计算受限。分块让 A/B 的 tile 留在缓存中，microkernel 用寄存器累加多个输出，减少重复加载。",
    },
    {
      type: "code",
      title: "分层优化的直觉",
      code: `for (ii, jj, kk in blocks)          // 缓存分块
    pack A[ii][kk], B[kk][jj]       // 连续化
    for (i in microtile)
        for (j in microtile)
            acc[reg] += A * B       // 寄存器累加
            C = alpha * acc + beta * C; // epilogue`,
    },
    {
      type: "table",
      headers: ["层次", "目标", "典型手段"],
      rows: [
        ["算法", "减少乘法", "Strassen（实际少用）"],
        ["缓存", "提高复用", "分块、packing"],
        ["指令", "提高吞吐", "SIMD、FMA"],
        ["线程", "利用多核", "按 M/N 分块"],
        ["精度", "稳定/加速", "FP16/BF16/int8 + FP32 累加"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "并行会改变浮点结果",
      text: "不同分块与线程数会改变加法顺序，结果可能有微小差异。正确性测试应使用容差；但如果模型对误差极敏感，需要固定归约顺序或使用更高精度累加。",
    },
  ],
  quantization: [
    { type: "h", text: "量化误差、校准与 per-channel" },
    {
      type: "p",
      text: "对称量化把 [-max_abs, max_abs] 映射到 int8。max_abs 由校准数据决定，过大会损失分辨率，过小会频繁截断。权重通常 per-channel 量化，因为不同输出通道的动态范围差异很大；激活常用 per-tensor。",
    },
    {
      type: "code",
      title: "非对称量化",
      code: `scale = (max_val - min_val) / 255.0;
zero_point = round(-min_val / scale);
q = clamp(round(x / scale) + zero_point, 0, 255);
x_approx = (q - zero_point) * scale;`,
    },
    {
      type: "table",
      headers: ["方案", "范围", "优点", "缺点"],
      rows: [
        ["symmetric int8", "-127..127", "零点为 0，内核简单", "非对称分布浪费范围"],
        ["asymmetric uint8", "0..255", "适合非负激活", "零点处理更复杂"],
        ["per-tensor", "整张量一个 scale", "元数据少", "通道差异大时误差高"],
        ["per-channel", "每通道一个 scale", "精度更好", "内核/元数据更复杂"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "异常值会毁掉整个 scale",
      text: "一个极端离群值会把 max_abs 拉大，使大多数值挤在很窄的量化区间。实践会用百分位截断或 per-channel 校准，并用端到端精度评估。",
    },
  ],
  softmax: [
    { type: "h", text: "log-sum-exp、在线 Softmax 与 FP16" },
    {
      type: "p",
      text: "直接计算 exp(x) 在 x 很大时会溢出。减最大值是标准稳定化技巧；更一般的形式是 log-sum-exp。流式/在线 Softmax 不需要先扫描一遍最大值，而是在遍历中动态更新 max 与 sum。",
    },
    {
      type: "code",
      title: "在线 Softmax 的核心更新",
      code: `double m = -inf, s = 0;
for (double x : logits) {
    const double m_new = std::max(m, x);
    s = s * std::exp(m - m_new) + std::exp(x - m_new);
    m = m_new;
}
// 概率：exp(x - m) / s`,
    },
    {
      type: "table",
      headers: ["类型", "最大指数输入", "风险"],
      rows: [
        ["float", "约 88", "exp 溢出为 inf"],
        ["double", "约 709", "仍可能溢出"],
        ["FP16", "约 11", "极易溢出，需 FP32 归约"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "温度改变分布，不改变实现",
      text: "softmax(x/T) 只是把 logits 除以 T。T→0 接近 argmax，T→∞ 接近均匀分布。部署时温度必须与训练/校准定义一致。",
    },
  ],
  fusion: [
    { type: "h", text: "图优化、epilogue 与内存 arena" },
    {
      type: "p",
      text: "推理图优化会在保持语义的前提下重写计算图：常量折叠、死代码消除、算子融合、布局转换消除、内存复用。融合最常见的是把逐元素 epilogue（Bias、Scale、ReLU、Clamp）挂到主算子输出上。",
    },
    {
      type: "code",
      title: "融合的边界",
      code: `// 可以融合：逐元素、无跨元素依赖
y = relu(conv(x) + bias)

// 谨慎融合：跨元素归约
softmax(x)  // 需要全局 max/sum
layernorm(x)// 需要均值/方差

// 不能随意融合：有状态、随机、副作用
dropout(x, training=true)`,
    },
    {
      type: "table",
      headers: ["优化", "收益", "风险"],
      rows: [
        ["逐元素融合", "减少内存往返", "寄存器压力、数值差异"],
        ["常量折叠", "减少运行期计算", "改变初始化顺序"],
        ["布局消除", "省掉全量拷贝", "算子实现不支持该布局"],
        ["内存 arena", "减少分配/碎片", "生命周期分析错误会踩内存"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "融合后要重新做数值对拍",
      text: "融合改变了运算顺序和中间精度。逐算子对比全部通过，不代表融合图也通过；必须用端到端输出和真实数据分布验证。",
    },
  ],
  "quantized-fc": [
    { type: "h", text: "完整量化流水线与 requantization" },
    {
      type: "p",
      text: "一个量化全连接层包含：输入量化、int8 乘加、int32 累加、加偏置、乘 requant multiplier、饱和到 int8、反量化或传给下一层。每一层的 scale 必须成对维护，否则误差会逐层放大。",
    },
    {
      type: "code",
      title: "用整数乘数替代浮点乘法",
      code: `// multiplier = in_scale * w_scale / out_scale
// 转成定点：M = round(multiplier * 2^31)
int64_t acc64 = static_cast<int64_t>(acc) * M;
int32_t q = static_cast<int32_t>((acc64 + (1LL << 30)) >> 31);
q = std::clamp(q, -128, 127);`,
    },
    {
      type: "table",
      headers: ["量", "所在域", "常见错误"],
      rows: [
        ["输入 x", "int8", "忘记减 zero_point"],
        ["权重 w", "int8", "per-channel scale 未对齐"],
        ["偏置 b", "int32 累加域", "把浮点 bias 直接相加"],
        ["输出 q", "int8", "饱和顺序错误"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "逐层误差会累积",
      text: "单层量化误差很小，但几十层后可能改变 argmax。要用代表性校准集做端到端精度评估，并监控每层输出的动态范围。",
    },
  ],

  "build-pipeline": [
    { type: "h", text: "编译器驱动、链接脚本与构建缓存" },
    {
      type: "p",
      text: "g++/clang++ 只是驱动：它根据参数调用预处理器、编译器、汇编器和链接器。使用 -### 或 -v 可以看见实际执行的子命令。大型项目真正的复杂度往往不在单个编译命令，而在依赖图、增量构建和缓存命中。",
    },
    {
      type: "code",
      title: "观察驱动实际做了什么",
      code: `g++ -### -std=c++20 -O2 main.cpp -o main 2>&1 | head
clang++ -v -c main.cpp -o main.o

# CMake 生成的构建命令
cmake --build build --verbose`,
    },
    {
      type: "table",
      headers: ["环节", "可缓存内容", "失效条件"],
      rows: [
        ["预处理", "展开后的翻译单元", "头文件或宏变化"],
        ["编译", "目标文件/BC", "源码、编译选项、编译器版本"],
        ["链接", "最终产物", "任一目标文件或库变化"],
        ["测试", "测试结果", "代码、环境、测试数据"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "可复现构建",
      text: "固定编译器版本、依赖锁文件、路径与时间戳，避免把本机绝对路径和当前时间写进二进制。否则同一个 commit 在不同机器上可能产生不同产物。",
    },
  ],
  "elf-sections": [
    { type: "h", text: "节头表与程序头表：两个视角" },
    {
      type: "p",
      text: "节头表（section header table）面向链接器：它描述每个节的类型、大小、偏移、对齐和链接关系。程序头表（program header table）面向加载器：它描述 PT_LOAD、PT_DYNAMIC、PT_INTERP 等段。strip 可以删除节头表，但程序头表必须保留。",
    },
    {
      type: "code",
      title: "同时看两个视角",
      code: `readelf -h ./a.out     # ELF header
readelf -S ./a.out     # section headers
readelf -l ./a.out     # program headers
readelf -d ./a.out     # dynamic section
file ./a.out`,
    },
    {
      type: "table",
      headers: ["字段", "含义", "常见误区"],
      rows: [
        ["sh_offset", "节在文件中的字节偏移", "不是虚拟地址"],
        ["sh_addr", "节被加载后的虚拟地址", "非 ALLOC 节可能为 0"],
        ["sh_addralign", "节起点的对齐", "不是节内元素对齐"],
        ["p_vaddr/p_memsz", "段虚拟地址/内存大小", "memsz 可大于 filesz"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "section 与 segment 不要混用",
      text: "链接器按 section 合并，加载器按 segment 映射。一个 segment 可以包含多个 section，权限由 segment 决定。",
    },
  ],
  "static-link": [
    { type: "h", text: "重定位表、符号表与垃圾回收" },
    {
      type: "p",
      text: "重定位表告诉链接器：在目标文件的哪个位置、按什么类型、对哪个符号做修正。符号表则记录符号的绑定、类型、所在节和值。链接完成后，可执行文件通常只保留动态符号；调试符号可以单独归档。",
    },
    {
      type: "code",
      title: "读一条重定位",
      code: `readelf -r main.o
# 0000000000000010  0000000000000002 R_X86_64_PC32  0000000000000000 .text + 4

objdump -dr main.o
# 在反汇编中看到 R_X86_64_PC32 标注`,
    },
    {
      type: "table",
      headers: ["选项", "作用", "风险"],
      rows: [
        ["-Wl,--gc-sections", "删除未引用节", "误删通过特殊机制引用的代码"],
        ["-Wl,-Map=out.map", "生成链接 map", "文件较大"],
        ["-Wl,--as-needed", "只保留真正需要的动态库", "依赖顺序问题会暴露"],
        ["-Wl,-z,relro,-z,now", "强化加载安全", "启动时解析全部符号"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "静态链接不是“没有依赖”",
      text: "静态链接把库代码复制进产物，减少运行时 .so 依赖，但会增大体积，并可能违反某些库的许可证。glibc 的静态链接与 NSS 等功能还存在额外限制。",
    },
  ],
  "dynamic-link": [
    { type: "h", text: "SONAME、符号版本与加载搜索路径" },
    {
      type: "p",
      text: "共享库用 SONAME 表达 ABI 主版本，例如 libfoo.so.1。程序链接时记录 DT_NEEDED，运行时加载器按 RPATH/RUNPATH、LD_LIBRARY_PATH、缓存和默认目录搜索。符号版本允许同一库同时提供旧版和新版实现。",
    },
    {
      type: "code",
      title: "检查依赖与导出符号",
      code: `readelf -d ./app | grep -E 'NEEDED|RPATH|RUNPATH|SONAME'
objdump -T ./libfoo.so | head
LD_DEBUG=libs,reloc ./app 2>&1 | head -n 50
patchelf --print-rpath ./app`,
    },
    {
      type: "table",
      headers: ["机制", "解决的问题", "常见故障"],
      rows: [
        ["SONAME", "ABI 主版本共存", "升级后 SONAME 不匹配"],
        ["RPATH/RUNPATH", "私有库搜索路径", "发布机器路径泄漏"],
        ["符号版本", "新旧符号共存", "版本脚本遗漏导出"],
        ["LD_PRELOAD", "运行时替换实现", "调试/注入风险"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "不要用 LD_LIBRARY_PATH 掩盖打包问题",
      text: "它能临时解决找不到库，但线上环境未必有同样变量。发布前应在干净环境验证依赖闭包。",
    },
  ],
  "program-load": [
    { type: "h", text: "CRT、全局构造与 exit" },
    {
      type: "p",
      text: "ELF 入口通常不是 main，而是 _start。它准备参数、初始化运行时，再调用 __libc_start_main，后者执行 C/C++ 全局构造、注册 atexit，最后调用 main。main 返回后还会运行析构与清理，再真正退出进程。",
    },
    {
      type: "code",
      title: "启动路径示意",
      code: `_start
  → __libc_start_main
      → 初始化 TLS / libc
      → .init_array 中的全局构造函数
      → main
      → atexit / 全局析构
      → exit_group`,
    },
    {
      type: "table",
      headers: ["阶段", "可观察点", "常见问题"],
      rows: [
        ["加载", "/proc/self/maps", "缺库、权限、页大小"],
        ["初始化", ".init_array / 构造函数", "静态初始化顺序问题"],
        ["main", "业务入口", "参数/环境变量错误"],
        ["退出", "atexit / 析构", "析构中抛异常导致 terminate"],
      ],
    },
    {
      type: "callout",
      tone: "danger",
      title: "静态初始化顺序灾难",
      text: "不同翻译单元的全局对象初始化顺序未定义。一个全局对象构造时读取另一个尚未构造的全局对象，会得到未初始化值。用函数内静态对象或显式初始化入口规避。",
    },
  ],
  "memory-layout": [
    { type: "h", text: "栈帧、红区与栈溢出" },
    {
      type: "p",
      text: "x86-64 调用约定使用寄存器传参，超出部分放栈；返回地址、保存的寄存器和局部变量组成栈帧。System V ABI 还定义了红区（red zone）。这些细节会影响汇编、调试和性能，但业务代码不应依赖未定义布局。",
    },
    {
      type: "code",
      title: "栈溢出与保护页",
      code: `void recurse(int depth) {
    volatile char buffer[4096];
    buffer[0] = static_cast<char>(depth);
    recurse(depth + 1); // 最终触发 stack overflow
}

ulimit -s        # 查看栈大小限制
cat /proc/self/maps | tail`,
    },
    {
      type: "table",
      headers: ["区域", "分配者", "释放者", "常见错误"],
      rows: [
        ["stack", "编译器/调用约定", "函数返回", "返回局部变量地址"],
        ["heap", "malloc/new", "free/delete", "重复释放、泄漏"],
        ["mmap", "内核/分配器", "munmap", "越界写、权限错误"],
        ["全局区", "加载器", "进程退出", "静态初始化顺序"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "大对象不要放栈上",
      text: "几 MB 的局部数组可能导致栈溢出。需要大块临时内存时使用堆、内存池或 std::vector，并检查分配失败。",
    },
  ],
  "abi-layout": [
    { type: "h", text: "名称修饰、调用约定与异常 ABI" },
    {
      type: "p",
      text: "C++ ABI 不只是结构体布局。Itanium ABI 规定了名称修饰、虚表布局、RTTI、异常展开和构造/析构调用方式。不同编译器、不同标准库版本可能在这些细节上不兼容。跨模块传递 C++ 对象时，最好通过稳定的 C ABI 边界隔离。",
    },
    {
      type: "code",
      title: "查看名称修饰",
      code: `nm -C libengine.so | head
# _Z8normalizeiii  → normalize(int, int, int)

# 只导出 C 接口
extern "C" __attribute__((visibility("default")))
int engine_score(int raw, int lo, int hi);`,
    },
    {
      type: "table",
      headers: ["ABI 组成", "例子", "是否稳定"],
      rows: [
        ["基础类型大小", "int 32 位", "平台相关"],
        ["调用约定", "参数寄存器、栈清理", "平台/编译器相关"],
        ["名称修饰", "_Z...", "编译器相关"],
        ["异常/ RTTI", "unwind tables, typeinfo", "实现相关"],
        ["标准库布局", "std::string", "实现/版本相关"],
      ],
    },
    {
      type: "callout",
      tone: "warn",
      title: "不要跨 DLL/.so 边界传 STL 容器",
      text: "如果两侧使用不同标准库、不同编译选项或不同 CRT，容器布局与分配器可能不兼容。用数组、句柄和明确的 C 函数边界。",
    },
  ],
  "symbol-tools": [
    { type: "h", text: "调试信息、strip 与 build-id" },
    {
      type: "p",
      text: "DWARF 调试信息把地址映射到源文件、行号、变量和类型。strip 会删除 .symtab 与 .debug_*，减小发布包，但也会让 addr2line 失效。常见做法是按 build-id 保存独立的 debug 文件，线上只部署剥离版。",
    },
    {
      type: "code",
      title: "拆分调试信息",
      code: `objcopy --only-keep-debug app app.debug
strip --strip-debug app
objcopy --add-gnu-debuglink=app.debug app

readelf -n app | grep 'Build ID'
addr2line -Cfipe app 0x4011a0`,
    },
    {
      type: "table",
      headers: ["信息", "所在节", "发布包是否保留"],
      rows: [
        [".symtab", "符号表", "通常剥离"],
        [".dynsym", "动态符号", "保留"],
        [".debug_info", "DWARF", "单独归档"],
        [".eh_frame", "异常展开", "通常保留"],
        ["build-id", "note", "保留用于匹配"],
      ],
    },
    {
      type: "callout",
      tone: "tip",
      title: "符号质量决定线上可诊断性",
      text: "没有符号的崩溃栈只是一串地址。发布流程应自动归档符号、build-id 与源码版本，形成可追溯链路。",
    },
  ],
  "capstone-text-index": [
    { type: "h", text: "从词频到倒排索引" },
    {
      type: "p",
      text: "真实检索系统会为每个词保存 posting list：文档 ID、位置、词频，甚至权重。查询时先取候选文档，再按 BM25 等公式排序。Top-K 词频只是最小版本，但已经包含统计、排序和稳定性三个核心问题。",
    },
    {
      type: "code",
      title: "倒排索引的抽象",
      code: `unordered_map<string, vector<Posting>> index;
struct Posting { int doc_id; int tf; vector<int> positions; };

// 查询：求交集 / 并集，再按分数排序
auto it = index.find(query);`,
    },
    {
      type: "callout",
      tone: "tip",
      title: "比较器决定可复现性",
      text: "频次相同按字典序，能让同一份数据在任意运行中都得到相同输出。线上排序还应考虑时间衰减、点击率和去重。",
    },
  ],
  "capstone-fused-gemm": [
    { type: "h", text: "用 Roofline 判断优化方向" },
    {
      type: "p",
      text: "Roofline 模型把性能上限写成 min(峰值算力, 内存带宽 × 算术强度)。融合 Bias/ReLU 减少的是内存流量，因此当算子处于内存受限区时收益最大；如果已经计算受限，收益就有限。",
    },
    {
      type: "code",
      title: "算术强度的直觉",
      code: `// n×n GEMM：约 2n^3 次运算，读写约 3n^2 个元素
// 算术强度 ≈ 2n/3（每元素）
// n 越大，越可能从内存受限转为计算受限`,
    },
    {
      type: "callout",
      tone: "warn",
      title: "融合可能增加寄存器压力",
      text: "epilogue 需要额外的 bias、scale 和临时寄存器，可能降低 occupancy 或阻碍向量化。是否融合要由 profiler 和端到端基准决定。",
    },
  ],
  "capstone-quant-infer": [
    { type: "h", text: "per-channel requantization 与整数乘数" },
    {
      type: "p",
      text: "当每个输出通道有独立 weight scale 时，requant multiplier 也随通道变化。高性能实现会把浮点乘数预先转成定点整数乘数加右移，避免内层循环出现浮点乘法。",
    },
    {
      type: "code",
      title: "定点 requantization",
      code: `int64_t acc = ...;
int64_t scaled = acc * multiplier_q31;
int32_t q = static_cast<int32_t>((scaled + (1LL << 30)) >> 31);
q = std::clamp(q, -128, 127);`,
    },
    {
      type: "callout",
      tone: "danger",
      title: "分类正确不代表数值正确",
      text: "argmax 对小的数值误差不敏感，但回归头、置信度阈值和多模型融合可能对误差非常敏感。测试应同时覆盖分类与反量化数值。",
    },
  ],
  "capstone-mini-linker": [
    { type: "h", text: "把符号解析与重定位合流" },
    {
      type: "p",
      text: "真实链接器先收集所有输入目标文件的节与符号，解析强/弱定义，再布局输出节，最后遍历重定位表写入地址。这个挑战只做了布局和符号地址查询，但已经覆盖了最容易出错的对齐与偏移计算。",
    },
    {
      type: "code",
      title: "链接器的三段式",
      code: `1. symbol resolution
   undefined + defined → resolved / duplicate / weak

2. layout
   align each section; assign virtual addresses

3. relocation
   for each R: write S + A (or S + A - P)`,
    },
    {
      type: "callout",
      tone: "tip",
      title: "用 map 文件验证你的直觉",
      text: "链接时加 -Wl,-Map=out.map，可以看到每个输入节被放到哪个输出节、符号最终地址以及被丢弃的节。它是学习链接过程最好的实物教材。",
    },
  ],
};
