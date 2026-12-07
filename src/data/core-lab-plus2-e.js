// Native Atlas · Core 扩展（E 部分：函数与数据）
// 与 core.js 共用同一套 schema：
// concepts 只使用 p / h / code / callout / table / list / pipeline 七种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖第三方库与文件系统。

export const CORE_LAB_PLUS2_E_LESSONS = [
  {
    id: "span-view",
    trackId: "core",
    order: 0,
    chapter: "C09 / 连续视图",
    title: "span：连续内存的类型化视图",
    subtitle: "一个指针加一个长度，统一数组、vector 与裸缓冲区。",
    difficulty: 2,
    minutes: 20,
    tags: ["span", "连续内存", "subspan", "生命周期", "接口设计"],
    objectives: [
      "解释 span 的指针加长度布局，以及它与数组、vector 的关系",
      "用 span 与 subspan 编写不依赖具体容器类型的连续区间算法",
      "识别悬垂视图、长度错配与 const 传播的陷阱",
    ],
    concepts: [
      {
        type: "p",
        text: "std::span 是 C++20 引入的连续内存视图。它内部只保存一个指向首元素的指针和一个元素个数，拷贝 span 不会拷贝任何元素。你可以把它理解为「带类型和长度的指针」：它既能接受 std::vector、std::array、内置数组，也能接受裸指针加长度。它的出现替代了大量「指针 + 长度」的接口，也避免了为每种容器写一个模板函数。",
      },
      {
        type: "code",
        title: "从三种连续容器构造视图",
        code: `#include <array>
#include <span>
#include <vector>

int raw[4] = {1, 2, 3, 4};
std::array<int, 4> fixed{1, 2, 3, 4};
std::vector<int> dynamic{1, 2, 3, 4};

std::span<int> a(raw);
std::span<int> b(fixed);
std::span<int> c(dynamic);

std::span<const int> read_only = dynamic;   // 只读视图
std::span<int, 4> exact(fixed);             // 编译期长度`,
      },
      {
        type: "p",
        text: "span 有两个模板参数：元素类型和长度。第二个参数是 std::dynamic_extent 时长度在运行期确定，否则是编译期常量。静态长度让编译器知道范围，也为优化提供信息；动态长度更通用。无论哪种，operator[] 都不做边界检查，越界是未定义行为。subspan、first、last 也只是调整指针与长度，同样不检查前置条件；生产代码应先比较 size，再切片。",
      },
      {
        type: "table",
        headers: ["类型", "是否拥有数据", "能否扩容", "典型用途"],
        rows: [
          ["std::vector", "是", "是", "需要生命周期管理与增长"],
          ["std::span", "否", "否", "只读或可写的连续区间参数"],
          ["std::string_view", "否", "否", "只读文本"],
          ["指针 + 长度", "否", "否", "C 风格接口边界"],
        ],
      },
      {
        type: "h",
        text: "为什么算法参数应该用 span",
      },
      {
        type: "p",
        text: "把函数参数写成 std::span<const T>，可以一次接受 vector、array、内置数组和一段裸内存，而不必为每种容器实例化模板。span 的构造是隐式的，调用方不需要写 .data() 与 .size()。相比 const vector<T>&，它不绑定具体容器；相比模板，它把接口收敛成一个类型，减少编译膨胀，也让实现可以放在 .cpp 里。代价是调用方必须保证区间在调用期间有效。",
      },
      {
        type: "code",
        title: "只读与可写两种参数",
        code: `#include <cstddef>
#include <span>
#include <vector>

long long sum(std::span<const long long> values) {
    long long total = 0;
    for (long long value : values) total += value;
    return total;
}

void fill(std::span<int> out, int value) {
    for (int& slot : out) slot = value;
}

std::vector<long long> data{1, 2, 3};
const long long total = sum(data);   // 隐式构造只读视图

std::vector<int> buffer(4);
fill(buffer, 7);                     // 可写视图`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "const span 不是只读",
        text: "void f(const std::span<int> s) 中的 const 修饰的是 span 对象本身，函数内仍然可以写 s[0] = 1。只读语义要用 std::span<const int> 表达。同理，按值传递 span 时顶层 const 会被忽略，别指望它保护元素。",
      },
      {
        type: "p",
        text: "span 的切片操作都是 O(1)：subspan(offset, count) 返回从 offset 开始、长度为 count 的子视图；first(n) 与 last(n) 是它的便捷形式。C++20 还提供 as_bytes 与 as_writable_bytes，把任意 span 看成字节序列，适合哈希、序列化和 IO。切片不会复制，也不会延长底层数据的生命周期，把子视图保存下来之前，先确认原缓冲区还活着。",
      },
      {
        type: "code",
        title: "用 subspan 滑动窗口",
        code: `#include <cstddef>
#include <span>
#include <vector>

std::vector<long long> values{3, 1, 4, 1, 5, 9, 2};
const std::span<const long long> all(values);

for (std::size_t i = 0; i + 3 <= all.size(); ++i) {
    const auto window = all.subspan(i, 3);
    // window.size() == 3，元素仍指向 values
    use(window);
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "视图不延长生命周期",
        text: "std::span<const int> s = std::vector<int>{1, 2, 3}; 这行代码结束时临时 vector 就销毁，s 立刻悬垂。返回局部数组的 span、把 span 存进成员或异步任务，都有同样的问题。函数返回 span 时，必须在文档里写清谁保证底层缓冲区存活。",
      },
      {
        type: "p",
        text: "接口设计的经验法则：只在本次调用期间借用数据，就按值传 span；需要保存、跨线程或跨模块，就传所有权类型（vector、string）或共享所有权。span 也不能用于非连续容器：std::list、std::deque、std::map 都无法构造 span，std::vector<bool> 因为按位压缩也不满足连续要求。把这些边界想清楚，span 才是安全的零拷贝工具。",
      },
    ],
    exercise: {
      title: "零拷贝区间统计",
      brief:
        "读取一组整数和若干半开区间查询，用 span 的 subspan 完成每段统计。这个练习的重点不是算法，而是让所有查询共享同一块缓冲区。",
      requirements: [
        "读取 n，随后 n 个整数存入 std::vector<long long>",
        "读取 q，随后 q 行 lo 与 hi，表示半开区间 [lo, hi)",
        "查询必须通过 std::span<const long long> 的 subspan 完成，禁止为每个查询复制子 vector",
        "每行输出 [lo, hi) sum=<和> max=<最大值> count=<个数>；空区间 max 输出 none",
        "lo 小于 0、hi 大于 n 或 lo 大于 hi 时输出 [lo, hi) invalid",
        "最后一行输出 total sum=<和> max=<最大值>，整体为空时 max 为 none",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <span>
#include <vector>

struct Stats {
    long long sum = 0;
    long long max = 0;
    bool has_max = false;
    std::size_t count = 0;
};

Stats analyze(std::span<const long long> view) {
    (void)view;
    // 遍历 view，填充 sum、max 与 count
    return Stats{};
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values(static_cast<std::size_t>(n));
    for (long long& value : values) std::cin >> value;

    const std::span<const long long> all(values);

    int q = 0;
    if (!(std::cin >> q)) return 0;
    for (int i = 0; i < q; ++i) {
        long long lo = 0;
        long long hi = 0;
        std::cin >> lo >> hi;
        // 校验区间后调用 all.subspan，输出统计
    }

    // 输出整体统计
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <span>
#include <vector>

struct Stats {
    long long sum = 0;
    long long max = 0;
    bool has_max = false;
    std::size_t count = 0;
};

Stats analyze(std::span<const long long> view) {
    Stats stats;
    stats.count = view.size();
    for (long long value : view) {
        stats.sum += value;
        if (!stats.has_max || value > stats.max) {
            stats.max = value;
            stats.has_max = true;
        }
    }
    return stats;
}

void print_segment(long long lo, long long hi, const Stats& stats) {
    std::cout << '[' << lo << ", " << hi << ") sum=" << stats.sum << " max=";
    if (stats.has_max) {
        std::cout << stats.max;
    } else {
        std::cout << "none";
    }
    std::cout << " count=" << stats.count << '\\n';
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values(static_cast<std::size_t>(n));
    for (long long& value : values) std::cin >> value;

    const std::span<const long long> all(values);

    int q = 0;
    if (!(std::cin >> q)) return 0;
    for (int i = 0; i < q; ++i) {
        long long lo = 0;
        long long hi = 0;
        std::cin >> lo >> hi;

        if (lo < 0 || hi < lo || hi > static_cast<long long>(all.size())) {
            std::cout << '[' << lo << ", " << hi << ") invalid\\n";
            continue;
        }

        const auto offset = static_cast<std::size_t>(lo);
        const auto length = static_cast<std::size_t>(hi - lo);
        print_segment(lo, hi, analyze(all.subspan(offset, length)));
    }

    const Stats total = analyze(all);
    std::cout << "total sum=" << total.sum << " max=";
    if (total.has_max) {
        std::cout << total.max;
    } else {
        std::cout << "none";
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "先把 lo、hi 校验成合法的 size_t，再调用 all.subspan(offset, length)。空子视图的 size() 为 0，遍历一次都不会执行，因此用 has_max 区分「没有最大值」与「最大值为 0」。",
      success: "你已经用同一块缓冲区完成了所有区间统计，并且没有为任何查询分配新 vector。这就是 span 最重要的价值：把「连续」这件事写进接口，而不是写进容器类型。",
      tests: [
        {
          name: "基础区间",
          stdin: "5\n3 1 4 1 5\n3\n0 3\n3 5\n1 1\n",
          expected:
            "[0, 3) sum=8 max=4 count=3\n[3, 5) sum=6 max=5 count=2\n[1, 1) sum=0 max=none count=0\ntotal sum=14 max=5\n",
        },
        {
          name: "空数据与非法区间",
          stdin: "0\n2\n0 0\n0 1\n",
          expected:
            "[0, 0) sum=0 max=none count=0\n[0, 1) invalid\ntotal sum=0 max=none\n",
        },
        {
          name: "负数与单元素区间",
          stdin: "3\n-5 -2 -9\n3\n0 2\n2 3\n0 3\n",
          expected:
            "[0, 2) sum=-7 max=-2 count=2\n[2, 3) sum=-9 max=-9 count=1\n[0, 3) sum=-16 max=-2 count=3\ntotal sum=-16 max=-2\n",
        },
        {
          name: "综合：大数、末尾空区间与半开边界",
          stdin:
            "4\n1000000000000000000 2000000000000000000 -3000000000000000000 4000000000000000000\n5\n0 4\n2 4\n4 4\n5 6\n3 1\n",
          expected:
            "[0, 4) sum=4000000000000000000 max=4000000000000000000 count=4\n[2, 4) sum=1000000000000000000 max=4000000000000000000 count=2\n[4, 4) sum=0 max=none count=0\n[5, 6) invalid\n[3, 1) invalid\ntotal sum=4000000000000000000 max=4000000000000000000\n",
        },
        {
          name: "综合：重复查询、全区间与最大值并列",
          stdin: "6\n7 -1 7 0 -1 9\n6\n0 1\n0 3\n1 5\n5 6\n2 2\n0 6\n",
          expected:
            "[0, 1) sum=7 max=7 count=1\n[0, 3) sum=13 max=7 count=3\n[1, 5) sum=5 max=7 count=4\n[5, 6) sum=9 max=9 count=1\n[2, 2) sum=0 max=none count=0\n[0, 6) sum=21 max=9 count=6\ntotal sum=21 max=9\n",
        },
      ],
    },
    quiz: [
      {
        q: "std::span<int> s = values; 这行代码对 values 做了什么？",
        options: [
          "把全部元素拷贝到 span 内部",
          "只记录首地址与元素个数，不拷贝元素",
          "把 values 转成内置数组",
          "清空 values 并接管其内存",
        ],
        answer: 1,
        explanation:
          "span 是视图，内部只有一个指针和一个长度。构造 span 是 O(1)，也不会分配内存；元素仍然属于原来的 vector。",
      },
      {
        q: "void f(const std::span<int> s) 内部可以做什么？",
        options: [
          "既不能读也不能写 s 中的元素",
          "可以读，也可以写 s[0]",
          "只能读，不能写 s[0]",
          "必须重新构造一个 span 才能访问",
        ],
        answer: 1,
        explanation:
          "const 修饰的是 span 对象本身，属于浅 const，不会传递给元素。若要禁止写入，参数类型应写成 std::span<const int>。",
      },
    ],
    interview: [
      {
        q: "span 与 const vector<T>& 作为参数应该如何选择？",
        a: "只需要一段连续元素、且不关心底层容器时用 std::span<const T>：它能接受 vector、array、内置数组和裸内存，调用方也不需要构造临时容器。需要容器的完整接口、容量语义或要保存引用时，用 const vector<T>&。span 不拥有数据，所以调用期间缓冲区必须存活。",
      },
      {
        q: "为什么 std::span 不能从 std::list 或 std::deque 构造？",
        a: "span 的契约是元素在内存中连续存放，list 的节点分散分配，deque 的分段连续也不保证整块连续，因此都不满足要求。std::vector<bool> 因为按位压缩、无法返回 bool&，同样不能构造 span<bool>。",
      },
    ],
  },
  {
    id: "array-md",
    trackId: "core",
    order: 0,
    chapter: "C10 / 多维数组",
    title: "多维数组：行主序与展平寻址",
    subtitle: "T[a][b] 只是语法糖，内存里始终是一条连续的行。",
    difficulty: 2,
    minutes: 22,
    tags: ["数组", "行主序", "指针衰减", "stride", "矩阵"],
    objectives: [
      "说清 T[a][b] 的连续布局与行主序下标公式",
      "解释数组到指针的衰减，并正确声明二维数组参数",
      "用一维缓冲区加 stride 完成矩阵遍历、转置与边界统计",
    ],
    concepts: [
      {
        type: "p",
        text: "int m[3][4] 在内存里是 12 个连续的 int，并没有「行的指针数组」这层结构。m[i][j] 的地址等于首地址加上 (i * 4 + j) 个 int 的偏移，这就是行主序。sizeof(m) 是 48，sizeof(m[0]) 是 16；m 的类型是 int[3][4]，m[0] 的类型是 int[4]。理解这一点，才能解释为什么二维数组不能直接退化成 int**，也才能在手写索引时不算错步长。",
      },
      {
        type: "code",
        title: "地址与偏移",
        code: `int m[3][4] = {
    {1, 2, 3, 4},
    {5, 6, 7, 8},
    {9, 10, 11, 12},
};

// m[1] 与 &m[1][0] 的地址相同：都指向第 2 行第 1 列
// m[1][2] 的偏移是 1 * 4 + 2 = 6 个 int
const int* row = m[1];
int value = row[2];`,
      },
      {
        type: "table",
        headers: ["写法", "内存形态", "是否连续", "说明"],
        rows: [
          ["int m[3][4]", "12 个 int 连续存放", "是", "行数固定，编译期确定"],
          ["std::array<std::array<int,4>,3>", "同样是连续 12 个 int", "是", "可拷贝，有 size()"],
          ["std::vector<std::vector<int>>", "每行单独分配", "否", "行长度可不同，指针跳转"],
          ["std::vector<int> + rows/cols", "一条连续缓冲区", "是", "最灵活，适合矩阵计算"],
        ],
      },
      {
        type: "h",
        text: "数组到指针的衰减",
      },
      {
        type: "p",
        text: "数组名在多数表达式里会退化成指向首元素的指针，二维数组退化成「指向一维数组的指针」。因此 void f(int m[3][4]) 与 void f(int (*m)[4]) 是同一个函数，第一维长度被丢弃，必须额外传 rows。把参数写成 int** 则完全不同：它表示指向指针的指针，需要每行单独分配，不能接收 int[3][4]。这是 C++ 里最常见的二维数组误用之一。",
      },
      {
        type: "code",
        title: "正确的二维数组形参",
        code: `#include <cstddef>
#include <iostream>

void print(int (*m)[4], int rows) {
    for (int r = 0; r < rows; ++r) {
        for (int c = 0; c < 4; ++c) {
            std::cout << m[r][c] << ' ';
        }
        std::cout << '\\n';
    }
}

template <std::size_t R, std::size_t C>
void print_fixed(int (&m)[R][C]) {
    // 行数与列数由模板自动推导
    (void)m;
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "int** 不是二维数组",
        text: "int** 里的每一行都是独立分配，行与行之间不保证连续；int[3][4] 是一整块连续内存。把前者传给形参为 int (*)[4] 的函数，或把后者强转成 int**，都会按错误的步长解引用，通常直接崩溃。",
      },
      {
        type: "h",
        text: "把矩阵展平成一条缓冲区",
      },
      {
        type: "p",
        text: "工程代码更常把矩阵存成 std::vector<T>，再额外记录 rows 与 cols，用 index = row * cols + col 访问。这样只有一次分配，内存连续，缓存友好，也容易传给 BLAS 或 SIMD 内核。行主序下，同一行的元素相邻，按行遍历是顺序访问；按列遍历每次跨越 cols 个元素，缓存命中率会明显下降。若矩阵很大，转置或按列求和应采用分块，或先转置再处理。",
      },
      {
        type: "code",
        title: "展平后的下标计算",
        code: `#include <cstddef>
#include <vector>

std::size_t index_of(int row, int col, int cols) {
    return static_cast<std::size_t>(row) * static_cast<std::size_t>(cols) +
           static_cast<std::size_t>(col);
}

const int rows = 3;
const int cols = 4;
std::vector<long long> data(static_cast<std::size_t>(rows) *
                            static_cast<std::size_t>(cols));
data[index_of(2, 3, cols)] = 42;`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "尺寸相乘会溢出，越界不会报错",
        text: "rows * cols 若先按 int 计算，较大的矩阵可能溢出；应先转成 std::size_t 再相乘。operator[] 不做边界检查，行列写反或越界都会静默读写错误位置，必要时在调试构建里加断言。",
      },
      {
        type: "p",
        text: "行主序不是唯一选择。Fortran、MATLAB 与部分 BLAS 接口使用列主序，同一个下标在两种布局下的偏移不同；跨语言传矩阵时必须确认布局，否则结果会整体错位。带填充的矩阵还会引入 stride：一行实际占用的元素数大于列数，此时 index = row * stride + col。把 rows、cols、stride 显式写进接口，比依赖默认布局更可靠。",
      },
      {
        type: "p",
        text: "二维数组的另一个限制是不能用变量长度作为内置数组的维度：int a[n][m] 不是标准 C++，只是部分编译器的扩展。大数组也不应放在栈上，几 MB 就可能栈溢出。需要动态尺寸时，用 vector 展平或 vector<array>；需要固定尺寸且强调值语义时，用 std::array。选择哪种表示，取决于是否需要动态尺寸、是否需要连续内存、以及是否要频繁拷贝。",
      },
    ],
    exercise: {
      title: "行主序矩阵统计",
      brief:
        "读取一个矩阵，用一维缓冲区按行主序存储，输出行和、列和、边界和、最大值位置与转置结果。重点是每一步都使用同一条下标公式。",
      requirements: [
        "读取 rows 与 cols，随后读取 rows 乘 cols 个整数，保证 rows 与 cols 都不小于 1",
        "数据存入一维 std::vector<long long>，按 row * cols + col 寻址，禁止使用嵌套 vector",
        "第一行输出 rows=<行数> cols=<列数>",
        "第二行输出 row-sums: 后接每一行的和，空格分隔",
        "第三行输出 col-sums: 后接每一列的和，空格分隔",
        "第四行输出 border-sum: <四周边界元素之和>，角点只算一次",
        "第五行输出 max: <最大值> at <行> <列>，并列时取行主序第一个",
        "第六行输出 transpose:，随后输出 cols 行，每行 rows 个元素，空格分隔且行末不留空格",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <vector>

std::size_t index_of(int row, int col, int cols) {
    return static_cast<std::size_t>(row) * static_cast<std::size_t>(cols) +
           static_cast<std::size_t>(col);
}

long long row_sum(const long long* flat, int cols, int row) {
    long long sum = 0;
    for (int col = 0; col < cols; ++col) {
        sum += flat[index_of(row, col, cols)];
    }
    return sum;
}

int main() {
    int rows = 0;
    int cols = 0;
    std::cin >> rows >> cols;

    std::vector<long long> data(static_cast<std::size_t>(rows) *
                                static_cast<std::size_t>(cols));
    for (long long& value : data) std::cin >> value;

    const long long* flat = data.data();
    (void)flat;
    // 实现列和、边界和、最大值定位与转置输出
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <vector>

std::size_t index_of(int row, int col, int cols) {
    return static_cast<std::size_t>(row) * static_cast<std::size_t>(cols) +
           static_cast<std::size_t>(col);
}

long long row_sum(const long long* flat, int cols, int row) {
    long long sum = 0;
    for (int col = 0; col < cols; ++col) {
        sum += flat[index_of(row, col, cols)];
    }
    return sum;
}

long long col_sum(const long long* flat, int rows, int cols, int col) {
    long long sum = 0;
    for (int row = 0; row < rows; ++row) {
        sum += flat[index_of(row, col, cols)];
    }
    return sum;
}

long long border_sum(const long long* flat, int rows, int cols) {
    long long sum = 0;
    for (int row = 0; row < rows; ++row) {
        for (int col = 0; col < cols; ++col) {
            if (row == 0 || row == rows - 1 || col == 0 || col == cols - 1) {
                sum += flat[index_of(row, col, cols)];
            }
        }
    }
    return sum;
}

int main() {
    int rows = 0;
    int cols = 0;
    if (!(std::cin >> rows >> cols)) return 0;

    std::vector<long long> data(static_cast<std::size_t>(rows) *
                                static_cast<std::size_t>(cols));
    for (long long& value : data) std::cin >> value;

    const long long* flat = data.data();

    std::cout << "rows=" << rows << " cols=" << cols << '\\n';

    std::cout << "row-sums:";
    for (int row = 0; row < rows; ++row) {
        std::cout << ' ' << row_sum(flat, cols, row);
    }
    std::cout << '\\n';

    std::cout << "col-sums:";
    for (int col = 0; col < cols; ++col) {
        std::cout << ' ' << col_sum(flat, rows, cols, col);
    }
    std::cout << '\\n';

    std::cout << "border-sum: " << border_sum(flat, rows, cols) << '\\n';

    std::size_t best = 0;
    for (std::size_t i = 1; i < data.size(); ++i) {
        if (data[i] > data[best]) best = i;
    }
    const int best_row = static_cast<int>(best / static_cast<std::size_t>(cols));
    const int best_col = static_cast<int>(best % static_cast<std::size_t>(cols));
    std::cout << "max: " << data[best] << " at " << best_row << ' ' << best_col
              << '\\n';

    std::cout << "transpose:\\n";
    for (int col = 0; col < cols; ++col) {
        for (int row = 0; row < rows; ++row) {
            if (row > 0) std::cout << ' ';
            std::cout << flat[index_of(row, col, cols)];
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "所有访问都复用 index_of：行和固定 row、遍历 col；列和固定 col、遍历 row；转置输出外层 col、内层 row。边界和可以遍历全部元素，只累加满足 row 为 0 或 rows-1、col 为 0 或 cols-1 的位置。",
      success: "你已经把二维下标完全还原成一条线性偏移。以后无论面对图像、权重矩阵还是 GEMM 分块，只要能写出 index 与 stride，就不会被维度写法迷惑。",
      tests: [
        {
          name: "三阶方阵",
          stdin: "3 3\n1 2 3\n4 5 6\n7 8 9\n",
          expected:
            "rows=3 cols=3\nrow-sums: 6 15 24\ncol-sums: 12 15 18\nborder-sum: 40\nmax: 9 at 2 2\ntranspose:\n1 4 7\n2 5 8\n3 6 9\n",
        },
        {
          name: "两行三列",
          stdin: "2 3\n1 2 3\n4 5 6\n",
          expected:
            "rows=2 cols=3\nrow-sums: 6 15\ncol-sums: 5 7 9\nborder-sum: 21\nmax: 6 at 1 2\ntranspose:\n1 4\n2 5\n3 6\n",
        },
        {
          name: "单行矩阵",
          stdin: "1 5\n5 -4 3 0 2\n",
          expected:
            "rows=1 cols=5\nrow-sums: 6\ncol-sums: 5 -4 3 0 2\nborder-sum: 6\nmax: 5 at 0 0\ntranspose:\n5\n-4\n3\n0\n2\n",
        },
        {
          name: "综合：负数、重复最大值与四行三列",
          stdin: "4 3\n-5 9 0\n9 -2 4\n7 7 -8\n1 2 3\n",
          expected:
            "rows=4 cols=3\nrow-sums: 4 11 6 6\ncol-sums: 12 16 -1\nborder-sum: 22\nmax: 9 at 0 1\ntranspose:\n-5 9 7 1\n9 -2 7 2\n0 4 -8 3\n",
        },
        {
          name: "综合：方阵边界去重与转置",
          stdin: "4 4\n1 2 3 4\n5 6 7 8\n9 10 11 12\n13 14 15 16\n",
          expected:
            "rows=4 cols=4\nrow-sums: 10 26 42 58\ncol-sums: 28 32 36 40\nborder-sum: 102\nmax: 16 at 3 3\ntranspose:\n1 5 9 13\n2 6 10 14\n3 7 11 15\n4 8 12 16\n",
        },
      ],
    },
    quiz: [
      {
        q: "int m[3][4] 中，&m[2][1] 相对 &m[0][0] 偏移多少个 int？",
        options: ["6", "7", "9", "12"],
        answer: 2,
        explanation:
          "行主序的偏移是 row * 列数 + col，即 2 * 4 + 1 = 9。写成 2 + 1 或 2 * 3 + 1 都会算错。",
      },
      {
        q: "void f(int m[][4]) 的形参实际类型是什么？",
        options: ["int**", "int (*)[4]", "int[4]", "int*"],
        answer: 1,
        explanation:
          "二维数组作形参时第一维退化为指针，剩下的维度保留，所以是「指向 4 个 int 的数组的指针」。int** 是完全不同的类型，不能接收 int[3][4]。",
      },
    ],
    interview: [
      {
        q: "为什么不能把 int[3][4] 直接传给 int** 形参？",
        a: "int[3][4] 是一整块连续的 12 个 int，访问 m[i][j] 时按 i * 4 + j 计算偏移；int** 则先解引用拿到行指针，再按行指针访问，要求每一行单独分配且存有一张指针表。两者内存布局不同，强行转换会让编译器按错误步长解引用。正确形参是 int (*)[4]，并额外传入行数。",
      },
      {
        q: "行主序布局对遍历性能有什么影响？",
        a: "同一行的元素在内存中相邻，按行遍历是顺序访问，能充分利用缓存行和硬件预取；按列遍历每次跨越 cols 个元素，缓存行利用率低，矩阵较大时会频繁 miss。因此矩阵乘法、转置和按列归约通常要分块，或先转置成对遍历友好的布局。",
      },
    ],
  },
  {
    id: "unordered-map",
    trackId: "core",
    order: 0,
    chapter: "C11 / 哈希容器",
    title: "unordered_map：平均 O(1) 背后的桶与哈希",
    subtitle: "哈希表让你放弃顺序，换来常数级点查，但前提是哈希与相等保持一致。",
    difficulty: 2,
    minutes: 24,
    tags: ["unordered_map", "哈希", "rehash", "负载因子", "词频"],
    objectives: [
      "说清桶数组、哈希映射与冲突处理如何决定查找过程",
      "用 reserve 与 max_load_factor 控制 rehash 和迭代器失效",
      "正确选择 operator[]、at、find 与 try_emplace，并为自定义键提供一致的哈希与相等",
    ],
    concepts: [
      {
        type: "p",
        text: "std::unordered_map 是哈希表：它维护一个桶数组，插入或查找时先对键求哈希，再把哈希映射到某个桶，最后在桶内逐个比较键是否相等。桶内通常用链表或节点链解决冲突，因此一次查找的代价是「一次哈希 + 一次桶定位 + 桶内比较」。哈希分布均匀、键不集中时，平均复杂度是 O(1)；所有键落进同一个桶时退化为 O(n)。",
      },
      {
        type: "code",
        title: "一次查找经过哪些步骤",
        code: `#include <string>
#include <unordered_map>

std::unordered_map<std::string, int> freq;
freq.try_emplace("the", 1);

auto it = freq.find("the");   // 哈希 -> 定位桶 -> 比较键
if (it != freq.end()) {
    ++it->second;
}`,
      },
      {
        type: "table",
        headers: ["维度", "std::map", "std::unordered_map"],
        rows: [
          ["查找", "O(log n)", "平均 O(1)，最坏 O(n)"],
          ["遍历顺序", "按键升序", "未指定，rehash 后可能改变"],
          ["迭代器失效", "仅删除项", "rehash 使全部迭代器失效"],
          ["内存", "每节点约 32 到 48 字节", "桶数组加每元素一个节点"],
          ["范围查询", "支持 lower_bound", "不支持，只能全表扫描"],
        ],
      },
      {
        type: "h",
        text: "负载因子与 rehash",
      },
      {
        type: "p",
        text: "负载因子等于元素个数除以桶数。插入使负载因子超过 max_load_factor（默认通常是 1.0）时，容器会 rehash：分配更大的桶数组，重新计算每个元素的位置。rehash 的时间复杂度是 O(n)，并且会让所有迭代器失效，但指向元素的引用和指针仍然有效，因为节点本身没有搬动。遍历顺序在 rehash 后也可能改变，所以任何依赖顺序的输出都必须自己排序。",
      },
      {
        type: "code",
        title: "先设阈值，再预留空间",
        code: `#include <string>
#include <unordered_map>

std::unordered_map<std::string, int> freq;
freq.max_load_factor(0.7f);   // 先设负载因子上限
freq.reserve(1000);           // 预留约 1000 个元素的空间

// 之后插入 1000 个元素通常不会再触发 rehash`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把迭代器跨插入保存",
        text: "一次看似普通的 insert 就可能触发 rehash，之前的迭代器全部失效；继续使用是未定义行为。如果循环里边遍历边插入，先收集键，循环结束后再统一插入。end() 同样不能跨插入缓存。",
      },
      {
        type: "h",
        text: "哈希与相等必须一致",
      },
      {
        type: "p",
        text: "unordered_map 用两个东西判断键：哈希函数和相等比较。契约是：若两个键相等，它们的哈希值必须相同；反之不要求。自定义类型作键时，要么特化 std::hash，要么把哈希与相等作为模板参数传进去。哈希写得差（例如只返回对象地址的低位）会让大量键挤进少数桶，平均 O(1) 退化为 O(n)。对外暴露的接口若允许攻击者构造键，还要考虑哈希泛洪：攻击者可以刻意制造冲突拖垮服务。",
      },
      {
        type: "code",
        title: "自定义键的哈希与相等",
        code: `#include <cstddef>
#include <functional>
#include <unordered_map>

struct Point {
    int x = 0;
    int y = 0;
    bool operator==(const Point& other) const = default;
};

struct PointHash {
    std::size_t operator()(const Point& p) const noexcept {
        const std::size_t hx = std::hash<int>{}(p.x);
        const std::size_t hy = std::hash<int>{}(p.y);
        return hx ^ (hy + 0x9e3779b9u + (hx << 6) + (hx >> 2));
    }
};

std::unordered_map<Point, int, PointHash> grid;`,
      },
      {
        type: "h",
        text: "四种访问方式",
      },
      {
        type: "table",
        headers: ["写法", "键不存在时", "异常", "适用场景"],
        rows: [
          ["m[key]", "插入值初始化的元素", "可能抛 bad_alloc", "确定要写入或计数"],
          ["m.at(key)", "不插入", "抛 out_of_range", "只读且缺失是错误"],
          ["m.find(key)", "返回 end()", "不抛", "先判断再访问"],
          ["m.try_emplace(key, args)", "原位构造，不产生临时对象", "可能抛", "插入并避免多余构造"],
          ["m.insert_or_assign(key, v)", "插入或覆盖", "可能抛", "需要更新语义"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "operator[] 会悄悄插入",
        text: "m[key] 在键不存在时会先值初始化再插入，所以它既不能用于 const map，也会把拼写错误变成一条新记录。只查询用 find 或 at；确定插入用 try_emplace；需要覆盖用 insert_or_assign。",
      },
      {
        type: "p",
        text: "unordered_map 的常数并不小：每个元素一个节点，另有桶数组，迭代时指针跳转对缓存不友好；元素很少时，排序 vector 加二分往往更快。它的优势是点查和计数，不是有序遍历，也不是范围查询。需要顺序时用 map；读多写少且键可排序时，用排序 vector；只有点查占主导、数据量足够大时，哈希表才明显胜出。",
      },
    ],
    exercise: {
      title: "词频 Top-K",
      brief:
        "统计一组单词的出现次数，按次数从高到低输出前 K 个。次数相同时按字典序升序，用这一条规则把哈希表的无序输出变成稳定结果。",
      requirements: [
        "读取 n，随后读取 n 个仅由小写字母组成的单词，最后读取整数 k",
        "使用 std::unordered_map<std::string, int> 统计，插入前设置 max_load_factor 并调用 reserve",
        "统计阶段不得用 operator[] 读取未确认存在的键，应使用 try_emplace 或 find",
        "输出 unique: <不同单词数> 与 total: <单词总数> 两行",
        "再输出 top:，随后按次数降序输出前 k 个条目，格式为 单词 空格 次数",
        "次数相同时按单词字典序升序；k 大于不同单词数时输出全部；k 为 0 时不输出条目",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::unordered_map<std::string, int> frequency;
    frequency.max_load_factor(0.7f);
    frequency.reserve(static_cast<std::size_t>(n) + 1);

    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        // 统计词频
    }

    int k = 0;
    if (!(std::cin >> k)) return 0;

    // 排序并输出 unique、total 与 top
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iostream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::unordered_map<std::string, int> frequency;
    frequency.max_load_factor(0.7f);
    frequency.reserve(static_cast<std::size_t>(n) * 2 + 1);

    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        auto [it, inserted] = frequency.try_emplace(std::move(word), 1);
        if (!inserted) ++it->second;
    }

    int k = 0;
    if (!(std::cin >> k)) return 0;

    std::vector<std::pair<std::string, int>> ranking(frequency.begin(),
                                                     frequency.end());
    std::sort(ranking.begin(), ranking.end(),
              [](const std::pair<std::string, int>& a,
                 const std::pair<std::string, int>& b) {
                  if (a.second != b.second) return a.second > b.second;
                  return a.first < b.first;
              });

    std::cout << "unique: " << frequency.size() << '\\n';
    std::cout << "total: " << n << '\\n';
    std::cout << "top:\\n";

    const std::size_t limit =
        std::min(ranking.size(), static_cast<std::size_t>(k));
    for (std::size_t i = 0; i < limit; ++i) {
        std::cout << ranking[i].first << ' ' << ranking[i].second << '\\n';
    }
    return 0;
}`,
      hint: "把 unordered_map 的元素拷进 vector<pair<string,int>>，再用一个比较器同时处理次数降序与字典序升序。排序后取前 min(k, size) 个即可，哈希表的遍历顺序完全不影响结果。",
      success: "你用哈希表拿到了平均 O(1) 的计数，再用一次显式排序把无序结果变成确定输出。哈希容器负责快，排序负责可复现，这个组合在日志分析、推荐计数和缓存统计里都很常见。",
      tests: [
        {
          name: "基础词频",
          stdin: "7\nthe quick the fox the a a\n3\n",
          expected: "unique: 4\ntotal: 7\ntop:\nthe 3\na 2\nfox 1\n",
        },
        {
          name: "空输入",
          stdin: "0\n1\n",
          expected: "unique: 0\ntotal: 0\ntop:\n",
        },
        {
          name: "并列与 k 超界",
          stdin: "4\nz y x z\n10\n",
          expected: "unique: 3\ntotal: 4\ntop:\nz 2\nx 1\ny 1\n",
        },
        {
          name: "综合：多键统计与并列排序",
          stdin:
            "10\nmango apple banana cherry apple banana cherry date elderberry fig\n4\n",
          expected:
            "unique: 7\ntotal: 10\ntop:\napple 2\nbanana 2\ncherry 2\ndate 1\n",
        },
        {
          name: "综合：高频并列与截断",
          stdin: "12\nx x x y y y z z z w w v\n2\n",
          expected: "unique: 5\ntotal: 12\ntop:\nx 3\ny 3\n",
        },
      ],
    },
    quiz: [
      {
        q: "unordered_map 触发 rehash 时，下列哪一项会失效？",
        options: [
          "所有迭代器",
          "所有元素的引用",
          "所有元素的指针",
          "容器中元素的总数",
        ],
        answer: 0,
        explanation:
          "rehash 重新分配桶数组，迭代器依赖桶结构，因此全部失效；元素节点本身没有搬动，指向元素的引用和指针仍然有效。",
      },
      {
        q: "自定义类型作为 unordered_map 的键，最少需要满足什么？",
        options: [
          "只需提供 operator<",
          "可计算哈希，并且能用相等比较判断是否相同",
          "只需可拷贝构造",
          "只需有默认构造函数",
        ],
        answer: 1,
        explanation:
          "哈希表先按哈希定位桶，再用相等比较确认键。标准要求相等的键必须得到相同的哈希值；只提供 operator< 无法构建哈希表。",
      },
    ],
    interview: [
      {
        q: "unordered_map 在什么情况下会退化到 O(n)，工程上如何缓解？",
        a: "哈希函数质量差、键的分布集中或攻击者刻意构造冲突时，大量键会落进同一个桶，查找退化为桶内线性扫描。缓解手段包括使用分布均匀的哈希、对不可信输入加随机盐、限制单次请求的键数量，以及在对最坏情况敏感的场景改用 map 或排序 vector。reserve 只能减少 rehash，不能解决冲突。",
      },
      {
        q: "rehash 后为什么引用和指针仍然有效，而迭代器失效？",
        a: "unordered_map 的元素存放在独立节点中，rehash 只重新分配桶数组并调整节点归属，节点地址不变，所以引用和指针继续有效。迭代器需要记录桶的位置或遍历桶的顺序，桶数组一变就失去意义，因此标准规定 rehash 使所有迭代器失效。",
      },
    ],
  },
];
