// Native Atlas · Core 扩展（B 部分：函数与数据 / 文本与工程）
// 与 core.js、core-extended.js 共用同一套 schema：
// concepts/deepDive 只使用 p / h / code / callout / table / list / pipeline 七种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout；文件与 CMake 相关内容通过文本模拟，不依赖文件系统。

export const CORE_PLUS_B_LESSONS = [
  {
    id: "map-set",
    trackId: "core",
    order: 0,
    chapter: "C07 / 关联容器",
    title: "map、set 与有序容器的排序契约",
    subtitle: "红黑树的 O(log n) 不是重点，键的等价关系才是。",
    difficulty: 2,
    minutes: 32,
    tags: ["map", "set", "lower_bound", "comparator", "complexity"],
    objectives: [
      "说清 map/set 的键唯一性、排序规则与迭代器稳定性",
      "区分 operator[]、at 与 find 的语义和代价",
      "用 lower_bound/upper_bound 完成区间计数",
      "在 map 与 unordered_map 之间按访问模式做选择",
    ],
    concepts: [
      {
        type: "p",
        text: "std::map 与 std::set 是节点式、有序的关联容器。它们按比较器维护一棵平衡二叉搜索树，查找、插入、删除都是 O(log n)，中序遍历得到严格升序。set 只存键，map 存键值对；两者的键都不可原地修改，因为改键会破坏树的结构。真正决定行为的不是底层用了红黑树，而是你提供的比较器如何定义「等价」。",
      },
      {
        type: "table",
        headers: ["容器", "底层结构", "查找", "有序", "迭代器稳定性"],
        rows: [
          ["std::map", "平衡二叉树", "O(log n)", "是", "插入不失效，删除只失效被删项"],
          ["std::unordered_map", "哈希表", "平均 O(1)", "否", "rehash 后全部失效"],
          ["std::set", "平衡二叉树", "O(log n)", "是", "同 map"],
          ["排序 vector", "连续数组", "O(log n) 二分", "是", "插入删除后全部失效"],
        ],
      },
      {
        type: "h",
        text: "等价由比较器定义，而不是 ==",
      },
      {
        type: "p",
        text: "关联容器判断两个键是否相同，用的是等价：!comp(a, b) && !comp(b, a)，而不是 operator==。默认 less 下等价恰好等于相等，但一旦自定义比较器，比如忽略大小写，\"Ada\" 与 \"ADA\" 就会被视为同一个键。比较器必须满足严格弱序：不可自反、传递，且等价关系可传递。用 <= 代替 < 会破坏严格弱序，标准库的行为随之变成未定义。",
      },
      {
        type: "code",
        title: "忽略大小写的比较器",
        code: `#include <algorithm>
#include <cctype>
#include <map>
#include <string>

struct CaseInsensitive {
    bool operator()(const std::string& a, const std::string& b) const {
        return std::lexicographical_compare(
            a.begin(), a.end(), b.begin(), b.end(),
            [](unsigned char x, unsigned char y) {
                return std::tolower(x) < std::tolower(y);
            });
    }
};

std::map<std::string, int, CaseInsensitive> hits;`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "operator[] 会悄悄插入",
        text: "m[key] 在键不存在时先值初始化再插入，因此不能对 const map 使用，也可能把拼写错误变成一条新记录。只想查询用 find 或 at；确定要插入用 try_emplace，避免构造临时对象。",
      },
      {
        type: "p",
        text: "区间查询是关联容器的看家本领。lower_bound(k) 返回第一个不小于 k 的位置，upper_bound(k) 返回第一个大于 k 的位置，equal_range 一次拿到这对区间，三者都是 O(log n)；对 multiset 计数就是 distance(lower_bound, upper_bound)。erase(key) 删除所有等价键并返回个数，erase(iterator) 只删一个并返回下一个位置，遍历中删除必须用后者。C++17 的 extract 可以把节点摘下来改键再插回，避免重新分配。",
      },
      {
        type: "code",
        title: "半开区间内的计数",
        code: `std::multiset<long long> values{3, 1, 4, 1, 5, 9, 2};
const long long lo = 1;
const long long hi = 4;

const auto first = values.lower_bound(lo);   // 第一个 >= lo
const auto last = values.upper_bound(hi);    // 第一个 > hi
const auto count = std::distance(first, last);
// [1, 4] 内共有 5 个元素`,
      },
    ],
    deepDive: [
      { type: "h", text: "节点、迭代器与内存布局" },
      {
        type: "p",
        text: "map 的每个元素是独立分配的节点，插入不会让其他迭代器失效，删除只让指向被删元素的迭代器失效，这是它与 vector 最根本的差别。代价是每个节点额外保存左右孩子、父指针与颜色位，典型开销是每个元素 32 到 48 字节，遍历时指针跳转对缓存极不友好。数据量小或只读时，排序 vector 加二分往往更快。",
      },
      {
        type: "code",
        title: "extract：原地改键",
        code: `std::map<int, std::string> m{{1, "a"}, {2, "b"}};

auto node = m.extract(1);   // 摘下节点，不销毁
node.key() = 3;             // 键可以改了
m.insert(std::move(node));  // 重新插入，可能失败`,
      },
      {
        type: "table",
        headers: ["操作", "复杂度", "备注"],
        rows: [
          ["find / count", "O(log n)", "count 只返回 0 或 1"],
          ["insert / erase", "O(log n)", "可能触发旋转与重新着色"],
          ["lower_bound / upper_bound", "O(log n)", "区间查询的基础"],
          ["完整遍历", "O(n)", "每次 ++ 都跟随指针"],
          ["vector 排序后二分", "构建 O(n log n)", "查询 O(log n)，缓存友好"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先用 vector，量级到了再换",
        text: "元素少于几百个时，连续内存上的二分通常快过红黑树。只有在需要频繁插入删除、又要求有序遍历时，map/set 的节点结构才真正划算。",
      },
    ],
    quiz: [
      {
        q: "对 std::map 执行 m[\"missing\"] 会发生什么？",
        options: [
          "抛出 std::out_of_range",
          "返回默认值但不插入新元素",
          "插入一个值初始化的新元素并返回引用",
          "编译错误，因为 map 不支持下标",
        ],
        answer: 2,
        explanation:
          "operator[] 在键不存在时会先值初始化映射值再插入，因此它既可能掩盖拼写错误，也不能用于 const map。只查询应使用 find 或 at。",
      },
      {
        q: "把自定义比较器写成 a <= b 而不是 a < b，主要风险是什么？",
        options: [
          "编译失败",
          "破坏严格弱序，标准库行为未定义",
          "只是性能下降，结果仍然正确",
          "无法删除元素",
        ],
        answer: 1,
        explanation:
          "a <= a 为真，违反不可自反性，等价关系也不再是合法的严格弱序。关联容器依赖这个契约组织树结构，违反后行为未定义。",
      },
    ],
    interview: [
      {
        q: "为什么 map 的键不能被修改？",
        a: "键参与树的结构与排序，原地修改会破坏有序性，所以 iterator 暴露的是 pair<const Key, T>。需要改键时用 extract 摘下节点、修改 key 再 insert，或者 erase 旧键后重新插入；后者会重新分配节点。",
      },
      {
        q: "map 与 unordered_map 应该如何选择？",
        a: "需要有序遍历、范围查询、稳定迭代器或最坏情况保证时选 map；只做点查、哈希质量好且数据量大时 unordered_map 平均 O(1) 更快。但 unordered_map 没有 lower_bound，rehash 会让迭代器失效，最坏情况还会退化到 O(n)。",
      },
    ],
    exercise: {
      title: "有序区间计数",
      brief:
        "读取一组整数，支持若干次闭区间计数查询，并把不同值的个数一并报告。练习 multiset、lower_bound 与 upper_bound 的组合。",
      requirements: [
        "读取 n，随后读取 n 个整数，构建 std::multiset<long long>",
        "输出 distinct: <不同值的个数>，用 std::set 去重统计",
        "读取 q，随后 q 行，每行两个整数 lo 与 hi",
        "对每个查询输出 [lo, hi]: <count>，区间为闭区间",
        "lo > hi 时计数为 0，禁止用线性扫描完成每次查询",
      ],
      starter: `#include <iostream>
#include <iterator>
#include <set>

int main() {
    int n = 0;
    std::cin >> n;

    std::multiset<long long> values;
    for (int i = 0; i < n; ++i) {
        long long x = 0;
        std::cin >> x;
        values.insert(x);
    }

    // TODO: 统计不同值的个数并输出 distinct

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        long long lo = 0;
        long long hi = 0;
        std::cin >> lo >> hi;
        // TODO: 用 lower_bound / upper_bound 统计闭区间元素个数
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <iterator>
#include <set>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::multiset<long long> values;
    for (int i = 0; i < n; ++i) {
        long long x = 0;
        std::cin >> x;
        values.insert(x);
    }

    const std::set<long long> distinct(values.begin(), values.end());
    std::cout << "distinct: " << distinct.size() << '\\n';

    int q = 0;
    if (!(std::cin >> q)) return 0;
    for (int i = 0; i < q; ++i) {
        long long lo = 0;
        long long hi = 0;
        std::cin >> lo >> hi;

        long long count = 0;
        if (lo <= hi) {
            const auto first = values.lower_bound(lo);
            const auto last = values.upper_bound(hi);
            count = static_cast<long long>(std::distance(first, last));
        }
        std::cout << '[' << lo << ", " << hi << "]: " << count << '\\n';
    }
    return 0;
}`,
      hint: "lower_bound(lo) 是第一个不小于 lo 的位置，upper_bound(hi) 是第一个大于 hi 的位置，两者之间的元素恰好落在闭区间内。distance 对 multiset 是线性遍历，但边界定位仍是 O(log n)。",
      success: "你已经用有序结构把「数区间里有几个」从 O(n) 降到 O(log n)。下一步，让算法直接往容器里写，而不是先算好再拷贝。",
      tests: [
        {
          name: "重复值与空区间",
          stdin: "7\n3 1 4 1 5 9 2\n3\n1 3\n4 4\n6 8\n",
          expected:
            "distinct: 6\n[1, 3]: 4\n[4, 4]: 1\n[6, 8]: 0\n",
        },
        {
          name: "负数与大量重复",
          stdin: "6\n-5 -5 0 0 0 7\n3\n-5 -5\n-10 0\n7 7\n",
          expected:
            "distinct: 3\n[-5, -5]: 2\n[-10, 0]: 5\n[7, 7]: 1\n",
        },
        {
          name: "逆序查询与全长区间",
          stdin: "3\n1 2 3\n2\n3 1\n1 3\n",
          expected: "distinct: 3\n[3, 1]: 0\n[1, 3]: 3\n",
        },
      ],
    },
  },
  {
    id: "iterator-adaptors",
    trackId: "core",
    order: 0,
    chapter: "C08 / 迭代器适配",
    title: "迭代器适配器：把算法接到任何地方",
    subtitle: "插入器、流迭代器与反向迭代器，让算法不再挑容器。",
    difficulty: 2,
    minutes: 34,
    tags: ["iterator", "back_inserter", "ostream_iterator", "reverse_iterator", "ranges"],
    objectives: [
      "解释适配器如何改变迭代器的赋值与遍历语义",
      "用 back_inserter 与 inserter 让算法直接写入容器",
      "用 istream/ostream_iterator 把流当作区间",
      "理解 reverse_iterator 与 base() 的偏移关系",
    ],
    concepts: [
      {
        type: "p",
        text: "标准算法只认迭代器类别，不认容器。迭代器适配器在两者之间加一层：它仍然提供 ++、*、== 等操作，却把「写入」翻译成 push_back 或 insert，或者把「读取」接到流缓冲上。理解这层翻译，才能解释为什么 copy 能往空 vector 里塞数据，以及为什么 ostream_iterator 总会在最后一个元素后面也留下分隔符。",
      },
      {
        type: "table",
        headers: ["适配器", "包装出的行为", "典型用途"],
        rows: [
          ["back_inserter", "赋值调用 push_back", "向空 vector/deque 追加"],
          ["inserter", "赋值调用 insert(hint)", "set、map 或中间位置插入"],
          ["ostream_iterator", "赋值写入流并追加分隔符", "输出序列，调试与报表"],
          ["istream_iterator", "递增时读取下一个值", "从流构造输入区间"],
          ["reverse_iterator", "反向遍历", "逆序查找、逆序输出"],
        ],
      },
      {
        type: "h",
        text: "插入器把赋值变成插入",
      },
      {
        type: "p",
        text: "back_inserter(c) 生成一个输出迭代器，对它赋值等价于 c.push_back(value)，因此容器必须支持 push_back；set、map 没有 push_back，要用 inserter(c, c.begin())。插入器只实现输出迭代器所需的最小接口，不能读取，也不能比较。另一个常见坑是给同一个容器同时传输入和输出迭代器：扩容会让输出端失效，必须先 reserve 或改用下标。",
      },
      {
        type: "code",
        title: "三种写入方式",
        code: `std::vector<int> src{1, 2, 3};

std::vector<int> doubled;
std::transform(src.begin(), src.end(), std::back_inserter(doubled),
               [](int x) { return x * 2; });

std::set<int> uniq;
std::copy(src.begin(), src.end(), std::inserter(uniq, uniq.end()));

std::copy(doubled.begin(), doubled.end(),
          std::ostream_iterator<int>(std::cout, " "));`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "尾分隔符不是 bug",
        text: "ostream_iterator 在每次赋值后都写分隔符，包括最后一个元素，所以输出会以空格或逗号结尾。需要严格格式时，用循环控制分隔符，或先 join 再输出。",
      },
      {
        type: "h",
        text: "反向迭代器与 base()",
      },
      {
        type: "p",
        text: "rbegin() 指向最后一个元素，rend() 指向第一个元素之前。reverse_iterator 内部保存的是「下一个位置」的普通迭代器，所以 rit.base() 总比 rit 指向的位置靠后一格：对 rit 解引用等于对 base() - 1 解引用。想用 reverse_iterator 找到元素后 erase，正确写法是 v.erase(std::next(rit).base())，直接 erase(rit.base()) 会删错一个位置。C++20 的 views::reverse 提供同样语义，但组合性更好。",
      },
    ],
    deepDive: [
      { type: "h", text: "惰性视图：适配器之后的下一次进化" },
      {
        type: "p",
        text: "C++20 ranges 把适配器从迭代器层面提升到范围层面。views::filter、views::transform、views::take 返回惰性视图，不分配、不复制，只在遍历时计算，可以链式组合。代价是每个 view 都可能多一层间接调用，调试时类型名很长。视图不拥有底层数据，底层容器销毁后视图立即悬垂。",
      },
      {
        type: "code",
        title: "组合一个惰性管道",
        code: `auto report = values
    | std::views::filter([](int x) { return x % 2 == 0; })
    | std::views::transform([](int x) { return x * x; })
    | std::views::take(5);

for (int x : report) {
    std::cout << x << ' ';
}`,
      },
      {
        type: "table",
        headers: ["操作", "对迭代器的要求", "复杂度"],
        rows: [
          ["back_inserter", "容器支持 push_back", "均摊 O(1)"],
          ["inserter", "容器支持 insert(hint)", "map/set 为 O(log n)"],
          ["istream_iterator", "可格式化的输入流", "每个元素一次解析"],
          ["reverse_iterator", "至少双向迭代器", "每次 ++ 一次递减"],
          ["views::filter", "输入范围即可", "每个元素一次谓词"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "视图不延长任何对象的生命周期",
        text: "auto v = makeVector() | std::views::take(3); 得到的视图指向已经销毁的临时容器。把视图限制在底层对象仍然活着的范围内，或者直接物化成 vector。",
      },
    ],
    quiz: [
      {
        q: "std::back_inserter 对容器提出的核心要求是？",
        options: [
          "必须支持随机访问迭代器",
          "必须提供 push_back",
          "必须提供 insert(pos, value)",
          "必须连续存储",
        ],
        answer: 1,
        explanation:
          "back_inserter 生成的输出迭代器在赋值时调用 push_back，因此 vector、deque、string 适用；set 与 map 要用 inserter 调用 insert。",
      },
      {
        q: "reverse_iterator rit 指向要删除的元素，正确的 erase 写法是？",
        options: [
          "v.erase(rit.base())",
          "v.erase(std::next(rit).base())",
          "v.erase(std::prev(rit).base())",
          "reverse_iterator 不能用于 erase",
        ],
        answer: 1,
        explanation:
          "rit.base() 指向 rit 所在位置的后一个元素，std::next(rit).base() 才指回 rit 本身。直接 erase(base()) 会删掉后一个元素。",
      },
    ],
    interview: [
      {
        q: "为什么 ostream_iterator 会在末尾多输出一个分隔符？",
        a: "它在每次 operator= 时先写值再写分隔符，并不知道后面还有没有元素；输出迭代器没有「结束」通知。需要精确格式时应显式控制分隔符，或先收集到容器再 join。",
      },
      {
        q: "back_inserter 与 reserve 有什么关系？",
        a: "back_inserter 在容量不足时触发扩容，如果同时还持有指向该容器的迭代器、指针或引用，扩容后它们全部失效。已知规模时先 reserve，可以避免重分配和元素搬移；对 map/set 的 inserter 不存在这个问题，因为节点不会搬移。",
      },
    ],
    exercise: {
      title: "流式管道报告",
      brief:
        "从标准输入读取一组整数，分别输出逆序、偶数的平方与前缀和。重点练习流迭代器、插入器与反向迭代器。",
      requirements: [
        "读取 n，随后用 istream_iterator 与 copy_n 读入 n 个 long long",
        "输出 rev: 后接所有元素，按逆序、空格分隔",
        "输出 even_sq: 后接偶数的平方，保持原顺序、空格分隔",
        "输出 prefix: 后接前缀和，用逗号分隔，不留下尾逗号",
        "n 为 0 时三行都只输出冒号前的标签",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <iterator>
#include <numeric>
#include <ranges>
#include <vector>

int main() {
    int n = 0;
    std::cin >> n;

    std::vector<long long> values;
    values.reserve(n);
    std::copy_n(std::istream_iterator<long long>(std::cin), n,
                std::back_inserter(values));

    std::cout << "rev:";
    // TODO: 用 rbegin / rend 逆序输出

    std::cout << "\\n";

    std::cout << "even_sq:";
    // TODO: 用 views::filter 与 views::transform 输出偶数的平方

    std::cout << "\\n";

    std::vector<long long> prefix;
    // TODO: 用 partial_sum 与 back_inserter 生成前缀和并输出

    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <iterator>
#include <numeric>
#include <ranges>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values;
    values.reserve(n);
    std::copy_n(std::istream_iterator<long long>(std::cin), n,
                std::back_inserter(values));

    std::cout << "rev:";
    for (auto it = values.rbegin(); it != values.rend(); ++it) {
        std::cout << ' ' << *it;
    }
    std::cout << '\\n';

    std::cout << "even_sq:";
    auto squares = values
        | std::views::filter([](long long x) { return x % 2 == 0; })
        | std::views::transform([](long long x) { return x * x; });
    for (long long x : squares) {
        std::cout << ' ' << x;
    }
    std::cout << '\\n';

    std::vector<long long> prefix;
    prefix.reserve(values.size());
    std::partial_sum(values.begin(), values.end(), std::back_inserter(prefix));

    std::cout << "prefix:";
    for (std::size_t i = 0; i < prefix.size(); ++i) {
        std::cout << (i == 0 ? " " : ",") << prefix[i];
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "逆序用 rbegin/rend；偶数平方用 views::filter 接 views::transform，整个管道是惰性的；前缀和用 partial_sum 写到 back_inserter，再用下标控制逗号。",
      success: "你把算法、流和容器用适配器接在了一起，没有写任何中间临时容器。下一步，看看真实文件流如何用 RAII 管理资源。",
      tests: [
        {
          name: "连续正数",
          stdin: "6\n1 2 3 4 5 6\n",
          expected: "rev: 6 5 4 3 2 1\neven_sq: 4 16 36\nprefix: 1,3,6,10,15,21\n",
        },
        {
          name: "负数与零",
          stdin: "5\n-2 0 3 -4 7\n",
          expected: "rev: 7 -4 3 0 -2\neven_sq: 4 0 16\nprefix: -2,-2,1,-3,4\n",
        },
        {
          name: "空序列",
          stdin: "0\n",
          expected: "rev:\neven_sq:\nprefix:\n",
        },
      ],
    },
  },
  {
    id: "file-io",
    trackId: "core",
    order: 0,
    chapter: "C09 / 文件与流",
    title: "文件流：把打开、读取、关闭写成 RAII",
    subtitle: "每一次读取都可能失败，错误处理不是可选项。",
    difficulty: 2,
    minutes: 32,
    tags: ["fstream", "getline", "stream-state", "RAII", "binary-io"],
    objectives: [
      "说清 ifstream/ofstream 的打开模式与隐式截断",
      "用 RAII 保证文件在任何路径上都被关闭",
      "区分文本行读取与二进制块读取",
      "正确处理 EOF、部分读取与格式错误",
    ],
    concepts: [
      {
        type: "p",
        text: "std::ifstream 与 std::ofstream 把文件缓冲包装成 streambuf，再由 istream/ostream 提供格式化接口。对象构造时打开文件，析构时关闭，这就是 RAII：无论函数正常返回还是抛异常，文件都会释放。文件流默认不抛异常，打开失败只是让 is_open() 返回 false、流进入 fail 状态，所以「构造完就直接用」是最常见的错误。",
      },
      {
        type: "table",
        headers: ["模式", "含义", "常见陷阱"],
        rows: [
          ["in", "只读打开", "文件不存在时打开失败"],
          ["out", "只写打开", "默认带 trunc，会清空已有内容"],
          ["app", "追加写入", "每次写都定位到末尾"],
          ["trunc", "截断文件", "与 in 同用时行为依赖实现"],
          ["binary", "二进制模式", "不做换行转换，结构体读写必选"],
        ],
      },
      {
        type: "h",
        text: "打开失败不会抛异常",
      },
      {
        type: "p",
        text: "标准文件流在 open 失败时设置 failbit，是否抛异常取决于 exceptions() 掩码。要立刻捕获失败，可以检查 is_open()，或先调用 exceptions(std::ios::failbit)。更稳妥的写法是把打开与使用分开：先构造，再判断，再进入读取循环。析构函数不会报告关闭失败；对写入型文件，重要数据应在 close 后检查流状态，或显式 flush 并检查。",
      },
      {
        type: "code",
        title: "打开、逐行读取与错误检查",
        code: `std::ifstream in(path);
if (!in) {
    std::cerr << "open failed: " << path << '\\n';
    return 1;
}

std::string line;
while (std::getline(in, line)) {
    // 处理一行
}
if (!in.eof()) {
    // 读到一半失败，而不是正常到达末尾
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "文本模式与二进制模式",
        text: "Windows 上文本模式会把 \\r\\n 转换成 \\n，二进制模式不会。跨平台读写结构化数据、图片或网络包时必须用 std::ios::binary，否则字节数会对不上。",
      },
      {
        type: "h",
        text: "读取循环要围绕状态设计",
      },
      {
        type: "p",
        text: "while (!in.eof()) 是错误写法：eofbit 只有在一次读取碰到文件末尾后才置位，循环体可能多执行一次。正确写法是 while (getline(in, line)) 或 while (in >> token)，把读取表达式本身作为条件。二进制读取用 in.read(buffer, n) 后跟 in.gcount() 判断实际读到的字节数，短读是正常现象，尤其在管道和 socket 上。读到 EOF 后若要 seekg 回到前面，必须先 clear() 清掉 eofbit，否则后续读取仍然失败。",
      },
    ],
    deepDive: [
      { type: "h", text: "流状态机与 seek 的配合" },
      {
        type: "p",
        text: "流内部用 goodbit、eofbit、failbit、badbit 记录状态。格式化解析失败通常置 failbit，底层 I/O 错误置 badbit，读到末尾置 eofbit。fail() 在 failbit 或 badbit 时都为真，bad() 只反映严重错误。clear() 清空所有状态位，clear(std::ios::eofbit) 则只保留指定位。tellg 在失败时返回 -1，不能直接当偏移用；大文件要用 std::streamoff，32 位实现上 tellg 可能溢出。",
      },
      {
        type: "code",
        title: "二进制短读与重新定位",
        code: `struct Header {
    std::uint32_t magic;
    std::uint32_t version;
};

Header header{};
in.read(reinterpret_cast<char*>(&header), sizeof header);
if (in.gcount() != static_cast<std::streamsize>(sizeof header)) {
    // 短读：文件比一个头部还小
}

in.clear();                    // 清掉 eofbit / failbit
in.seekg(0, std::ios::beg);    // 回到开头`,
      },
      {
        type: "table",
        headers: ["状态位", "触发条件", "恢复方式"],
        rows: [
          ["eofbit", "读到文件末尾", "clear() 后可重新定位"],
          ["failbit", "格式错误、打开失败", "clear() 并修正输入"],
          ["badbit", "底层 I/O 错误", "通常无法恢复"],
          ["goodbit", "一切正常", "无需处理"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要对文本文件做结构体读写",
        text: "结构体布局受填充、对齐与端序影响，跨编译器或跨平台直接 read/write 会得到不可移植的文件。需要稳定格式时逐字段序列化，或使用明确的二进制协议。",
      },
    ],
    quiz: [
      {
        q: "std::ifstream 打开一个不存在的文件，默认行为是？",
        options: [
          "抛出 std::runtime_error",
          "直接终止程序",
          "打开失败，流进入 fail 状态，is_open() 返回 false",
          "自动创建一个空文件",
        ],
        answer: 2,
        explanation:
          "文件流默认不抛异常，open 失败只设置 failbit。必须检查 is_open() 或流本身；只有设置了 exceptions 掩码才会抛异常。",
      },
      {
        q: "读到 EOF 后想重新从文件开头读取，必须先做什么？",
        options: [
          "重新构造 ifstream",
          "调用 clear() 清除状态位",
          "调用 seekg 会自动清除状态",
          "什么都不用做",
        ],
        answer: 1,
        explanation:
          "eofbit 置位后，后续读取会直接失败，seekg 本身不会清状态。必须先 clear()，再 seekg(0, std::ios::beg)。",
      },
    ],
    interview: [
      {
        q: "为什么 while (!in.eof()) 是错误的读取循环？",
        a: "eofbit 只在一次读操作碰到文件末尾后才置位，所以循环体会在最后多跑一次，且那次读取的内容可能还是上一次的旧值。把 getline 或 >> 放进循环条件，读取失败时循环自然结束，才是正确写法。",
      },
      {
        q: "文本模式和二进制模式的区别是什么？",
        a: "文本模式可能做换行转换和字符集处理，二进制模式按字节原样读写。结构化数据、图片、网络包必须用 binary，否则字节数和内容都可能变化；文本日志用文本模式更方便。",
      },
    ],
    exercise: {
      title: "日志分诊器",
      brief:
        "把标准输入当作一个日志文件，逐行读取并统计各级别条数，同时记录第一条 ERROR 的内容。模拟真实文件流的状态处理。",
      requirements: [
        "用 std::getline 从 stdin 逐行读取，遇到 EOF 停止，跳过空行",
        "每行按第一个空格拆成 level 与 message，message 可以含空格或为空",
        "只识别 INFO、WARN、ERROR，其余 level 计入 OTHER，大小写敏感",
        "依次输出 records、INFO、WARN、ERROR、OTHER 五行统计",
        "输出 first_error: <message>；没有 ERROR 时输出 none，消息为空时输出 (empty)",
      ],
      starter: `#include <iostream>
#include <map>
#include <string>

int main() {
    std::map<std::string, int> counts;
    int records = 0;
    std::string firstError;
    bool hasError = false;

    std::string line;
    while (std::getline(std::cin, line)) {
        // TODO: 去掉行尾 \\r，跳过空行，按第一个空格拆分 level 与 message

        // TODO: 统计级别，并记录第一条 ERROR 的 message
    }

    // TODO: 输出统计与 first_error

    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <string>

int main() {
    std::map<std::string, int> counts;
    int records = 0;
    std::string firstError;
    bool hasError = false;

    std::string line;
    while (std::getline(std::cin, line)) {
        if (!line.empty() && line.back() == '\\r') {
            line.pop_back();
        }
        if (line.empty()) continue;
        ++records;

        const std::size_t space = line.find(' ');
        const std::string level = line.substr(0, space);
        const std::string message =
            space == std::string::npos ? std::string() : line.substr(space + 1);

        if (level == "INFO" || level == "WARN" || level == "ERROR") {
            ++counts[level];
        } else {
            ++counts["OTHER"];
        }

        if (level == "ERROR" && !hasError) {
            hasError = true;
            firstError = message;
        }
    }

    std::cout << "records: " << records << '\\n';
    std::cout << "INFO: " << counts["INFO"] << '\\n';
    std::cout << "WARN: " << counts["WARN"] << '\\n';
    std::cout << "ERROR: " << counts["ERROR"] << '\\n';
    std::cout << "OTHER: " << counts["OTHER"] << '\\n';

    std::cout << "first_error: ";
    if (!hasError) {
        std::cout << "none\\n";
    } else if (firstError.empty()) {
        std::cout << "(empty)\\n";
    } else {
        std::cout << firstError << '\\n';
    }
    return 0;
}`,
      hint: "先处理行尾 \\r 与空行，再用 find(' ') 切分。find 返回 npos 表示整行只有 level。统计用 map 可以省去四个计数器，最后按固定顺序输出。",
      success: "你已把「逐行读取 + 状态判断 + 错误恢复」走通，这套结构换成 ifstream 就能直接处理真实文件。下一步，让输出对齐且精度可控。",
      tests: [
        {
          name: "三种级别各一条",
          stdin: "INFO boot\nWARN slow\nERROR disk full\n",
          expected:
            "records: 3\nINFO: 1\nWARN: 1\nERROR: 1\nOTHER: 0\nfirst_error: disk full\n",
        },
        {
          name: "空消息与空行",
          stdin: "ERROR\nINFO ok\n\nERROR net down\nWARN x\n",
          expected:
            "records: 4\nINFO: 1\nWARN: 1\nERROR: 2\nOTHER: 0\nfirst_error: (empty)\n",
        },
        {
          name: "未知级别",
          stdin: "DEBUG cache\nERROR bad checksum\nWARN retry\n",
          expected:
            "records: 3\nINFO: 0\nWARN: 1\nERROR: 1\nOTHER: 1\nfirst_error: bad checksum\n",
        },
      ],
    },
  },
  {
    id: "formatting",
    trackId: "core",
    order: 0,
    chapter: "C10 / 格式化输出",
    title: "格式化输出：宽度、精度与进制",
    subtitle: "让数字对得齐，也让舍入和进制符合预期。",
    difficulty: 2,
    minutes: 30,
    tags: ["iomanip", "setw", "setprecision", "hex", "locale"],
    objectives: [
      "用 setw、setfill、left、right 控制列宽与对齐",
      "区分 fixed、scientific 与默认格式下精度的含义",
      "正确输出十六进制、布尔值与填充字符",
      "认识 locale 与浮点格式化的边界",
    ],
    concepts: [
      {
        type: "p",
        text: "iostream 的格式化选项是流上的一组粘性状态：一旦设置 fixed 或 hex，后续所有输出都受影响，直到被改回。唯一的例外是 setw，它只作用于下一次输出，而且不会截断过长的内容。把这两类行为分清，才能写出稳定的表格；否则会在无关的行上看到多余的补零或小数位。",
      },
      {
        type: "table",
        headers: ["操作符", "作用", "是否粘性"],
        rows: [
          ["setw(n)", "下一次输出的最小宽度", "否"],
          ["setfill(c)", "设置填充字符", "是"],
          ["left / right / internal", "左对齐、右对齐、符号内部填充", "是"],
          ["fixed / scientific", "定点或科学计数法", "是"],
          ["setprecision(n)", "精度，含义随格式变化", "是"],
          ["hex / dec / oct", "整数进制", "是"],
        ],
      },
      {
        type: "h",
        text: "setw 只影响下一次输出",
      },
      {
        type: "p",
        text: "std::setw(8) 设置的是下一次格式化输出的最小宽度，不够就补空格，超出则原样输出、不会截断。它必须紧挨着要控制的那一项，写在循环外只对第一次生效。std::left 与 std::right 控制填充加在哪一侧，std::internal 把符号和数值分开填充，适合对齐正负数。setfill 会一直生效，改完记得复位，否则后面的空格全变成你设置的字符。",
      },
      {
        type: "code",
        title: "两列表格的对齐",
        code: `std::cout << std::left << std::setw(10) << "name"
          << std::right << std::setw(6) << "score" << '\\n';

for (const auto& row : rows) {
    std::cout << std::left << std::setw(10) << row.name
              << std::right << std::setw(6) << row.score << '\\n';
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "精度在不同格式下含义不同",
        text: "默认格式下 setprecision(3) 表示 3 位有效数字，1.2345 输出 1.23；加上 fixed 后表示小数点后 3 位，输出 1.234。scientific 同样按小数位解释。切换格式后要重新确认精度。",
      },
      {
        type: "h",
        text: "进制、布尔与舍入",
      },
      {
        type: "p",
        text: "std::hex 让整数以十六进制输出，配合 std::showbase 加 0x、std::uppercase 用大写字母；负数按无符号补码形式输出，看到 ffffffff 不要惊讶。std::boolalpha 把 bool 输出成 true/false。浮点数的舍入基于二进制近似值：0.1 + 0.2 不等于 0.3，2.675 可能打印成 2.67。涉及金额时用整数分或定点类型，不要用 double 累加。std::format 提供 Python 风格的格式串和编译期检查，但需要编译器与标准库支持，工程里也常用 fmt 库。",
      },
    ],
    deepDive: [
      { type: "h", text: "locale、千分位与可移植性" },
      {
        type: "p",
        text: "imbue 可以给流设置 locale，从而影响小数点符号、千分位分隔符和货币格式。默认的 classic locale 使用点号小数点，不受环境变量影响；只有显式 imbue(std::locale(\"\")) 才会读取用户环境。服务端程序不应依赖用户 locale，否则同一份数据在不同机器上会输出不同格式。需要固定格式时坚持 classic locale，或使用 std::format 的明确格式串。",
      },
      {
        type: "code",
        title: "固定格式与整数分",
        code: `std::cout.imbue(std::locale::classic());
std::cout << std::fixed << std::setprecision(2) << 1234.5 << '\\n';
// 1234.50

long long cents = 12345;
std::cout << cents / 100 << '.'
          << std::setw(2) << std::setfill('0') << cents % 100
          << std::setfill(' ') << '\\n';
// 123.45`,
      },
      {
        type: "table",
        headers: ["目标", "推荐写法", "备注"],
        rows: [
          ["固定两位小数", "fixed + setprecision(2)", "只影响浮点输出"],
          ["宽度对齐", "setw + left/right", "每次输出都要重写 setw"],
          ["十六进制", "hex + showbase", "负数按补码形式输出"],
          ["千分位", "locale 或 format", "注意 locale 的线程安全"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先想清楚格式契约",
        text: "输出是接口的一部分。测试里应该固定宽度、精度和分隔符，避免依赖默认精度 6 或平台 locale；一旦格式变化，调用方解析就会失败。",
      },
    ],
    quiz: [
      {
        q: "默认格式下 std::setprecision(3) 对 1.2345 的输出是？",
        options: ["1.234", "1.23", "1.2", "1.2345"],
        answer: 1,
        explanation:
          "默认格式的精度表示有效数字位数，1.2345 保留 3 位有效数字得到 1.23。只有加上 fixed 后，精度才表示小数点后的位数。",
      },
      {
        q: "std::setw(8) 的作用范围是？",
        options: [
          "后续所有输出",
          "仅下一次输出",
          "仅当前这一行",
          "整个流的生命周期",
        ],
        answer: 1,
        explanation:
          "setw 是唯一不粘的常用操纵符，只影响紧接着的那一次格式化输出，因此循环里每次都要重新写。",
      },
    ],
    interview: [
      {
        q: "fixed 与默认格式下，setprecision 的含义有什么不同？",
        a: "默认格式下精度是有效数字位数，适合科学计算和不确定量级的数值；fixed 下精度是小数点后的位数，适合金额、报表和固定协议。scientific 与 fixed 一样按小数位解释，但使用指数形式。",
      },
      {
        q: "为什么金额不应该用 double 累加？",
        a: "double 用二进制近似表示十进制小数，0.1 无法精确存储，累加会积累误差，格式化时还可能出现 2.675 打印成 2.67 这类意外。金额应以最小货币单位的整数（如分）保存，或使用定点/十进制类型。",
      },
    ],
    exercise: {
      title: "对齐的成绩单",
      brief:
        "读取若干条姓名、分数与权重，输出一张列宽固定的成绩单，并给出总分与平均分。所有列都必须严格对齐。",
      requirements: [
        "读取 n，随后 n 行，每行 name score weight，name 不含空格",
        "表头为 name、score、weight 三列，name 左对齐宽 10，两个数字列右对齐宽 5 与 8",
        "每条记录输出一行，weight 固定两位小数",
        "输出 total 行，score 为总和，weight 为总和（两位小数）",
        "输出 avg 行，score 与 weight 的平均值都固定两位小数",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct Row {
    std::string name;
    int score = 0;
    double weight = 0.0;
};

int main() {
    int n = 0;
    std::cin >> n;

    std::vector<Row> rows;
    int totalScore = 0;
    double totalWeight = 0.0;
    for (int i = 0; i < n; ++i) {
        Row row;
        std::cin >> row.name >> row.score >> row.weight;
        totalScore += row.score;
        totalWeight += row.weight;
        rows.push_back(row);
    }

    // TODO: 输出表头、每条记录、total 与 avg 四部分

    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct Row {
    std::string name;
    int score = 0;
    double weight = 0.0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Row> rows;
    rows.reserve(n);
    int totalScore = 0;
    double totalWeight = 0.0;
    for (int i = 0; i < n; ++i) {
        Row row;
        std::cin >> row.name >> row.score >> row.weight;
        totalScore += row.score;
        totalWeight += row.weight;
        rows.push_back(row);
    }

    std::cout << std::left << std::setw(10) << "name"
              << std::right << std::setw(5) << "score"
              << std::setw(8) << "weight" << '\\n';

    for (const Row& row : rows) {
        std::cout << std::left << std::setw(10) << row.name
                  << std::right << std::setw(5) << row.score
                  << std::setw(8) << std::fixed << std::setprecision(2)
                  << row.weight << '\\n';
    }

    std::cout << std::left << std::setw(10) << "total"
              << std::right << std::setw(5) << totalScore
              << std::setw(8) << std::fixed << std::setprecision(2)
              << totalWeight << '\\n';

    const double averageScore =
        n == 0 ? 0.0 : static_cast<double>(totalScore) / n;
    const double averageWeight = n == 0 ? 0.0 : totalWeight / n;

    std::cout << std::left << std::setw(10) << "avg"
              << std::right << std::setw(5) << std::fixed
              << std::setprecision(2) << averageScore
              << std::setw(8) << averageWeight << '\\n';
    return 0;
}`,
      hint: "每一行都要先 left + setw(10) 写名字，再 right + setw(5) 写分数、setw(8) 写权重。fixed 与 setprecision 是粘性的，写一次就会一直生效；setw 每次都要重新给。",
      success: "你已能精确控制列宽、对齐与小数位，输出从此可以被机器稳定解析。下一步，用断言与日志让失败留下证据。",
      tests: [
        {
          name: "三行成绩",
          stdin: "3\nada 90 61.5\nlin 100 72.25\nbo 75 80\n",
          expected:
            "name      score  weight\nada          90   61.50\nlin         100   72.25\nbo           75   80.00\ntotal       265  213.75\navg       88.33   71.25\n",
        },
        {
          name: "单条零分",
          stdin: "1\nzed 0 0\n",
          expected:
            "name      score  weight\nzed           0    0.00\ntotal         0    0.00\navg        0.00    0.00\n",
        },
        {
          name: "平均值恰好一半",
          stdin: "2\nk 88 3.5\nm 91 4.5\n",
          expected:
            "name      score  weight\nk            88    3.50\nm            91    4.50\ntotal       179    8.00\navg       89.50    4.00\n",
        },
      ],
    },
  },
  {
    id: "assert-logging",
    trackId: "core",
    order: 0,
    chapter: "C11 / 断言与日志",
    title: "断言与日志：让失败留下证据",
    subtitle: "assert 抓程序 bug，日志解释运行现场。",
    difficulty: 3,
    minutes: 30,
    tags: ["assert", "static_assert", "logging", "source_location", "NDEBUG"],
    objectives: [
      "区分 assert、static_assert 与运行期错误处理",
      "用断言表达前置条件与内部不变量",
      "设计带级别和上下文的日志格式",
      "用 std::source_location 替代 __FILE__ 宏",
    ],
    concepts: [
      {
        type: "p",
        text: "程序出错时，最贵的是「不知道发生了什么」。断言与日志解决两个不同问题：断言声明「这里不可能发生」，一旦违反就是程序 bug；日志记录「实际发生了什么」，用于事后还原现场。把两者混用，要么在 release 里丢掉检查，要么在生产环境刷出无法阅读的噪声。",
      },
      {
        type: "table",
        headers: ["手段", "检查时机", "release 行为", "适用场景"],
        rows: [
          ["assert", "运行期", "被 NDEBUG 移除", "内部不变量、前置条件"],
          ["static_assert", "编译期", "始终生效", "类型、常量与平台约束"],
          ["日志", "运行期", "按级别保留", "外部输入、状态变化"],
          ["异常 / 返回码", "运行期", "保留", "可恢复错误"],
        ],
      },
      {
        type: "h",
        text: "assert 是开发期契约",
      },
      {
        type: "p",
        text: "assert(cond) 在条件为假时打印表达式、文件与行号并终止程序；定义 NDEBUG 后整个表达式被预处理掉，条件里的副作用也随之消失。因此断言只能读取状态，不能写 ++i，不能调用有副作用的函数，更不能用来校验用户输入。用户输入、文件内容、网络数据都属于外部条件，应该返回错误码、抛异常或走 optional。static_assert 在编译期求值，适合检查 sizeof、类型特征和对齐要求，不产生运行时代价。",
      },
      {
        type: "code",
        title: "前置条件与编译期约束",
        code: `#include <cassert>
#include <cstddef>

int at(const std::vector<int>& values, std::size_t index) {
    assert(index < values.size() && "index out of range");
    return values[index];
}

static_assert(sizeof(void*) == 8, "only 64-bit builds are supported");`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "断言里的副作用会消失",
        text: "assert(++i < n) 在 release 构建里连 ++i 都不执行，逻辑随之改变。断言只应读取状态；需要保留的检查请写成普通 if 加日志或返回错误。",
      },
      {
        type: "h",
        text: "日志要有级别、上下文和稳定格式",
      },
      {
        type: "p",
        text: "一条可用的日志至少包含级别、时间、位置和可检索的上下文。级别用于过滤：DEBUG 只在开发环境打开，INFO 记录关键状态，WARN 表示可恢复的异常，ERROR 表示需要人工介入。格式上优先用 key=value 而不是拼自然语言，方便 grep 和解析；同时避免打印密码、token 与完整用户数据。高频路径要限流，否则日志本身会成为故障源。C++20 的 std::source_location 可以在默认参数里捕获文件名、行号和函数名，比 __FILE__ 宏更类型安全。",
      },
    ],
    deepDive: [
      { type: "h", text: "source_location 与自定义 CHECK" },
      {
        type: "p",
        text: "std::source_location::current() 作为默认参数时，捕获的是调用点而不是函数定义处，这让日志函数可以自动拿到调用位置。它不能替代字符串化：要把条件表达式原样打印出来，仍然需要宏把 #cond 传进去。一个常见的组合是宏负责捕获表达式文本，函数负责格式化与输出。发布构建里 CHECK 通常保留，assert 则消失，这正是两者定位不同的体现。",
      },
      {
        type: "code",
        title: "一个最小的 CHECK",
        code: `void logAt(std::string_view level, std::string_view message,
           const std::source_location& loc = std::source_location::current()) {
    std::cerr << '[' << level << "] " << loc.file_name()
              << ':' << loc.line() << ' ' << message << '\\n';
}

#define CHECK(cond) \\
    do { if (!(cond)) logAt("ERROR", #cond); } while (false)`,
      },
      {
        type: "table",
        headers: ["方案", "失败时", "是否可恢复", "发布构建"],
        rows: [
          ["assert", "终止程序", "否", "被移除"],
          ["CHECK", "记录并继续", "是", "保留"],
          ["异常", "栈展开", "视调用方而定", "保留"],
          ["返回码", "调用方处理", "是", "保留"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "日志不是断言的替代品",
        text: "断言失败说明代码写错了，应该修代码；日志只能帮你定位，不能把 bug 变成正常流程。反过来，也不要对可预期的输入错误使用 assert，那会让服务直接退出。",
      },
    ],
    quiz: [
      {
        q: "定义 NDEBUG 后，assert(++i < n) 会发生什么？",
        options: [
          "断言仍然执行，只是不打印",
          "整个表达式被移除，++i 不会执行",
          "编译错误",
          "运行时抛出异常",
        ],
        answer: 1,
        explanation:
          "NDEBUG 下 assert 被预处理为无操作，参数表达式完全消失，副作用也不会发生。这正是断言里不能写副作用的原因。",
      },
      {
        q: "static_assert 与 assert 的关键区别是？",
        options: [
          "static_assert 在编译期检查，assert 在运行期检查",
          "static_assert 只能用于整数",
          "assert 在 release 构建中也一定保留",
          "两者完全等价，只是名字不同",
        ],
        answer: 0,
        explanation:
          "static_assert 在编译期求值，条件必须是常量表达式，失败直接编译报错；assert 在运行期检查，且会被 NDEBUG 移除。",
      },
    ],
    interview: [
      {
        q: "生产环境应该保留 assert 吗？",
        a: "通常不保留。assert 的定位是开发期捕获程序 bug，发布构建定义 NDEBUG 后会整体移除。如果某个不变量在生产环境也必须检查，就把它写成显式的 CHECK 或错误返回，并配套日志与告警，而不是依赖 assert。",
      },
      {
        q: "日志里应该记录什么，不应该记录什么？",
        a: "应记录级别、时间、源码位置、请求或会话标识，以及可检索的 key=value 上下文。不应记录密码、token、完整身份证件或用户隐私数据；高频路径要限流或采样，避免日志本身拖垮服务或撑爆磁盘。",
      },
    ],
    exercise: {
      title: "记录校验器",
      brief:
        "读取若干条 id 与分数，按固定顺序校验并输出所有问题记录。用「检查函数 + 问题列表」模拟断言与日志的分工。",
      requirements: [
        "读取 n，随后 n 行，每行两个整数 id 与 score",
        "校验顺序为：id 必须大于 0，score 必须在 0 到 100 之间，id 不得重复",
        "每条记录最多报告一个问题，按输入顺序输出 record <行号>: <reason>",
        "reason 只能是 bad-id、bad-score、duplicate-id，行号从 1 开始",
        "最后输出 records: n、problems: k、status: ok 或 status: rejected",
      ],
      starter: `#include <iostream>
#include <set>
#include <string>
#include <vector>

bool validate(int id, long long score, std::set<int>& seen,
              std::string& reason) {
    // TODO: 按 bad-id、bad-score、duplicate-id 的顺序检查
    return true;
}

int main() {
    int n = 0;
    std::cin >> n;

    std::set<int> seen;
    std::vector<std::string> problems;

    for (int i = 1; i <= n; ++i) {
        int id = 0;
        long long score = 0;
        std::cin >> id >> score;

        std::string reason;
        if (!validate(id, score, seen, reason)) {
            // TODO: 记录 "record <i>: <reason>"
        }
    }

    // TODO: 输出 records、problems 与 status

    return 0;
}`,
      solution: `#include <iostream>
#include <set>
#include <string>
#include <vector>

bool validate(int id, long long score, std::set<int>& seen,
              std::string& reason) {
    if (id <= 0) {
        reason = "bad-id";
        return false;
    }
    if (score < 0 || score > 100) {
        reason = "bad-score";
        return false;
    }
    if (!seen.insert(id).second) {
        reason = "duplicate-id";
        return false;
    }
    return true;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::set<int> seen;
    std::vector<std::string> problems;

    for (int i = 1; i <= n; ++i) {
        int id = 0;
        long long score = 0;
        std::cin >> id >> score;

        std::string reason;
        if (!validate(id, score, seen, reason)) {
            problems.push_back("record " + std::to_string(i) + ": " + reason);
        }
    }

    std::cout << "records: " << n << '\\n';
    for (const std::string& problem : problems) {
        std::cout << problem << '\\n';
    }
    std::cout << "problems: " << problems.size() << '\\n';
    std::cout << "status: " << (problems.empty() ? "ok" : "rejected") << '\\n';
    return 0;
}`,
      hint: "validate 先用 if 依次返回三种失败原因，成功时才把 id 插入 seen。主循环只负责收集带行号的问题字符串，最后统一输出，顺序天然与输入一致。",
      success: "你把「检查」与「报告」拆成了两步：检查函数只判断，主流程负责记录。下一步，看构建系统如何组织这些源文件。",
      tests: [
        {
          name: "全部合法",
          stdin: "3\n1 90\n2 85\n3 100\n",
          expected: "records: 3\nproblems: 0\nstatus: ok\n",
        },
        {
          name: "三种问题各一条",
          stdin: "5\n1 90\n-2 50\n2 120\n1 70\n4 0\n",
          expected:
            "records: 5\nrecord 2: bad-id\nrecord 3: bad-score\nrecord 4: duplicate-id\nproblems: 3\nstatus: rejected\n",
        },
        {
          name: "空输入",
          stdin: "0\n",
          expected: "records: 0\nproblems: 0\nstatus: ok\n",
        },
      ],
    },
  },
  {
    id: "cmake-basics",
    trackId: "core",
    order: 0,
    chapter: "C12 / 构建系统",
    title: "CMake 的最小可用模型",
    subtitle: "target 是现代 CMake 的中心，目录不是。",
    difficulty: 3,
    minutes: 36,
    tags: ["cmake", "target", "link", "presets", "toolchain"],
    objectives: [
      "说清 configure、generate、build 三个阶段",
      "用 target_* 命令表达依赖与使用要求",
      "区分 PUBLIC、PRIVATE、INTERFACE 的传播范围",
      "读懂 CMakePresets 与 toolchain 文件的职责",
    ],
    concepts: [
      {
        type: "p",
        text: "CMake 不是编译器，而是构建系统生成器。它读取 CMakeLists.txt，先做 configure 求值变量与依赖，再 generate 出 Ninja 或 Makefile，最后由构建工具真正编译链接。三个阶段分开，解释了很多现象：改 CMakeLists 需要重新 configure，改源码只需要 build；构建目录里的 CMakeCache.txt 保存了上次的编译器与选项，换工具链必须换目录。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "configure", text: "读取脚本，检测编译器与依赖，写缓存" },
          { key: "02", title: "generate", text: "生成 build.ninja 或 Makefile" },
          { key: "03", title: "build", text: "按依赖图增量编译与链接" },
          { key: "04", title: "test / install", text: "运行测试，安装产物与头文件" },
        ],
      },
      {
        type: "h",
        text: "一切围绕 target",
      },
      {
        type: "p",
        text: "现代 CMake 的核心是 target：add_executable 或 add_library 定义一个目标，target_sources 加源文件，target_include_directories 加头文件路径，target_link_libraries 连依赖，target_compile_features 声明语言特性。target_* 命令把「使用要求」挂在目标上，而不是污染全局。PUBLIC 表示自己用也给下游用，PRIVATE 表示只自己用，INTERFACE 表示自己不用但下游要用，头文件库的 include 路径就是典型的 INTERFACE。",
      },
      {
        type: "table",
        headers: ["关键字", "当前目标使用", "下游目标继承", "典型场景"],
        rows: [
          ["PUBLIC", "是", "是", "公共头文件目录、语言标准"],
          ["PRIVATE", "是", "否", "内部实现依赖"],
          ["INTERFACE", "否", "是", "header-only 库的使用要求"],
        ],
      },
      {
        type: "code",
        title: "一个可执行文件与一个库",
        language: "cmake",
        code: `add_library(core STATIC src/core.cpp)
target_include_directories(core PUBLIC include)
target_compile_features(core PUBLIC cxx_std_20)

add_executable(app src/main.cpp)
target_link_libraries(app PRIVATE core)`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用全局命令",
        text: "include_directories、link_directories、add_definitions 会影响目录下所有目标，依赖关系变得不可追踪。用 target_include_directories 与 target_link_libraries，让每个 target 自己声明需要什么。",
      },
      {
        type: "p",
        text: "构建类型与预设同样重要。CMAKE_BUILD_TYPE 只在单配置生成器（Makefile、Ninja）里生效，Debug 关闭优化并带调试信息，Release 打开优化；多配置生成器用 --config 选择。out-of-source 构建把产物放在独立目录，避免污染源码树。CMakePresets.json 把生成器、构建目录、缓存变量和工具链固化下来，CI 与本地共用同一份预设。交叉编译时，toolchain 文件负责指定目标系统、编译器与 sysroot，不应写进业务 CMakeLists。",
      },
    ],
    deepDive: [
      { type: "h", text: "传递依赖与链接接口" },
      {
        type: "p",
        text: "target_link_libraries(app PRIVATE core) 不只是把 core 加到链接行，它还把 core 的 INTERFACE 使用要求传给 app：include 目录、编译定义、语言标准都会沿依赖图传播。静态库的 PRIVATE 依赖不会出现在下游的编译参数里，但链接时仍然需要，CMake 用 LINK_ONLY 生成器表达式处理这一点。头文件库用 INTERFACE 目标，安装时导出头文件。依赖环会在 generate 阶段报错，不要用 link_libraries 绕过。",
      },
      {
        type: "code",
        title: "INTERFACE 目标与传递依赖",
        language: "cmake",
        code: `add_library(header_only INTERFACE)
target_include_directories(header_only INTERFACE include)

add_library(core STATIC src/core.cpp)
target_link_libraries(core PUBLIC header_only)

add_executable(app src/main.cpp)
target_link_libraries(app PRIVATE core)`,
      },
      {
        type: "table",
        headers: ["命令", "作用域", "常见错误"],
        rows: [
          ["target_include_directories", "单个目标", "该 PUBLIC 却写成 PRIVATE，下游找不到头文件"],
          ["target_link_libraries", "单个目标", "漏写 PUBLIC/PRIVATE，依赖语义含糊"],
          ["include_directories", "目录及子目录", "依赖不可追踪，目标之间互相污染"],
          ["add_compile_options", "目录及子目录", "把告警或宏推给所有目标"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 preset 固化工具链",
        text: "把编译器、标准、构建类型和告警选项写进 CMakePresets.json，CI 与本地共用；换工具链时新建 preset，而不是在命令行里堆 -D。构建目录与 preset 一一对应，缓存才不会互相污染。",
      },
    ],
    quiz: [
      {
        q: "target_link_libraries(app PRIVATE core) 中，core 的 PUBLIC include 目录会传给 app 吗？",
        options: [
          "不会，PRIVATE 会切断所有传递",
          "会，PUBLIC 的使用要求对下游可见",
          "只有 STATIC 库才会传递",
          "只有 app 也是库时才会传递",
        ],
        answer: 1,
        explanation:
          "PRIVATE 修饰的是 app 对 core 的依赖是否继续向下游传播，不影响 core 自身 PUBLIC 使用要求对 app 生效。app 会继承 core 的 PUBLIC include 目录与编译特性。",
      },
      {
        q: "修改 CMakeLists.txt 后直接执行构建，通常会发生什么？",
        options: [
          "必须先手动删除 CMakeCache.txt",
          "构建工具检测到变化，自动重新 configure 再增量构建",
          "只会重新链接，不会重新编译",
          "CMake 会报错并要求手动 configure",
        ],
        answer: 1,
        explanation:
          "CMake 生成的构建规则包含对 CMakeLists.txt 的依赖，构建时会自动重跑 configure 与 generate，然后继续增量构建。只有更换工具链或缓存损坏时才需要换目录或清缓存。",
      },
    ],
    interview: [
      {
        q: "PUBLIC、PRIVATE、INTERFACE 的区别是什么？",
        a: "PUBLIC 表示当前目标需要使用、下游也需要继承；PRIVATE 表示只有当前目标使用，不向下游传播；INTERFACE 表示当前目标不使用，但下游需要。头文件目录、编译定义和链接库都用这三个关键字描述使用要求，选错会导致下游缺头文件或链接失败。",
      },
      {
        q: "为什么推荐 out-of-source 构建与 CMakePresets？",
        a: "out-of-source 把生成的缓存和产物放在独立目录，源码树保持干净，也能为不同工具链保留多份缓存。CMakePresets 把生成器、构建目录、缓存变量和工具链写成可版本化的 JSON，本地与 CI 共用同一份配置，减少「我这里能编」的环境差异。",
      },
    ],
    exercise: {
      title: "target 依赖排序",
      brief:
        "用文本描述一个 CMake target 依赖图，输出合法的构建顺序；如果存在环，报告环上的 target。模拟 CMake 在 generate 阶段做的事。",
      requirements: [
        "读取 n，随后 n 行，每行形如 name: dep1 dep2，冒号后可以为空",
        "target 名唯一，依赖之间用空格分隔，依赖都已在本图中定义",
        "按依赖优先排序，每一步在入度为 0 的 target 中选字典序最小者",
        "无环时每个 target 输出一行 build <name>",
        "有环时只输出一行 cycle: <未处理的 target，按字典序空格分隔>",
      ],
      starter: `#include <iostream>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

int main() {
    int n = 0;
    std::cin >> n;

    std::map<std::string, std::vector<std::string>> children;
    std::map<std::string, int> indegree;

    std::string line;
    std::getline(std::cin, line);  // 吃掉 n 后面的换行

    for (int i = 0; i < n; ++i) {
        std::getline(std::cin, line);
        // TODO: 按冒号拆出 name 与依赖，填充 children 与 indegree
    }

    // TODO: Kahn 拓扑排序，用 std::set 保证字典序
    // TODO: 有环输出 cycle，否则输出 build 行

    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::map<std::string, std::vector<std::string>> children;
    std::map<std::string, int> indegree;

    std::string line;
    std::getline(std::cin, line);  // 吃掉 n 后面的换行

    for (int i = 0; i < n; ++i) {
        if (!std::getline(std::cin, line)) break;
        const std::size_t colon = line.find(':');
        if (colon == std::string::npos) continue;

        const std::string name = line.substr(0, colon);
        indegree.emplace(name, 0);

        std::istringstream deps(line.substr(colon + 1));
        std::string dep;
        while (deps >> dep) {
            children[dep].push_back(name);
            ++indegree[name];
        }
    }

    std::set<std::string> ready;
    for (const auto& [name, degree] : indegree) {
        if (degree == 0) ready.insert(name);
    }

    std::vector<std::string> order;
    while (!ready.empty()) {
        const std::string current = *ready.begin();
        ready.erase(ready.begin());
        order.push_back(current);

        for (const std::string& next : children[current]) {
            if (--indegree[next] == 0) ready.insert(next);
        }
    }

    if (order.size() != indegree.size()) {
        std::cout << "cycle:";
        for (const auto& [name, degree] : indegree) {
            if (degree > 0) std::cout << ' ' << name;
        }
        std::cout << '\\n';
        return 0;
    }

    for (const std::string& name : order) {
        std::cout << "build " << name << '\\n';
    }
    return 0;
}`,
      hint: "每读到一条 name: dep，就让 dep 的 children 里记录 name，并把 name 的入度加一。用 std::set 保存当前可构建的 target，每次取 begin() 就自然得到字典序最小者。",
      success: "你已经用拓扑排序复现了 CMake 的依赖解析。把同样的依赖思维用到真实工程，构建失败就不再是黑箱。",
      tests: [
        {
          name: "链式依赖",
          stdin: "3\napp: core\ncore: util\nutil:\n",
          expected: "build util\nbuild core\nbuild app\n",
        },
        {
          name: "菱形依赖",
          stdin: "4\nui: core\napp: ui net\nnet: core\ncore:\n",
          expected: "build core\nbuild net\nbuild ui\nbuild app\n",
        },
        {
          name: "三节点环",
          stdin: "3\na: b\nb: c\nc: a\n",
          expected: "cycle: a b c\n",
        },
      ],
    },
  },
];
