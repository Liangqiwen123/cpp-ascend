export const CORE_LESSONS = [
  {
    id: "hello-cpp",
    trackId: "core",
    order: 1,
    chapter: "01 / 编译链路",
    title: "从一行 C++ 到可执行文件",
    subtitle: "先建立正确的编译心智模型，再写出第一个可运行程序。",
    difficulty: 1,
    minutes: 10,
    tags: ["iostream", "编译", "main"],
    objectives: [
      "说清预处理、编译、汇编、链接分别做了什么",
      "独立编写 main 函数并处理标准输入输出",
      "认识编译错误与运行错误的边界",
    ],
    concepts: [
      {
        type: "p",
        text: "C++ 是编译型语言。你写的 .cpp 文件不会直接被机器执行，而是先经过编译器翻译成目标文件，再由链接器把依赖的库和启动代码拼成可执行文件。理解这条链路，后面的报错、ABI、NDK 构建都会变得有迹可循。",
      },
      {
        type: "h",
        text: "一条源码要经过四道关",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "预处理", text: "#include、#define 展开，得到翻译单元" },
          { key: "02", title: "编译", text: "语法分析、优化，生成汇编 / 目标代码" },
          { key: "03", title: "汇编", text: "把汇编翻译成机器码，生成 .o / .obj" },
          { key: "04", title: "链接", text: "合并目标文件与运行库，解析符号引用" },
        ],
      },
      {
        type: "code",
        title: "main.cpp",
        code: `#include <iostream>
#include <string>

int main() {
    std::string name;
    std::cin >> name;
    std::cout << "Hello, " << name << "!\\n";
    return 0;
}`,
      },
      {
        type: "code",
        title: "在终端里编译",
        code: `# -std 指定语言标准，-Wall 打开常用警告
c++ -std=c++20 -Wall -Wextra main.cpp -o main
./main`,
        language: "bash",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先看警告，再看结果",
        text: "把 -Wall -Wextra 当作默认选项。警告往往在告诉你：这里有一个你还没意识到的类型转换、未初始化变量或生命周期问题。",
      },
      {
        type: "p",
        text: "编译器只能发现「形式上的错误」，例如类型不匹配、缺少分号。数组越界、空指针解引用、数据竞争属于运行期问题，需要通过测试、消毒器和代码审查来发现。",
      },
    ],
    exercise: {
      title: "让程序说出你的名字",
      brief:
        "读取一个不含空格的名字，输出两行问候信息。这是你和在线编译器的第一次握手。",
      requirements: [
        "使用 std::cin 读取一个单词，使用 std::string 保存",
        "第一行输出 Hello, <name>!",
        "第二行固定输出 Track: core",
        "不要输出任何多余提示文字",
      ],
      starter: `#include <iostream>
#include <string>

int main() {
    std::string name;
    std::cin >> name;

    // TODO: 输出两行问候信息

    return 0;
}`,
      solution: `#include <iostream>
#include <string>

int main() {
    std::string name;
    std::cin >> name;
    std::cout << "Hello, " << name << "!\\n";
    std::cout << "Track: core\\n";
    return 0;
}`,
      hint: "std::cout 可以连续拼接多个值，换行使用 \"\\n\"。注意感叹号也是输出的一部分。",
      success: "编译链路打通。现在你写的每一行 C++，都可以在真实工具链里落地。",
      tests: [
        { name: "基础问候", stdin: "Ada\n", expected: "Hello, Ada!\nTrack: core\n" },
        { name: "UTF-8 名字", stdin: "林克\n", expected: "Hello, 林克!\nTrack: core\n" },
      ],
    },
  },
  {
    id: "types",
    trackId: "core",
    order: 2,
    chapter: "02 / 类型系统",
    title: "类型、const 与浮点数的真相",
    subtitle: "让编译器替你守住边界，而不是在运行时猜测。",
    difficulty: 1,
    minutes: 14,
    tags: ["double", "const", "setprecision"],
    objectives: [
      "区分整型、浮点型与布尔类型的适用场景",
      "用 const 表达不可变意图",
      "正确控制浮点数的输出精度",
    ],
    concepts: [
      {
        type: "p",
        text: "类型不是形式主义，它决定了内存布局、可表示的数值范围以及允许执行的操作。C++ 的静态类型系统会在编译期抓住大量错误，代价是你必须把意图写清楚。",
      },
      {
        type: "table",
        headers: ["类型", "典型大小", "适合表达"],
        rows: [
          ["int", "4 字节", "计数、索引、离散整数"],
          ["std::int64_t", "8 字节", "可能溢出的累计值、时间戳"],
          ["double", "8 字节", "科学计算、模型权重、概率"],
          ["bool", "1 字节", "状态与条件，不应用于算术累加"],
        ],
      },
      {
        type: "h",
        text: "const 是接口的一部分",
      },
      {
        type: "code",
        title: "让不可变性进入类型",
        code: `const double kEpsilon = 1e-9;      // 编译期不可改
const auto& input = values;        // 不拷贝，也不允许经此修改
double scale(double x, double k);  // 值传递，函数拿到副本`,
      },
      {
        type: "p",
        text: "浮点数使用二进制近似表示，0.1 + 0.2 并不精确等于 0.3。比较浮点数时应使用误差范围；展示给用户时则用 std::fixed 和 std::setprecision 固定小数位。",
      },
      {
        type: "code",
        title: "固定两位小数",
        code: `#include <iomanip>
std::cout << std::fixed << std::setprecision(2) << bmi << '\\n';`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "整数除法会截断",
        text: "1 / 2 的结果是 0。只要有一个操作数是 double，结果才是 0.5。计算比例时先把分子转成 double，或者从一开始就使用浮点类型。",
      },
    ],
    exercise: {
      title: "BMI 计算器",
      brief:
        "给定体重（千克）和身高（米），计算 BMI 并按区间分类。重点练习 const、浮点计算与格式化输出。",
      requirements: [
        "读取 weight 和 height，均为 double",
        "BMI = weight / (height * height)",
        "第一行输出 BMI: x.xx，固定两位小数",
        "第二行按区间输出 Class: underweight / normal / overweight / obese",
        "分界：<18.5 偏轻，<24 正常，<28 超重，其余肥胖",
      ],
      starter: `#include <iostream>
#include <iomanip>

int main() {
    double weight = 0.0;
    double height = 0.0;
    std::cin >> weight >> height;

    // TODO: 计算 BMI 并分类

    return 0;
}`,
      solution: `#include <iostream>
#include <iomanip>

int main() {
    double weight = 0.0;
    double height = 0.0;
    std::cin >> weight >> height;

    const double bmi = weight / (height * height);
    std::cout << "BMI: " << std::fixed << std::setprecision(2) << bmi << '\\n';

    std::cout << "Class: ";
    if (bmi < 18.5) {
        std::cout << "underweight\\n";
    } else if (bmi < 24.0) {
        std::cout << "normal\\n";
    } else if (bmi < 28.0) {
        std::cout << "overweight\\n";
    } else {
        std::cout << "obese\\n";
    }
    return 0;
}`,
      hint: "先用 const double bmi 保存结果，再连续判断。std::fixed 与 std::setprecision(2) 会持续影响后续浮点输出。",
      success: "你已经能让数值计算既正确又可读。下一步，用控制流表达更复杂的决策。",
      tests: [
        { name: "正常区间", stdin: "68 1.75\n", expected: "BMI: 22.20\nClass: normal\n" },
        { name: "偏轻区间", stdin: "45 1.70\n", expected: "BMI: 15.57\nClass: underweight\n" },
        { name: "肥胖区间", stdin: "95 1.70\n", expected: "BMI: 32.87\nClass: obese\n" },
      ],
    },
  },
  {
    id: "control-flow",
    trackId: "core",
    order: 3,
    chapter: "03 / 控制流",
    title: "循环、分支与可验证的状态",
    subtitle: "把「怎么做」拆成有限状态，让程序每一步都可推理。",
    difficulty: 1,
    minutes: 14,
    tags: ["for", "while", "if"],
    objectives: [
      "根据问题选择 for 或 while",
      "用不变量检查循环是否正确",
      "避免差一错误与无限循环",
    ],
    concepts: [
      {
        type: "p",
        text: "控制流决定了程序在什么条件下执行哪段代码。写循环时，先问自己三个问题：初始状态是什么？每轮如何推进？什么时候停止？这三件事构成循环不变量，也是排查边界错误最有效的方法。",
      },
      {
        type: "code",
        title: "遍历 1..n",
        code: `long long sum = 0;
for (int i = 1; i <= n; ++i) {
    if (i % 2 == 1) sum += i;
}`,
      },
      {
        type: "p",
        text: "for 适合次数已知、有明确计数器的场景；while 适合「直到某个条件成立」的场景。不要为了少写一行而把循环条件塞得过满，可读性本身就是正确性的一部分。",
      },
      {
        type: "h",
        text: "用 n = 1 和 n = 0 检查边界",
      },
      {
        type: "p",
        text: "很多 bug 不在主路径，而在最小输入、最大输入和空输入。写完循环后，用 n = 0、n = 1、n = 一个临界值手动走一遍，通常能立刻发现差一错误。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "累加请用更宽的类型",
        text: "int 在 32 位下最大约 21 亿。累加平方、统计大数组时优先使用 long long，避免悄无声息的溢出。",
      },
    ],
    exercise: {
      title: "三个循环指标",
      brief:
        "读取正整数 n，分别计算 1..n 中奇数的和、3 的倍数个数，以及不超过 n 的最大 2 的幂。",
      requirements: [
        "读取一个 int n（n >= 1）",
        "第一行输出 odd_sum: <奇数之和>",
        "第二行输出 multiples_of_3: <3 的倍数个数>",
        "第三行输出 largest_power_of_2: <不超过 n 的最大 2 的幂>",
        "累加结果使用 long long",
      ],
      starter: `#include <iostream>

int main() {
    int n = 0;
    std::cin >> n;

    long long odd_sum = 0;
    int multiples_of_3 = 0;
    int largest_power_of_2 = 1;

    // TODO: 完成三个统计

    std::cout << "odd_sum: " << odd_sum << '\\n';
    std::cout << "multiples_of_3: " << multiples_of_3 << '\\n';
    std::cout << "largest_power_of_2: " << largest_power_of_2 << '\\n';
    return 0;
}`,
      solution: `#include <iostream>

int main() {
    int n = 0;
    std::cin >> n;

    long long odd_sum = 0;
    int multiples_of_3 = 0;
    int largest_power_of_2 = 1;

    for (int i = 1; i <= n; ++i) {
        if (i % 2 != 0) odd_sum += i;
        if (i % 3 == 0) ++multiples_of_3;
    }
    while (largest_power_of_2 <= n / 2) {
        largest_power_of_2 *= 2;
    }

    std::cout << "odd_sum: " << odd_sum << '\\n';
    std::cout << "multiples_of_3: " << multiples_of_3 << '\\n';
    std::cout << "largest_power_of_2: " << largest_power_of_2 << '\\n';
    return 0;
}`,
      hint: "最大 2 的幂可以从 1 开始不断乘 2。循环条件写成 p <= n / 2，可以避免 p * 2 溢出。",
      success: "循环边界已经握在手里。接下来把逻辑封装成可复用、可测试的函数。",
      tests: [
        {
          name: "常规输入",
          stdin: "10\n",
          expected: "odd_sum: 25\nmultiples_of_3: 3\nlargest_power_of_2: 8\n",
        },
        {
          name: "最小边界",
          stdin: "1\n",
          expected: "odd_sum: 1\nmultiples_of_3: 0\nlargest_power_of_2: 1\n",
        },
        {
          name: "恰好是 2 的幂",
          stdin: "64\n",
          expected: "odd_sum: 1024\nmultiples_of_3: 21\nlargest_power_of_2: 64\n",
        },
      ],
    },
  },
  {
    id: "functions",
    trackId: "core",
    order: 4,
    chapter: "04 / 函数设计",
    title: "函数、引用与清晰的接口",
    subtitle: "把大问题切成有名字、有契约、可单独验证的小步骤。",
    difficulty: 1,
    minutes: 16,
    tags: ["function", "reference", "overload"],
    objectives: [
      "用函数消除重复逻辑",
      "区分值传递与引用传递的成本和语义",
      "写出职责单一、名称准确的函数",
    ],
    concepts: [
      {
        type: "p",
        text: "函数的第一价值不是复用，而是命名。一个清晰的函数名把一段实现从「怎么做」提升为「做什么」，让阅读者不必同时装载所有细节。",
      },
      {
        type: "code",
        title: "传递方式决定语义",
        code: `void byValue(int x);              // 副本，修改不影响调用者
void byReference(int& x);         // 可修改调用者
void byConstReference(const std::string& s); // 只读且避免拷贝
int  compute(int a, int b);       // 通过返回值表达结果`,
      },
      {
        type: "p",
        text: "小型平凡类型（int、double）直接值传递更简单。较大的对象（string、vector）通常用 const 引用传递，避免复制；如果函数需要独立持有数据，则按值传递并配合 std::move。",
      },
      {
        type: "h",
        text: "让函数只做一件事",
      },
      {
        type: "p",
        text: "如果一个函数既解析输入、又计算、又打印，它几乎无法被单元测试。把纯计算拆出来，把 I/O 留在 main 或边界层，函数就会变得可组合、可验证。",
      },
      {
        type: "code",
        title: "分解后更易测试",
        code: `int gcd(int a, int b);                       // 纯计算
long long lcm(int a, int b);                 // 纯计算
int clamp_value(int value, int lo, int hi);  // 纯计算

int main() { /* 只负责输入、调用、输出 */ }`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "lcm 不要直接相乘",
        text: "a * b 可能在 int 中溢出。先除以 gcd 再乘：a / gcd(a, b) * b，并把结果放进 long long。",
      },
    ],
    exercise: {
      title: "GCD、LCM 与 Clamp",
      brief:
        "把三个数学操作封装成函数，再在 main 中组合。输入 a、b、low、high，输出最大公约数、最小公倍数，以及 clamp(a+b) 的结果。",
      requirements: [
        "实现 int gcd(int a, int b)，使用欧几里得算法",
        "实现 long long lcm(int a, int b)，避免中间结果溢出",
        "实现 int clamp_value(int value, int low, int high)",
        "按 gcd / lcm / clamped 三行输出",
        "保证 low <= high",
      ],
      starter: `#include <iostream>

int gcd(int a, int b) {
    // TODO: 欧几里得算法
    return 1;
}

long long lcm(int a, int b) {
    // TODO: 先除后乘
    return 0;
}

int clamp_value(int value, int low, int high) {
    // TODO: 把 value 限制在 [low, high]
    return value;
}

int main() {
    int a = 0, b = 0, low = 0, high = 0;
    std::cin >> a >> b >> low >> high;

    std::cout << "gcd: " << gcd(a, b) << '\\n';
    std::cout << "lcm: " << lcm(a, b) << '\\n';
    std::cout << "clamped: " << clamp_value(a + b, low, high) << '\\n';
    return 0;
}`,
      solution: `#include <iostream>

int gcd(int a, int b) {
    while (b != 0) {
        const int remainder = a % b;
        a = b;
        b = remainder;
    }
    return a;
}

long long lcm(int a, int b) {
    return static_cast<long long>(a) / gcd(a, b) * b;
}

int clamp_value(int value, int low, int high) {
    if (value < low) return low;
    if (value > high) return high;
    return value;
}

int main() {
    int a = 0, b = 0, low = 0, high = 0;
    std::cin >> a >> b >> low >> high;

    std::cout << "gcd: " << gcd(a, b) << '\\n';
    std::cout << "lcm: " << lcm(a, b) << '\\n';
    std::cout << "clamped: " << clamp_value(a + b, low, high) << '\\n';
    return 0;
}`,
      hint: "欧几里得算法反复令 (a, b) = (b, a % b)，直到 b 为 0。lcm 写成 1LL * a / gcd(a,b) * b。",
      success: "三个小函数，三种清晰的契约。你已经开始用接口而不是行数来组织程序。",
      tests: [
        { name: "常规组合", stdin: "12 18 0 25\n", expected: "gcd: 6\nlcm: 36\nclamped: 25\n" },
        { name: "互质且落在区间", stdin: "7 5 10 20\n", expected: "gcd: 1\nlcm: 35\nclamped: 12\n" },
        { name: "存在公因子", stdin: "21 14 0 30\n", expected: "gcd: 7\nlcm: 42\nclamped: 30\n" },
      ],
    },
  },
  {
    id: "pointers",
    trackId: "core",
    order: 5,
    chapter: "05 / 内存视角",
    title: "指针、引用与 const 的边界",
    subtitle: "知道数据在哪里，才能知道谁能改它、它能活多久。",
    difficulty: 2,
    minutes: 18,
    tags: ["pointer", "reference", "const"],
    objectives: [
      "区分指针的可为空与引用的必须有效",
      "通过指针输出参数返回多个结果",
      "用 const 引用避免拷贝并表达只读意图",
    ],
    concepts: [
      {
        type: "p",
        text: "引用是对象的别名，创建后不能改绑，也不应指向空；指针保存地址，可以为空、可以改指向，也可以进行指针算术。接口设计时，优先用引用表达「一定存在」，用指针表达「可能为空」。",
      },
      {
        type: "code",
        title: "三种常见参数",
        code: `void analyze(const std::vector<int>& data,  // 只读，避免拷贝
             int* min_value,                   // 输出参数，可能为空
             int* max_value);

int find_index(const std::vector<int>& data, int target); // 返回 -1 表示未找到`,
      },
      {
        type: "p",
        text: "输出参数会降低可读性。能用返回值表达时就返回 struct 或 std::optional；只有在需要多个结果、或与 C API 对接时，输出指针才是合理选择。",
      },
      {
        type: "h",
        text: "const 的位置有含义",
      },
      {
        type: "code",
        title: "读法：从右往左",
        code: `const int* p1;        // 指向 const int 的指针，不能改 *p1
int* const p2 = &x;   // const 指针，不能改 p2，但能改 *p2
const int* const p3;  // 两者都不能改`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要返回局部变量的地址",
        text: "函数结束时局部变量已销毁，返回它的指针或引用会产生悬垂引用。需要跨函数存活的数据，应由调用者持有，或使用智能指针表达所有权。",
      },
    ],
    exercise: {
      title: "用输出参数做数据分析",
      brief:
        "输入 n 个整数，使用指针输出最小值和最大值，再用 const 引用计算平均值与高于平均值的元素个数。",
      requirements: [
        "实现 analyze(const vector<int>&, int* min, int* max, double* avg)",
        "实现 count_above(const vector<int>&, double threshold)",
        "输出 min、max、avg（两位小数）、above_avg 四行",
        "不要使用全局变量",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>

void analyze(const std::vector<int>& data, int* min_value,
             int* max_value, double* average) {
    // TODO: 通过指针写回结果
}

int count_above(const std::vector<int>& data, double threshold) {
    // TODO: 统计严格大于 threshold 的元素
    return 0;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> data(n);
    for (int& value : data) std::cin >> value;

    int min_value = 0, max_value = 0;
    double average = 0.0;
    analyze(data, &min_value, &max_value, &average);

    std::cout << "min: " << min_value << '\\n';
    std::cout << "max: " << max_value << '\\n';
    std::cout << "avg: " << std::fixed << std::setprecision(2) << average << '\\n';
    std::cout << "above_avg: " << count_above(data, average) << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <numeric>

void analyze(const std::vector<int>& data, int* min_value,
             int* max_value, double* average) {
    *min_value = data.front();
    *max_value = data.front();
    long long sum = 0;
    for (int value : data) {
        if (value < *min_value) *min_value = value;
        if (value > *max_value) *max_value = value;
        sum += value;
    }
    *average = static_cast<double>(sum) / data.size();
}

int count_above(const std::vector<int>& data, double threshold) {
    int count = 0;
    for (int value : data) {
        if (value > threshold) ++count;
    }
    return count;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> data(n);
    for (int& value : data) std::cin >> value;

    int min_value = 0, max_value = 0;
    double average = 0.0;
    analyze(data, &min_value, &max_value, &average);

    std::cout << "min: " << min_value << '\\n';
    std::cout << "max: " << max_value << '\\n';
    std::cout << "avg: " << std::fixed << std::setprecision(2) << average << '\\n';
    std::cout << "above_avg: " << count_above(data, average) << '\\n';
    return 0;
}`,
      hint: "先初始化 min/max 为第一个元素，再遍历。平均值用 long long 累加后转 double，避免整数除法。",
      success: "你已经开始用内存与生命周期思考接口，而不只是语法。指针与引用将成为你读懂底层库的钥匙。",
      tests: [
        {
          name: "混合正数",
          stdin: "5\n3 1 4 1 5\n",
          expected: "min: 1\nmax: 5\navg: 2.80\nabove_avg: 3\n",
        },
        {
          name: "包含负数",
          stdin: "4\n-2 0 7 3\n",
          expected: "min: -2\nmax: 7\navg: 2.00\nabove_avg: 2\n",
        },
        {
          name: "全部相等",
          stdin: "3\n5 5 5\n",
          expected: "min: 5\nmax: 5\navg: 5.00\nabove_avg: 0\n",
        },
      ],
    },
  },
  {
    id: "containers",
    trackId: "core",
    order: 6,
    chapter: "06 / 标准库",
    title: "vector、string 与算法思维",
    subtitle: "先掌握最常用的三个容器接口，再让标准算法替你写循环。",
    difficulty: 2,
    minutes: 18,
    tags: ["vector", "string", "algorithm"],
    objectives: [
      "安全地遍历和修改 vector",
      "用 string 处理文本并规范化大小写",
      "用 sort 与 unique 完成去重排序",
    ],
    concepts: [
      {
        type: "p",
        text: "std::vector 是连续内存上的动态数组：随机访问 O(1)，尾部追加均摊 O(1)，中间插入需要搬移元素。它应该成为你默认的动态序列容器。std::string 则可看作字符容器，额外管理文本语义。",
      },
      {
        type: "code",
        title: "遍历与引用",
        code: `std::vector<int> values{3, 1, 4};
for (int& value : values) value *= 2;       // 修改
for (const int value : values) std::cout << value; // 只读副本`,
      },
      {
        type: "h",
        text: "去重排序的标准写法",
      },
      {
        type: "code",
        title: "sort + unique + erase",
        code: `std::sort(words.begin(), words.end());
words.erase(std::unique(words.begin(), words.end()), words.end());`,
      },
      {
        type: "p",
        text: "std::unique 只把相邻的重复元素移到尾部，并返回新逻辑结尾，并不会真正删除元素。因此它必须配合排序和 erase 使用。这是一个非常典型的「算法 + 容器」协作模式。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "预留容量，减少搬移",
        text: "已知元素数量时先调用 reserve(n)，可以避免 vector 多次扩容。但 resize 会真正构造元素，两者语义不同。",
      },
    ],
    exercise: {
      title: "词条清洗与去重",
      brief:
        "读取 n 个单词，统一转成小写，排序后去重，并用逗号和空格连接输出。练习 string、vector 与标准算法。",
      requirements: [
        "读取整数 n，再读取 n 个单词",
        "将所有单词转换为 ASCII 小写",
        "按字典序排序并去除重复项",
        "使用 \", \" 连接，输出一行，行末保留换行",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>
#include <algorithm>
#include <cctype>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<std::string> words;
    words.reserve(n);

    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        // TODO: 转小写并加入 words
    }

    // TODO: 排序、去重、拼接输出
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>
#include <algorithm>
#include <cctype>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<std::string> words;
    words.reserve(n);

    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        for (char& ch : word) {
            ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
        }
        words.push_back(word);
    }

    std::sort(words.begin(), words.end());
    words.erase(std::unique(words.begin(), words.end()), words.end());

    for (std::size_t i = 0; i < words.size(); ++i) {
        if (i != 0) std::cout << ", ";
        std::cout << words[i];
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "对每个字符调用 std::tolower，先把 char 转成 unsigned char 再传入，避免负值导致未定义行为。输出时用下标判断是否需要加分隔符。",
      success: "标准库不是语法糖，而是经过验证的算法集合。你已经开始把循环交给更可靠的抽象。",
      tests: [
        {
          name: "大小写混合",
          stdin: "5\nCpp cpp STL stl Rust\n",
          expected: "cpp, rust, stl\n",
        },
        {
          name: "全部唯一",
          stdin: "3\nAlpha beta Gamma\n",
          expected: "alpha, beta, gamma\n",
        },
        {
          name: "重复与排序",
          stdin: "4\nzed ZED alpha beta\n",
          expected: "alpha, beta, zed\n",
        },
      ],
    },
  },
];
