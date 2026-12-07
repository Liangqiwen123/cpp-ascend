// Native Atlas · Core Lab Plus 2（G 部分：Ranges 视图、投影排序与迭代器失效）
// 与 core.js / core-plus-a.js / core-plus-b.js 共用同一套 schema：
// concepts 只使用 p / h / code / callout / table / list / pipeline 七种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，无第三方依赖。

export const CORE_LAB_PLUS2_G_LESSONS = [
  {
    id: "ranges-views",
    trackId: "core",
    order: 0,
    chapter: "C13 / Ranges 视图",
    title: "ranges 与视图：把算法变成惰性管道",
    subtitle: "视图不复制元素，只描述如何遍历；所有权与生命周期仍要你负责。",
    difficulty: 2,
    minutes: 22,
    tags: ["ranges", "views", "filter", "transform", "lifetime"],
    objectives: [
      "区分 range、view 与容器，说明视图为什么不拥有元素",
      "用 filter、transform、take、drop 组合惰性管道并物化结果",
      "识别 ref_view 悬垂与重复遍历的代价",
    ],
    concepts: [
      {
        type: "p",
        text: "C++20 的 ranges 把传统的一对迭代器升级为一个范围：只要类型提供 begin 与 end，就能直接交给 ranges 算法，或者用管道符接上视图。视图是范围的一种，它通常不拥有元素，只描述如何遍历另一段数据。把它想成贴在原容器上的取景框，而不是一张新照片。",
      },
      {
        type: "table",
        headers: ["形态", "是否拥有数据", "复制成本", "典型例子"],
        rows: [
          ["容器", "是", "深拷贝全部元素", "vector、map、string"],
          ["视图", "否，或仅接管右值容器", "常数级，只复制取景参数", "views::filter、views::take"],
          ["物化结果", "是", "按元素逐个构造", "vector(view.begin(), view.end())"],
        ],
      },
      {
        type: "h",
        text: "惰性：写管道不等于算结果",
      },
      {
        type: "p",
        text: "filter、transform、take 都是惰性适配器。构造管道时只记录要看哪些元素、怎么变换，真正的谓词调用与变换发生在遍历时。因此同一个视图遍历两次，谓词就会执行两次；如果变换很贵，先物化再复用往往更划算。take 还会在取够元素后立刻停止，后面的源元素根本不会被访问。",
      },
      {
        type: "code",
        title: "组合一条惰性管道",
        code: `#include <iostream>
#include <ranges>
#include <vector>

int main() {
    const std::vector<int> values{1, 2, 3, 4, 5, 6};

    auto even_squares = values
        | std::views::filter([](int v) { return v % 2 == 0; })
        | std::views::transform([](int v) { return v * v; })
        | std::views::take(2);

    for (int v : even_squares) {
        std::cout << v << ' ';
    }
    std::cout << '\\n';
    return 0;
}`,
      },
      {
        type: "p",
        text: "这段程序只输出 4 和 16，因为 take(2) 在拿到两个结果之后就结束了遍历。管道本身没有创建任何 vector；even_squares 只是把三个适配器串成一条取景链。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "视图轻量，但不是零成本",
        text: "每个适配器都会在遍历时增加一层间接调用。短管道带来的可读性通常远超开销；真正的热点循环仍应测量，而不是假设视图一定更快。",
      },
      {
        type: "h",
        text: "所有权：视图不延长生命周期",
      },
      {
        type: "p",
        text: "视图保存的是指向底层范围的迭代器或指针。std::views::all 遇到左值容器时生成 ref_view，只保存引用；遇到右值容器时生成 owning_view，把容器移动进来。ref_view 在容器销毁后悬垂；容器扩容会让已经取出的迭代器失效，但视图仍指向同一个容器；owning_view 则真正接管数据。判断视图是否安全，关键看它保存的是引用还是所有权，而不是看它叫不叫 view。",
      },
      {
        type: "code",
        title: "左值引用与右值接管",
        code: `#include <iostream>
#include <ranges>
#include <vector>

auto make_values() -> std::vector<int> {
    return {1, 2, 3, 4};
}

auto owned_view() {
    // 右值容器：owning_view 接管数据，返回后仍然有效
    return make_values() | std::views::take(2);
}

auto dangling_view() {
    std::vector<int> local{1, 2, 3, 4};
    // 左值容器：ref_view 只保存引用，local 销毁后悬垂
    return local | std::views::take(2);
}

int main() {
    for (int v : owned_view()) {
        std::cout << v << ' ';
    }
    std::cout << '\\n';
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "返回视图前先问：底层对象还活着吗",
        text: "把视图保存到比底层容器更长的作用域，或者从函数里返回指向局部容器的视图，都会留下悬垂引用。需要跨越作用域时，改成返回拥有数据的容器，或者在函数内部物化为 vector 再返回。",
      },
      {
        type: "h",
        text: "常用适配器与物化",
      },
      {
        type: "table",
        headers: ["适配器", "作用", "遍历时做什么", "约束"],
        rows: [
          ["views::filter", "保留谓词为真的元素", "每个元素调用一次谓词", "输入范围即可"],
          ["views::transform", "把元素映射为新值", "每个元素调用一次函数", "输入范围即可"],
          ["views::take", "只取前 n 个", "取够后停止", "输入范围即可"],
          ["views::drop", "跳过前 n 个", "跳过时仍要推进迭代器", "输入范围即可"],
          ["views::reverse", "逆序遍历", "从尾部向前走", "至少双向范围"],
          ["views::iota", "生成连续整数", "按需递增", "无需底层容器"],
        ],
      },
      {
        type: "code",
        title: "物化后复用",
        code: `#include <iostream>
#include <ranges>
#include <vector>

int main() {
    const std::vector<int> values{1, 2, 3, 4, 5, 6};
    auto evens = values | std::views::filter([](int v) { return v % 2 == 0; });

    std::vector<int> owned(evens.begin(), evens.end());
    owned.push_back(8);

    for (int v : owned) {
        std::cout << v << ' ';
    }
    std::cout << '\\n';
    return 0;
}`,
      },
    ],
    quiz: [
      {
        q: "关于 std::views::filter 的行为，哪项描述正确？",
        options: [
          "构造视图时立即遍历源范围并筛出结果",
          "每次遍历视图时才调用谓词，视图本身不存储结果",
          "会修改源容器，只保留满足条件的元素",
          "要求源范围必须已经按谓词排好序",
        ],
        answer: 1,
        explanation:
          "filter_view 是惰性的，谓词在迭代器推进时调用。它不复制、不修改源容器，也不要求有序。",
      },
      {
        q: "下列哪种情况最可能让视图悬垂？",
        options: [
          "对仍然存活的 vector 左值建立 filter 视图，并在同一作用域内遍历",
          "从函数返回指向函数内局部 vector 的 take 视图",
          "把右值 vector 接上 views::take 后保存返回的视图",
          "对 std::string_view 建立视图，并保证原字符串仍然存活",
        ],
        answer: 1,
        explanation:
          "局部 vector 是左值，视图保存 ref_view，函数返回后底层对象销毁，迭代器悬垂。右值容器会由 owning_view 接管，反而更安全。",
      },
    ],
    interview: [
      {
        q: "视图和复制容器有什么本质区别？",
        a: "复制容器会为每个元素分配并构造新对象，得到独立数据；视图只保存遍历策略和对底层范围的引用，构造是常数级，遍历时才计算。视图适合把多个算法步骤组合成零分配的管道，但它不拥有数据，不能脱离底层对象独立存在。需要跨作用域保存或多次复用时，应物化成容器。",
      },
      {
        q: "C++20 的 views 为什么不自动延长底层对象的生命周期？",
        a: "视图的定位是轻量取景。如果自动拥有底层数据，复制和组合的语义会变得沉重，也无法零成本地适配 span、string_view 这类借用类型。标准把生命周期责任留给调用者，并用 borrowed_range 区分可以安全返回迭代器的范围。实践中让视图与底层容器同生命周期，跨作用域时物化，必要时使用 owning_view 或直接返回值容器。",
      },
    ],
    exercise: {
      title: "惰性管道报表",
      brief:
        "读取一组整数与一个上限 k，用视图输出偶数平方的前缀、末尾窗口的逆序，以及偶数的总数。练习惰性组合与边界裁剪。",
      requirements: [
        "读取 n（0 到 1000）与 n 个 long long，最后读取 k（0 到 1000）",
        "第一行输出 even_sq:，后接前 k 个偶数的平方，保持原顺序，空格分隔，标签后不留尾随空格",
        "第二行输出 window:，后接末尾 min(k, n) 个元素的逆序，空格分隔，无元素时只输出标签",
        "第三行输出 count:，后接偶数的总数，不受 k 限制",
        "至少使用 filter、transform、take、drop、reverse 中的三种，输出只包含三行",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <ranges>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        long long x = 0;
        std::cin >> x;
        values.push_back(x);
    }

    int k = 0;
    std::cin >> k;

    std::cout << "even_sq:";
    // TODO: 用 views::filter、views::transform 与 views::take 输出前 k 个偶数的平方
    std::cout << '\\n';

    std::cout << "window:";
    // TODO: 用 views::drop 与 views::reverse 输出末尾 min(k, n) 个元素
    std::cout << '\\n';

    std::cout << "count: "
              << std::ranges::count_if(
                     values, [](long long v) { return v % 2 == 0; })
              << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <ranges>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        long long x = 0;
        std::cin >> x;
        values.push_back(x);
    }

    int k = 0;
    if (!(std::cin >> k)) return 0;
    const std::size_t limit = k > 0 ? static_cast<std::size_t>(k) : 0;

    auto even_squares = values
        | std::views::filter([](long long v) { return v % 2 == 0; })
        | std::views::transform([](long long v) { return v * v; });

    std::cout << "even_sq:";
    for (long long v : even_squares | std::views::take(limit)) {
        std::cout << ' ' << v;
    }
    std::cout << '\\n';

    const std::size_t keep = std::min(limit, values.size());
    auto window = values
        | std::views::drop(values.size() - keep)
        | std::views::reverse;

    std::cout << "window:";
    for (long long v : window) {
        std::cout << ' ' << v;
    }
    std::cout << '\\n';

    const auto even_count = std::ranges::count_if(
        values, [](long long v) { return v % 2 == 0; });
    std::cout << "count: " << even_count << '\\n';
    return 0;
}`,
      hint: "先算 limit = k > 0 ? k : 0。偶数平方用 filter 接 transform，再接 take(limit)；末尾窗口用 drop(values.size() - min(limit, values.size())) 接 reverse。标签后统一在元素前打空格，空序列就自然只剩标签。",
      success: "你已经能让算法挂在容器上惰性执行，也能在需要时把视图物化成真正的数据。下一步，把排序键从比较逻辑里拆出来。",
      tests: [
        {
          name: "基础管道",
          stdin: "6\n1 2 3 4 5 6\n2\n",
          expected: "even_sq: 4 16\nwindow: 6 5\ncount: 3\n",
        },
        {
          name: "负数与零",
          stdin: "5\n-2 0 3 -4 7\n3\n",
          expected: "even_sq: 4 0 16\nwindow: 7 -4 3\ncount: 3\n",
        },
        {
          name: "空序列",
          stdin: "0\n2\n",
          expected: "even_sq:\nwindow:\ncount: 0\n",
        },
        {
          name: "综合：上限超过长度",
          stdin: "5\n-3 8 -5 12 7\n9\n",
          expected: "even_sq: 64 144\nwindow: 7 12 -5 8 -3\ncount: 2\n",
        },
        {
          name: "综合：上限为零与计数边界",
          stdin: "7\n10 -10 0 3 -6 25 -4\n0\n",
          expected: "even_sq:\nwindow:\ncount: 5\n",
        },
      ],
    },
  },
  {
    id: "projection-sort",
    trackId: "core",
    order: 0,
    chapter: "C14 / 投影排序",
    title: "投影排序：把排序键从比较逻辑里拆出来",
    subtitle: "ranges::sort 的第三个参数，让同一套元素按不同键重排。",
    difficulty: 2,
    minutes: 21,
    tags: ["ranges::sort", "projection", "stable_sort", "tuple", "strict-weak-order"],
    objectives: [
      "解释 ranges 算法中 projection 参数的作用与调用顺序",
      "用成员指针、lambda 与 std::tie 实现多关键字排序",
      "区分 sort、stable_sort 与 partial_sort 的稳定性、复杂度和适用场景",
    ],
    concepts: [
      {
        type: "p",
        text: "传统 std::sort 只接受比较器，比较器一次拿到两个元素，排序键和比较逻辑常常缠在一起。C++20 的 ranges 算法多了一个投影参数：先把每个元素映射成键，再把两个键交给比较器。于是一行代码就能表达按年龄排、按分数排、按成员指针排，而不必为每种键重写比较器。",
      },
      {
        type: "table",
        headers: ["算法", "稳定性", "复杂度", "典型用途"],
        rows: [
          ["ranges::sort", "不稳定", "平均 O(n log n)", "全量排序，等价元素顺序无所谓"],
          ["ranges::stable_sort", "稳定", "O(n log n)，可能额外分配", "多关键字排序、保留原始顺序"],
          ["ranges::partial_sort", "不稳定", "O(n log k)", "只关心前 k 名"],
          ["ranges::nth_element", "不稳定", "平均 O(n)", "中位数、第 k 小"],
          ["ranges::is_sorted", "不适用", "O(n)", "校验排序契约"],
        ],
      },
      {
        type: "h",
        text: "投影在比较之前执行",
      },
      {
        type: "code",
        title: "按成员指针排序",
        code: `#include <algorithm>
#include <functional>
#include <iostream>
#include <string>
#include <vector>

struct Employee {
    std::string name;
    int age = 0;
};

int main() {
    std::vector<Employee> staff{{"Ada", 36}, {"Bob", 28}, {"Cara", 31}};

    std::ranges::sort(staff, std::less{}, &Employee::age);

    for (const Employee& e : staff) {
        std::cout << e.name << ' ' << e.age << '\\n';
    }
    return 0;
}`,
      },
      {
        type: "p",
        text: "完整调用形式是 ranges::sort(range, comparator, projection)。对每个参与比较的元素，算法先计算 proj(element)，再把两个投影结果交给 comparator。comparator 看到的是键，不是元素本身；因此不能在 comparator 里再写 e.age，否则类型对不上。省略 comparator 时默认 ranges::less，省略 projection 时默认 std::identity。",
      },
      {
        type: "code",
        title: "多关键字投影",
        code: `#include <algorithm>
#include <functional>
#include <iostream>
#include <string>
#include <tuple>
#include <vector>

struct Employee {
    std::string name;
    int age = 0;
};

int main() {
    std::vector<Employee> staff{{"Ada", 36}, {"Bob", 28}, {"Cara", 31}, {"Dan", 28}};

    std::ranges::sort(staff, std::less{}, [](const Employee& e) {
        return std::tie(e.age, e.name);
    });

    for (const Employee& e : staff) {
        std::cout << e.name << ' ' << e.age << '\\n';
    }
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "比较器必须是严格弱序",
        text: "comp(a, b) 为真表示 a 应排在 b 前面。它不能自反，不能用小于等于代替小于，也必须传递。把比较器写成 a.score <= b.score 会让等值元素互相小于，标准库行为未定义，常见表现是越界或死循环。",
      },
      {
        type: "h",
        text: "稳定性决定等价元素的顺序",
      },
      {
        type: "p",
        text: "sort 不保证等价元素的相对顺序，stable_sort 保证。所谓等价，是比较器认为两者谁都不小于谁。多关键字排序可以先用稳定排序按次关键字排一遍，再按主关键字稳定排序；也可以让投影直接返回 tuple，让一次排序完成。前者适合每个键的计算都很贵，后者更直观。",
      },
      {
        type: "code",
        title: "稳定排序保留输入顺序",
        code: `#include <algorithm>
#include <functional>
#include <iostream>
#include <string>
#include <vector>

struct Player {
    std::string name;
    int score = 0;
};

int main() {
    std::vector<Player> players{{"Ada", 90}, {"Bob", 90}, {"Cara", 95}};

    std::ranges::stable_sort(players, std::greater{}, &Player::score);

    for (const Player& p : players) {
        std::cout << p.name << ' ' << p.score << '\\n';
    }
    return 0;
}`,
      },
      {
        type: "table",
        headers: ["写法", "问题", "修正"],
        rows: [
          ["comp(a, b) 返回 a.key <= b.key", "破坏严格弱序", "改成 <"],
          ["投影返回临时 string 且比较器保存引用", "悬垂", "返回 string_view 或值，确保生命周期"],
          ["用 sort 排 list", "list 不支持随机访问迭代器", "改用 list::sort 或先拷到 vector"],
          ["比较浮点键用 ==", "NaN 与精度问题", "用明确误差或整数化键"],
        ],
      },
      {
        type: "p",
        text: "投影的返回值可以是值、引用或 tuple。返回引用避免复制，但底层对象必须活得比排序久；返回 tuple 最直观，却可能为每次比较复制字符串。数据量大时，先把元素装饰成带预计算键的临时结构，再排序，最后还原，往往更划算。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先想清楚等价值",
        text: "排行榜常见的需求是同分同名次。排序只负责顺序，不负责名次；如果两名选手所有键都相等，谁先谁后应由规则明确写出第三关键字，或者用稳定排序保留输入顺序。不要让不确定性留在结果里。",
      },
    ],
    quiz: [
      {
        q: "ranges::sort(v, comp, proj) 中，comp 接收到的参数是什么？",
        options: [
          "v 中的两个元素",
          "proj 作用于两个元素后的结果",
          "两个迭代器",
          "元素的索引",
        ],
        answer: 1,
        explanation:
          "算法先对参与比较的两个元素调用投影，再把两个键交给比较器。因此 comp 的形参类型应与 proj 的返回类型匹配，而不是元素类型。",
      },
      {
        q: "需要让分数相同的选手保持输入顺序，应选择哪种做法？",
        options: [
          "ranges::sort 配合 greater 与分数投影",
          "ranges::stable_sort 配合 greater 与分数投影",
          "ranges::nth_element 配合 greater 与分数投影",
          "ranges::partial_sort 配合 greater 与分数投影",
        ],
        answer: 1,
        explanation:
          "stable_sort 保证等价元素的相对顺序不变，正好满足同分保持输入顺序的需求。sort、partial_sort 与 nth_element 都不提供这个保证。",
      },
    ],
    interview: [
      {
        q: "投影参数解决了什么问题？",
        a: "它把取键和比较拆开：同一个投影可以配 less、greater 或自定义比较器，同一套元素也能用不同成员作为键，不必为每种组合写比较器。投影在每次比较前调用，返回的键必须可比较；返回引用可避免复制，但要保证生命周期。",
      },
      {
        q: "stable_sort 的代价是什么，什么时候值得用？",
        a: "stable_sort 通常需要额外缓冲，内存不足时退化为 O(n log^2 n) 的原地版本，常数也比 sort 大。当等价值必须保留输入顺序，或多关键字排序依赖前一轮顺序时值得用；如果所有键已经能组成唯一 tuple，普通 sort 更省。",
      },
    ],
    exercise: {
      title: "多关键字排行榜",
      brief:
        "读取选手的姓名、分数与罚时，先按分数降序、罚时升序、姓名升序生成排行榜，再按分数做一次稳定排序，观察等分选手的顺序差异。",
      requirements: [
        "读取 n，随后 n 行，每行包含 name、score、penalty；name 不含空格，score 在 -100 到 100，penalty 非负",
        "输出 rank:，随后 n 行，格式为名次. 姓名 分数 罚时，名次从 1 开始",
        "排行顺序：分数降序；同分按罚时升序；仍相同按姓名升序",
        "输出 stable:，随后一行按分数降序、同分保持输入顺序的姓名，空格分隔",
        "必须使用 ranges::sort 的投影与 ranges::stable_sort；n 为 0 时两个标签各占一行",
      ],
      starter: `#include <algorithm>
#include <functional>
#include <iostream>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

struct Record {
    std::string name;
    int score = 0;
    int penalty = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Record> records;
    records.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Record r;
        std::cin >> r.name >> r.score >> r.penalty;
        records.push_back(std::move(r));
    }

    std::cout << "rank:\\n";
    // TODO: 复制 records，用 ranges::sort 与投影排序后输出名次

    std::cout << "stable:\\n";
    // TODO: 用 ranges::stable_sort 按分数降序输出姓名

    return 0;
}`,
      solution: `#include <algorithm>
#include <functional>
#include <iostream>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

struct Record {
    std::string name;
    int score = 0;
    int penalty = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Record> records;
    records.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Record r;
        std::cin >> r.name >> r.score >> r.penalty;
        records.push_back(std::move(r));
    }

    std::cout << "rank:\\n";
    auto ranked = records;
    std::ranges::sort(ranked, std::less{}, [](const Record& r) {
        return std::tuple{-r.score, r.penalty, r.name};
    });
    for (std::size_t i = 0; i < ranked.size(); ++i) {
        const Record& r = ranked[i];
        std::cout << (i + 1) << ". " << r.name << ' ' << r.score
                  << ' ' << r.penalty << '\\n';
    }

    std::cout << "stable:\\n";
    auto by_score = records;
    std::ranges::stable_sort(by_score, std::greater{}, &Record::score);
    for (std::size_t i = 0; i < by_score.size(); ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << by_score[i].name;
    }
    if (!by_score.empty()) {
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "投影是 ranges::sort 的第三个参数：ranges::sort(v, std::less{}, key)。主排序的 key 返回 tuple{-score, penalty, name}，负号把分数变成升序即可得到降序；稳定排序只需 greater 配 &Record::score，等分选手自然保持输入顺序。",
      success: "你已经能把排序键、比较方向和稳定性分开控制，排行榜的每一行都可以复现。下一步，看看修改容器时哪些迭代器会悄悄失效。",
      tests: [
        {
          name: "基础排行榜",
          stdin: "5\nAda 95 10\nBob 90 5\nCara 95 5\nDan 90 5\nEve 90 12\n",
          expected:
            "rank:\n1. Cara 95 5\n2. Ada 95 10\n3. Bob 90 5\n4. Dan 90 5\n5. Eve 90 12\nstable:\nAda Cara Bob Dan Eve\n",
        },
        {
          name: "同分按姓名与罚时",
          stdin: "4\nZoe 80 3\nAmy 80 3\nBen 80 1\nCal 70 0\n",
          expected:
            "rank:\n1. Ben 80 1\n2. Amy 80 3\n3. Zoe 80 3\n4. Cal 70 0\nstable:\nZoe Amy Ben Cal\n",
        },
        {
          name: "空榜单",
          stdin: "0\n",
          expected: "rank:\nstable:\n",
        },
        {
          name: "综合：投影与稳定性的差异",
          stdin:
            "6\nlin 88 4\nAda 88 4\nada 88 4\nBob 100 9\nCara 100 0\nDan 60 1\n",
          expected:
            "rank:\n1. Cara 100 0\n2. Bob 100 9\n3. Ada 88 4\n4. ada 88 4\n5. lin 88 4\n6. Dan 60 1\nstable:\nBob Cara lin Ada ada Dan\n",
        },
        {
          name: "综合：负分与全等值分组",
          stdin:
            "7\nivy -5 2\nJack -5 2\nkate -5 1\nLiam 0 3\nMia 0 0\nNina 10 7\nOwen 10 7\n",
          expected:
            "rank:\n1. Nina 10 7\n2. Owen 10 7\n3. Mia 0 0\n4. Liam 0 3\n5. kate -5 1\n6. Jack -5 2\n7. ivy -5 2\nstable:\nNina Owen Liam Mia ivy Jack kate\n",
        },
      ],
    },
  },
  {
    id: "iterator-invalidation",
    trackId: "core",
    order: 0,
    chapter: "C15 / 迭代器失效",
    title: "迭代器失效：容器改动后的生存法则",
    subtitle: "扩容、删除与 rehash 各有边界，别把旧位置带进新状态。",
    difficulty: 2,
    minutes: 23,
    tags: ["iterator", "invalidation", "erase", "rehash", "reserve"],
    objectives: [
      "按容器与操作判断迭代器、指针、引用何时失效",
      "用 erase 返回值、索引与 reserve 写出安全的修改代码",
      "识别 rehash、swap 与引用语义差异造成的隐蔽失效",
    ],
    concepts: [
      {
        type: "p",
        text: "迭代器是对容器内部位置的抽象。容器一旦改变布局，原来的位置可能不再指向同一个元素，甚至指向已释放的内存。失效不一定立刻崩溃：它可能读到旧值、跳过元素，或者在压力更大时才暴露。把失效规则记成哪种操作让哪些句柄作废，比背实现细节更可靠。",
      },
      {
        type: "table",
        headers: ["容器", "插入", "删除", "备注"],
        rows: [
          ["vector / string", "扩容时全部失效；否则插入点及之后失效", "删除点及之后失效", "连续存储，扩容会搬走整段内存"],
          ["deque", "两端插入失效全部迭代器，引用仍有效；中间插入全部失效", "两端删除只失效被删元素；中间删除全部失效", "分段连续存储"],
          ["list / forward_list", "不失效", "只失效被删元素", "节点独立分配"],
          ["map / set", "不失效", "只失效被删元素", "节点树，键不可改"],
          ["unordered_map / set", "可能 rehash，全部迭代器失效，引用与指针仍有效", "只失效被删元素", "rehash 只搬桶，不搬元素"],
        ],
      },
      {
        type: "h",
        text: "vector 扩容是整段搬家",
      },
      {
        type: "p",
        text: "vector 的 push_back 在 size 等于 capacity 时重新分配一块更大的内存，把元素移动或复制过去，再释放旧内存。此时所有迭代器、指针和引用一起失效。即使没有扩容，push_back 也会让原来的 end() 失效；insert 在非扩容情况下让插入点及之后的迭代器失效。已知规模时先 reserve，可以避免反复扩容，也能让提前保存的迭代器在整个填充过程中保持有效。",
      },
      {
        type: "code",
        title: "删除时接住 erase 的返回值",
        code: `#include <iostream>
#include <vector>

int main() {
    std::vector<int> values{1, 2, 3, 4, 5, 6};

    for (auto it = values.begin(); it != values.end();) {
        if (*it % 2 == 0) {
            it = values.erase(it);
        } else {
            ++it;
        }
    }

    for (int v : values) {
        std::cout << v << ' ';
    }
    std::cout << '\\n';
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "删除后不要继续用旧迭代器",
        text: "写成 for (auto it = v.begin(); it != v.end(); ++it) { if (pred(*it)) v.erase(it); } 会在 erase 之后继续递增一个已经失效的迭代器，属于未定义行为。erase 返回被删元素之后的新位置，必须用它更新 it；不删除时才手动递增。",
      },
      {
        type: "h",
        text: "节点容器与哈希容器",
      },
      {
        type: "p",
        text: "list、map、set 的元素是独立节点，插入不会让其他迭代器失效，删除也只影响被删的那个。unordered_map 的迭代器在 rehash 后全部失效，但指向元素的引用和指针仍然有效，因为 rehash 只重建桶数组，不移动节点。反过来，vector 扩容会移动元素，引用和指针也会一起失效，这两类容器不能套用同一套规则。",
      },
      {
        type: "code",
        title: "遍历中删除与预留桶",
        code: `#include <iostream>
#include <string>
#include <unordered_map>

int main() {
    std::unordered_map<std::string, int> hits{{"a", 3}, {"b", 0}, {"c", 5}};

    for (auto it = hits.begin(); it != hits.end();) {
        if (it->second == 0) {
            it = hits.erase(it);
        } else {
            ++it;
        }
    }

    std::unordered_map<std::string, int> freq;
    freq.reserve(1024);
    for (const auto& [key, value] : hits) {
        freq[key] += value;
    }

    std::cout << hits.size() << ' ' << freq.size() << '\\n';
    return 0;
}`,
      },
      {
        type: "h",
        text: "引用和迭代器不是一回事",
      },
      {
        type: "p",
        text: "同一个操作可能让迭代器失效，却保留引用和指针，反之亦然。deque 在两端插入时，迭代器全部失效，但已有元素的引用仍然有效；unordered_map 在 rehash 后迭代器失效，引用和指针仍然有效；vector 扩容则三者一起失效。排查问题时先问自己持有哪些句柄，再查对应规则，而不是笼统地说容器失效了。",
      },
      {
        type: "code",
        title: "保存下标而不是迭代器",
        code: `#include <iostream>
#include <vector>

int main() {
    std::vector<int> values{10, 20, 30};
    const std::size_t index = 1;

    for (int i = 0; i < 100; ++i) {
        values.push_back(i);
    }

    std::cout << values[index] << ' ' << values.size() << '\\n';
    return 0;
}`,
      },
      {
        type: "table",
        headers: ["操作", "失效范围", "安全写法"],
        rows: [
          ["vector::push_back 触发扩容", "全部迭代器、指针、引用", "先 reserve，或保存下标"],
          ["vector::erase(it)", "it 及之后", "it = v.erase(it)"],
          ["map::erase(it)", "仅 it", "it = m.erase(it)"],
          ["unordered_map::insert 触发 rehash", "全部迭代器", "先 reserve，插入后重新取迭代器"],
          ["swap 两个容器", "元素本身不失效，end() 需要重新获取", "交换后不要混用旧容器变量"],
        ],
      },
    ],
    quiz: [
      {
        q: "对 vector 执行 push_back 且触发扩容后，下列哪组句柄全部失效？",
        options: [
          "只有 end()",
          "所有迭代器、指针与引用",
          "只有指向首元素的迭代器",
          "迭代器失效，但指针和引用仍然有效",
        ],
        answer: 1,
        explanation:
          "扩容会分配新缓冲区并移动元素，旧地址上的所有句柄一起失效。即使没有扩容，push_back 也会让原来的 end() 失效。",
      },
      {
        q: "遍历 unordered_map 并删除满足条件的元素，哪种写法正确？",
        options: [
          "for (auto it = m.begin(); it != m.end(); ++it) if (pred) m.erase(it);",
          "for (auto it = m.begin(); it != m.end();) { if (pred) it = m.erase(it); else ++it; }",
          "先保存 end()，再在循环里 erase(it)",
          "用 m.erase(key) 后继续使用 it",
        ],
        answer: 1,
        explanation:
          "erase(it) 返回下一个位置，用它更新 it 才不会在失效迭代器上递增。删除后继续使用旧 it 属于未定义行为。",
      },
    ],
    interview: [
      {
        q: "为什么 vector 扩容会让引用也失效，而 unordered_map rehash 不会？",
        a: "vector 扩容会分配新缓冲区并把元素移动或复制过去，元素地址改变，所以迭代器、指针、引用一起失效。unordered_map 的 rehash 只重建桶数组，节点本身不移动，元素地址不变，因此引用和指针仍然有效，只有依赖桶结构的迭代器失效。",
      },
      {
        q: "遍历容器时删除元素，有哪些安全模式？",
        a: "顺序容器用 it = c.erase(it)，不删时再 ++it；节点容器同样可以用 erase 的返回值。也可以先用 erase-remove 惯用法或 C++20 的 std::erase_if，把删除交给算法。不要在 erase 后继续使用旧迭代器，也不要在范围 for 里直接 erase 当前元素，因为范围 for 的隐藏迭代器不会更新。",
      },
    ],
    exercise: {
      title: "安全的原地删除",
      brief:
        "读取一组整数与目标值，在 vector 中安全删除所有目标，统计剩余信息，再用 map 报告重复值。练习 erase 返回值与节点容器的失效边界。",
      requirements: [
        "读取 n（0 到 1000）与 n 个 long long，再读取 target",
        "用迭代器循环和 erase 返回值删除所有等于 target 的元素，统计删除个数；删除后不得继续使用旧迭代器",
        "输出 kept:，后接剩余元素，保持原顺序，空格分隔；无元素时只输出标签",
        "输出 removed: 数量，以及 sum: 剩余元素之和，和必须用 long long 保存",
        "用 std::map 统计剩余元素频次，输出 repeat:，后接所有出现至少两次的值，按升序，格式为值x次数，空格分隔；没有则只输出标签",
      ],
      starter: `#include <iostream>
#include <map>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        long long x = 0;
        std::cin >> x;
        values.push_back(x);
    }

    long long target = 0;
    if (!(std::cin >> target)) return 0;

    std::size_t removed = 0;
    // TODO: 用 it = values.erase(it) 删除所有 target，并统计 removed

    std::cout << "kept:";
    for (long long v : values) {
        std::cout << ' ' << v;
    }
    std::cout << '\\n';

    std::cout << "removed: " << removed << '\\n';

    long long sum = 0;
    for (long long v : values) {
        sum += v;
    }
    std::cout << "sum: " << sum << '\\n';

    std::cout << "repeat:";
    // TODO: 用 std::map 统计频次，输出出现至少两次的值
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        long long x = 0;
        std::cin >> x;
        values.push_back(x);
    }

    long long target = 0;
    if (!(std::cin >> target)) return 0;

    std::size_t removed = 0;
    for (auto it = values.begin(); it != values.end();) {
        if (*it == target) {
            it = values.erase(it);
            ++removed;
        } else {
            ++it;
        }
    }

    std::cout << "kept:";
    for (long long v : values) {
        std::cout << ' ' << v;
    }
    std::cout << '\\n';

    std::cout << "removed: " << removed << '\\n';

    long long sum = 0;
    for (long long v : values) {
        sum += v;
    }
    std::cout << "sum: " << sum << '\\n';

    std::map<long long, int> freq;
    for (long long v : values) {
        ++freq[v];
    }

    std::cout << "repeat:";
    for (const auto& [value, count] : freq) {
        if (count >= 2) {
            std::cout << ' ' << value << 'x' << count;
        }
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "erase 返回被删元素的下一个位置，所以删除分支必须写 it = values.erase(it)，只有不删除时才 ++it。剩余元素直接用范围 for 输出与求和；频次用 std::map 自动按升序排列，count 小于 2 的键跳过。",
      success: "你已经掌握了顺序容器与关联容器最常用的安全修改模式。把这些边界记牢，后面无论写缓存、索引还是推理运行时，都不会被失效迭代器暗算。",
      tests: [
        {
          name: "基础删除",
          stdin: "7\n1 2 3 2 4 2 5\n2\n",
          expected: "kept: 1 3 4 5\nremoved: 3\nsum: 13\nrepeat:\n",
        },
        {
          name: "全部删除",
          stdin: "4\n9 9 9 9\n9\n",
          expected: "kept:\nremoved: 4\nsum: 0\nrepeat:\n",
        },
        {
          name: "空序列",
          stdin: "0\n5\n",
          expected: "kept:\nremoved: 0\nsum: 0\nrepeat:\n",
        },
        {
          name: "综合：目标缺失与剩余重复",
          stdin: "8\n-5 -5 3 3 3 0 -5 7\n9\n",
          expected:
            "kept: -5 -5 3 3 3 0 -5 7\nremoved: 0\nsum: 1\nrepeat: -5x3 3x3\n",
        },
        {
          name: "综合：多段删除与大数求和",
          stdin:
            "9\n1000000000 -1000000000 1000000000 5 5 5 -1000000000 7 5\n5\n",
          expected:
            "kept: 1000000000 -1000000000 1000000000 -1000000000 7\nremoved: 4\nsum: 7\nrepeat: -1000000000x2 1000000000x2\n",
        },
      ],
    },
  },
];
