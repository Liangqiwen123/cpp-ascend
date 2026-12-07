// Native Lab · 综合挑战扩展包（二）A。
// 六课都归入 capstone 的「语言与算法挑战」模块，全部是纯 C++20 的 stdin/stdout 程序，
// 不依赖第三方库，输出完全确定，可直接交给 Native Lab 的 clang++ 编译器判定。

export const CAPSTONE_LAB_PLUS2_A_LESSONS = [
  {
    id: "capstone-trie",
    trackId: "capstone",
    chapter: "语言与算法挑战 / 字符串结构",
    title: "挑战：Trie 前缀树与词频查询",
    subtitle: "把公共前缀共享成一条路径，让插入、精确查询与前缀计数都只花 O(L)。",
    difficulty: 3,
    minutes: 30,
    tags: ["Trie", "前缀树", "字符串", "计数", "复杂度"],
    objectives: [
      "用固定大小的子节点数组实现 26 叉 Trie，并解释它与哈希表的取舍",
      "维护经过节点的计数，使前缀查询不必遍历整棵子树",
      "处理重复单词、删除不存在的词与空前缀等边界",
    ],
    concepts: [
      { type: "h", text: "前缀树：把公共前缀只存一次" },
      {
        type: "p",
        text: "Trie 是一棵以字符为边的树。根节点代表空串，从根走到某个节点所经过的字符序列，就是该节点代表的前缀；单词末尾对应的节点被打上终止标记。所有以同一前缀开头的单词共享这条路径，因此存 n 个单词的代价与它们的前缀重合度有关，而不是简单的 n 倍平均长度。",
      },
      {
        type: "code",
        title: "一个节点要存什么",
        code: `struct Node {
    std::array<int, 26> next;   // 子节点下标，-1 表示不存在
    int through = 0;            // 经过本节点的单词数
    int terminal = 0;           // 恰好在本节点结尾的单词数

    Node() { next.fill(-1); }
};`,
      },
      {
        type: "p",
        text: "子节点有三种常见表示。定长数组最快，按下标直接寻址，代价是每个节点固定 26 个槽位；哈希表只存实际存在的边，省内存但每次跳转都要计算哈希并可能缓存不命中；有序数组配合二分，介于两者之间，还能按字典序枚举子节点。本挑战的词表只含小写字母，定长数组最直接，也最容易把复杂度讲清楚。",
      },
      {
        type: "table",
        headers: ["操作", "做法", "时间复杂度"],
        rows: [
          ["插入", "沿字符逐层下降，缺失就新建节点，每个节点计数加一", "O(L)"],
          ["精确查询", "沿字符下降，检查终止标记", "O(L)"],
          ["前缀计数", "沿前缀下降，直接读取该节点的经过计数", "O(L)"],
          ["删除", "沿字符下降，逐层减少经过计数与终止计数", "O(L)"],
        ],
      },
      {
        type: "p",
        text: "前缀查询能做成 O(L)，关键就在经过计数。若只在每个节点记录以它为结尾的单词数，想知道有多少词以某前缀开头，就必须遍历整个子树，代价与结果规模成正比。维护经过计数后，插入时把路径上每个节点加一，删除时减一，查询时定位到前缀末尾直接读出数字，与子树大小无关。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "删除单词不等于删除节点",
        text: "一个节点可能被多个单词共享。删掉 apple 之后，app 这条路径仍可能被 apply 使用，贸然释放节点会让兄弟分支崩溃。稳妥做法是只减计数，计数归零的节点自然不再贡献结果；需要回收内存时再用引用计数或延迟清理，把结构维护与内存回收分开。",
      },
      {
        type: "p",
        text: "重复单词要求 Trie 支持多重集语义：终止计数可以大于一，插入同一个词两次就让终止计数变成二。若只需要集合语义，把终止标记改成布尔值即可，但删除就必须一次删干净。接口里写清语义，比在实现里猜调用方的意图可靠得多。",
      },
      {
        type: "p",
        text: "本挑战把所有字符限制在 a 到 z。真实工程里必须先做字符集归一：大小写折叠、Unicode 码点、UTF-8 多字节、甚至按字节建树。若输入出现越界字符，正确做法是拒绝并报错，而不是让下标越界写坏内存。",
      },
      {
        type: "code",
        title: "沿前缀下降",
        code: `int walk(const std::string& word) const {
    int node = 0;
    for (char ch : word) {
        const int child = nodes[node].next[ch - 'a'];
        if (child == -1) return -1;   // 前缀不存在
        node = child;
    }
    return node;
}`,
      },
      {
        type: "p",
        text: "Trie 的内存开销主要在节点数量与指针跳转。每个节点 26 个整数就是一百多字节，长词表很容易放大到几百 MB。压缩 Trie 把单链节点合并成一条边，双数组 Trie 用两个整数数组编码转移，ART 自适应地切换节点类型，都是为了在查询速度与内存之间找平衡。",
      },
      {
        type: "p",
        text: "同样的结构还能解决自动补全、拼写检查、IP 路由最长前缀匹配和词频统计。它们的共同点是查询按字符或比特逐位推进，且需要共享前缀；一旦查询模式变成任意子串，后缀树或后缀自动机才是更合适的工具。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：前缀计数为什么不用子树求和" },
      {
        type: "p",
        text: "子树求和当然正确，但每次查询都要访问该前缀下的所有节点，最坏情况是所有单词都共享同一个前缀，单次查询退化成 O(总字符数)。经过计数把这项工作前移到插入与删除：每次写操作多花 O(L)，换来读操作的 O(L) 上界，属于典型的读写权衡。若词表几乎不变、查询极多，这个交换非常划算。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先用规模决定结构",
        text: "几千个单词、几十万次查询，定长数组加经过计数足够快；上百万词条再考虑压缩或双数组。不要因为 Trie 听起来高级就跳过测量：哈希表加一次全量前缀扫描在小数据上往往更简单，也更容易维护。",
      },
    ],
    exercise: {
      title: "Trie 的插入、删除与计数",
      brief:
        "先读入 n 个单词建树，再执行 m 条操作。I 插入、D 删除一个副本、C 统计以某前缀开头的单词数、E 判断单词是否存在。",
      requirements: [
        "第一行读 n，随后 n 个只含小写字母的单词，插入时按多重集计数",
        "读入 m，随后 m 行操作，每行是操作符与一个单词或前缀",
        "I 输出插入后该单词的副本数；D 在不存在时输出 missing",
        "C 输出以该前缀开头的单词总数；E 输出 yes 或 no",
        "所有输出保持操作输入顺序，格式与示例一致",
      ],
      starter: `#include <array>
#include <iostream>
#include <string>
#include <vector>

struct Node {
    std::array<int, 26> next{};
    int through = 0;
    int terminal = 0;

    Node() { next.fill(-1); }
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    std::cin >> n;
    std::vector<Node> nodes(1);
    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        // TODO: 插入 word，同时维护路径上的 through 与末尾的 terminal
    }

    int m = 0;
    std::cin >> m;
    for (int i = 0; i < m; ++i) {
        char op = ' ';
        std::string word;
        std::cin >> op >> word;
        // TODO: 按 op 处理 I / D / C / E
    }
    return 0;
}`,
      solution: `#include <array>
#include <iostream>
#include <string>
#include <vector>

struct Node {
    std::array<int, 26> next{};
    int through = 0;
    int terminal = 0;

    Node() { next.fill(-1); }
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Node> nodes;
    nodes.emplace_back();

    auto insertWord = [&nodes](const std::string& word) -> int {
        int node = 0;
        ++nodes[node].through;
        for (char ch : word) {
            const int index = ch - 'a';
            int child = nodes[node].next[index];
            if (child == -1) {
                child = static_cast<int>(nodes.size());
                nodes[node].next[index] = child;
                nodes.emplace_back();
            }
            node = child;
            ++nodes[node].through;
        }
        ++nodes[node].terminal;
        return node;
    };

    auto walk = [&nodes](const std::string& word) -> int {
        int node = 0;
        for (char ch : word) {
            const int child = nodes[node].next[ch - 'a'];
            if (child == -1) return -1;
            node = child;
        }
        return node;
    };

    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        insertWord(word);
    }

    int m = 0;
    if (!(std::cin >> m)) return 0;
    for (int i = 0; i < m; ++i) {
        char op = ' ';
        std::string word;
        std::cin >> op >> word;

        if (op == 'I') {
            const int node = insertWord(word);
            std::cout << "I " << word << ": " << nodes[node].terminal << '\\n';
        } else if (op == 'D') {
            const int node = walk(word);
            if (node == -1 || nodes[node].terminal == 0) {
                std::cout << "D " << word << ": missing\\n";
                continue;
            }
            --nodes[node].terminal;
            int current = 0;
            --nodes[current].through;
            for (char ch : word) {
                current = nodes[current].next[ch - 'a'];
                --nodes[current].through;
            }
            std::cout << "D " << word << ": " << nodes[node].terminal << '\\n';
        } else if (op == 'C') {
            const int node = walk(word);
            const int count = (node == -1) ? 0 : nodes[node].through;
            std::cout << "C " << word << ": " << count << '\\n';
        } else if (op == 'E') {
            const int node = walk(word);
            const bool found = (node != -1) && (nodes[node].terminal > 0);
            std::cout << "E " << word << ": " << (found ? "yes" : "no") << '\\n';
        }
    }
    return 0;
}`,
      hint: "插入时根节点也要计入 through。删除先用 walk 确认 terminal 大于零，再从根开始逐层减 through；节点本身不用释放，计数为零就不会再被前缀查询统计到。",
      success: "你已经用共享前缀把三类查询压到与词长成正比，也看清了计数维护的读写权衡。下一关把回溯收进记忆化表格。",
      tests: [
        {
          name: "基础前缀与精确查询",
          stdin: "3\napple app apt\n4\nC ap\nE app\nE ap\nC z\n",
          expected: "C ap: 3\nE app: yes\nE ap: no\nC z: 0\n",
        },
        {
          name: "重复副本与缺失删除",
          stdin: "2\naa aa\n5\nD aa\nD aa\nD aa\nE aa\nC a\n",
          expected: "D aa: 1\nD aa: 0\nD aa: missing\nE aa: no\nC a: 0\n",
        },
        {
          name: "共享前缀的计数",
          stdin: "4\na ab abc b\n4\nC a\nC ab\nC abc\nC abcd\n",
          expected: "C a: 3\nC ab: 2\nC abc: 1\nC abcd: 0\n",
        },
        {
          name: "综合：插入、删除与查询交错",
          stdin:
            "4\ncar card care dog\n8\nC ca\nI cars\nC car\nD card\nC car\nE cars\nE card\nC d\n",
          expected:
            "C ca: 3\nI cars: 1\nC car: 4\nD card: 0\nC car: 3\nE cars: yes\nE card: no\nC d: 1\n",
        },
        {
          name: "综合：多重集删空后重建",
          stdin:
            "3\nab ab abc\n9\nI ab\nD ab\nC ab\nD abc\nC ab\nD ab\nD ab\nC a\nE ab\n",
          expected:
            "I ab: 3\nD ab: 2\nC ab: 3\nD abc: 0\nC ab: 2\nD ab: 1\nD ab: 0\nC a: 0\nE ab: no\n",
        },
      ],
    },
    quiz: [
      {
        q: "前缀查询要在每个节点维护经过计数，主要目的是什么？",
        options: [
          "让插入操作变成 O(1)",
          "避免查询时遍历整棵子树，把前缀计数压到 O(L)",
          "让节点可以自动释放内存",
          "保证单词按字典序输出",
        ],
        answer: 1,
        explanation:
          "经过计数在写入时维护，读取时定位到前缀末尾就能直接拿到数量；若只存终止标记，就必须遍历子树求和，最坏情况与总字符数成正比。",
      },
      {
        q: "删除一个单词时，为什么通常不立即释放路径上的节点？",
        options: [
          "节点释放后无法再插入新词",
          "释放会改变其他单词的字符顺序",
          "节点可能被其他单词共享，释放会破坏兄弟分支",
          "C++ 不允许释放数组元素",
        ],
        answer: 2,
        explanation:
          "多个单词共享前缀路径，删掉一个词只应减少计数。等计数归零再回收，或交给引用计数与延迟清理，才能保证其他分支仍然可查。",
      },
    ],
    interview: [
      {
        q: "用 Trie 和用哈希表做前缀查询，差别在哪里？",
        a: "哈希表只能精确匹配，前缀查询要么枚举全部键逐个比较，要么额外维护有序结构。Trie 把前缀本身变成路径，查询代价只与前缀长度有关，还能按字典序枚举子树。代价是节点多、指针跳转多、缓存不友好；键集合小且查询以精确匹配为主时，哈希表通常更划算。",
      },
      {
        q: "Trie 的内存占用怎么优化？",
        a: "常见手段有：把定长子节点数组换成哈希表或有序数组；压缩单链节点，把一段边合并成字符串；用双数组编码转移，减少指针；按子树规模自适应选择节点表示，也就是 ART。优化前先测节点数量与热点路径，因为压缩往往让插入变慢、代码复杂度上升。",
      },
    ],
  },
  {
    id: "capstone-regex-engine",
    trackId: "capstone",
    chapter: "语言与算法挑战 / 模式匹配",
    title: "挑战：正则匹配引擎（点号与星号）",
    subtitle: "用递归分支加记忆化，把看似指数级的回溯压回多项式时间。",
    difficulty: 3,
    minutes: 28,
    tags: ["正则", "回溯", "记忆化", "动态规划", "字符串"],
    objectives: [
      "实现只含普通字符、点号与星号的全匹配引擎",
      "用记忆化消除重复子问题，说明状态如何定义",
      "识别灾难性回溯，并知道工业级引擎为何改用自动机",
    ],
    concepts: [
      { type: "h", text: "回溯：星号带来的分支" },
      {
        type: "p",
        text: "匹配的本质是同时推进模式指针与文本指针。普通字符要求两边相等，点号匹配任意单个字符，星号修饰它前面的一个元素，表示该元素出现零次或多次。星号把一条直线变成两条分支：跳过这个元素，或者消耗一个字符后继续留在原地。所有分支都失败，整个匹配才失败。",
      },
      {
        type: "code",
        title: "没有记忆化的递归骨架",
        code: `bool match(int i, int j) {
    if (i == pattern.size()) return j == text.size();
    const bool first = j < text.size()
        && (pattern[i] == '.' || pattern[i] == text[j]);
    if (i + 1 < pattern.size() && pattern[i + 1] == '*') {
        return match(i + 2, j) || (first && match(i, j + 1));
    }
    return first && match(i + 1, j + 1);
}`,
      },
      {
        type: "p",
        text: "这段代码正确但不够快。模式 a*a*a* 面对一长串 a 时，每个星号都能选择消耗或不消耗，分支数量随星号个数指数增长。更糟的是，大量分支会落到同一组指针位置上，重复计算完全相同的问题。只要把状态记下来，指数就会塌缩成二次。",
      },
      {
        type: "table",
        headers: ["模式片段", "含义", "推进方式"],
        rows: [
          ["a", "匹配字符 a", "两个指针各加一"],
          [".", "匹配任意单字符", "两个指针各加一"],
          ["a*", "零个或多个 a", "跳过，或消耗一个 a 后停在原地"],
          [".*", "任意长度的一段", "跳过，或消耗一个字符后停在原地"],
          ["结尾", "模式耗尽", "文本也必须耗尽才算成功"],
        ],
      },
      {
        type: "p",
        text: "状态由两个下标组成：模式匹配到 i，文本匹配到 j。同一个 (i, j) 的结果与之前怎么走到这里无关，这就是可以缓存的原因。用一张 (m+1) 乘 (n+1) 的表记录三种值：未知、成功、失败。每次进入函数先查表，算出结果再写回，时间复杂度降到 O(mn)，空间也是 O(mn)。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "记忆化能救你，但不能救所有正则",
        text: "本挑战只支持点号与星号，状态数是二次的。真实的回溯引擎还支持分组、反向引用与环视，状态无法只靠两个下标描述，灾难性回溯仍然存在。工业级做法是编译成 NFA 再模拟，或直接构造 DFA，用自动机换掉指数分支。",
      },
      {
        type: "p",
        text: "本挑战要求全匹配：模式必须覆盖整个文本。若要做子串搜索，常见做法是在模式两端补上 .*，或者在外层枚举起点。两者语义不同：补星号会改变捕获与优先级，枚举起点则更接近标准库的 search。接口上把 match 与 search 分开，调用方就不会误用。",
      },
      {
        type: "code",
        title: "把结果写进表里",
        code: `// -1 未知，0 失败，1 成功
std::vector<std::vector<int8_t>> memo(
    m + 1, std::vector<int8_t>(n + 1, -1));

if (memo[i][j] != -1) return memo[i][j] == 1;
// ... 计算 result ...
memo[i][j] = result ? 1 : 0;
return result;`,
      },
      {
        type: "p",
        text: "边界条件是这类题最容易失分的地方。模式为空时，只有空文本能匹配；文本为空时，模式必须由若干个完整的元素加星号组成，例如 a*b* 可以匹配空串，而 ab 不行。递归的终止判断要放在最前面，否则星号分支会在越界下标上读内存。",
      },
      {
        type: "p",
        text: "往工程方向走，还需要字符类、分组、选择分支、锚点、贪婪与懒惰量词。每增加一种语法，状态定义就复杂一层。比较稳妥的路径是先把模式解析成语法树，再编译成指令序列，用栈式虚拟机执行；这样量词的贪婪策略和捕获位置都有明确的落点。",
      },
      {
        type: "p",
        text: "测试正则实现不能只靠手写几个例子。有效手段包括：与标准库对拍随机生成的短串、针对星号组合构造压力用例、用固定种子保证可复现。先证明小输入正确，再逐步加长模式与文本，才能把错误定位到具体分支。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么两个下标就够" },
      {
        type: "p",
        text: "因为在这个子集里，模式的解释不依赖已经匹配了什么，只依赖当前位置和剩余文本。星号的贪婪与否也不影响是否匹配成功，只影响选择的顺序。一旦引入捕获组，就需要额外记录每组匹配的起止位置；引入反向引用，还要把已捕获的内容纳入状态，两个下标不再充分，缓存也会失效。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先写对，再加缓存",
        text: "递归版本只有几行，先用它跑通所有边界，再插入记忆化。反过来做，一旦结果不对，你很难判断是分支写错还是缓存键写错。把 memo 的初始化与写回集中在函数出入口，也能减少漏写。",
      },
    ],
    exercise: {
      title: "支持点号与星号的全匹配",
      brief:
        "第一行是模式，第二行是待匹配串个数 n，随后 n 行每行一个文本。逐行输出编号与 yes 或 no，空行表示空串。",
      requirements: [
        "模式只含小写字母、点号与星号，星号不会出现在开头",
        "点号匹配任意单个字符，星号匹配前一个元素零次或多次",
        "必须是全匹配，模式与文本都要恰好耗尽",
        "按 0 到 n-1 编号输出，每行格式为编号、冒号、空格、结果",
        "空模式只匹配空串，空文本也要正确处理",
      ],
      starter: `#include <functional>
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string pattern;
    std::getline(std::cin, pattern);

    std::string line;
    std::getline(std::cin, line);
    const int n = std::stoi(line);

    for (int index = 0; index < n; ++index) {
        std::string text;
        std::getline(std::cin, text);

        // TODO: 实现 match(i, j)，加入记忆化，输出 index 与结果
        std::cout << index << ": no\\n";
    }
    return 0;
}`,
      solution: `#include <cstdint>
#include <functional>
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string pattern;
    if (!std::getline(std::cin, pattern)) return 0;

    std::string line;
    if (!std::getline(std::cin, line)) return 0;
    const int n = std::stoi(line);

    const int patternSize = static_cast<int>(pattern.size());

    for (int index = 0; index < n; ++index) {
        std::string text;
        std::getline(std::cin, text);
        const int textSize = static_cast<int>(text.size());

        std::vector<std::vector<std::int8_t>> memo(
            patternSize + 1, std::vector<std::int8_t>(textSize + 1, -1));

        std::function<bool(int, int)> match = [&](int i, int j) -> bool {
            if (memo[i][j] != -1) return memo[i][j] == 1;

            bool result = false;
            if (i == patternSize) {
                result = (j == textSize);
            } else {
                const bool first =
                    (j < textSize) && (pattern[i] == '.' || pattern[i] == text[j]);
                if (i + 1 < patternSize && pattern[i + 1] == '*') {
                    result = match(i + 2, j) || (first && match(i, j + 1));
                } else {
                    result = first && match(i + 1, j + 1);
                }
            }

            memo[i][j] = result ? 1 : 0;
            return result;
        };

        std::cout << index << ": " << (match(0, 0) ? "yes" : "no") << '\\n';
    }
    return 0;
}`,
      hint: "先处理模式耗尽：只有文本也耗尽才算成功。星号分支先尝试跳过，再尝试消耗一个字符。memo 用 -1 表示未知，进入函数先查表，算完写回。空行会被 getline 读成空串，不要用 cin 读取文本。",
      success: "你把指数级的回溯收敛成了一张二次表，也说清了它的适用边界。下一关把状态机搬到 CSV 解析上。",
      tests: [
        {
          name: "普通字符与星号",
          stdin: "ab*\n5\na\nab\nabb\nac\n\n",
          expected: "0: yes\n1: yes\n2: yes\n3: no\n4: no\n",
        },
        {
          name: "点号匹配单字符",
          stdin: "a.c\n5\nabc\nac\nabbc\na c\naXc\n",
          expected: "0: yes\n1: no\n2: no\n3: yes\n4: yes\n",
        },
        {
          name: "多个星号串联",
          stdin: "a*b*c\n5\nc\nac\naabbc\nabc\nabcc\n",
          expected: "0: yes\n1: yes\n2: yes\n3: yes\n4: no\n",
        },
        {
          name: "综合：点号星号与全匹配",
          stdin: ".*x.*y\n5\nxy\naxby\nyx\nx\nxayby\n",
          expected: "0: yes\n1: yes\n2: no\n3: no\n4: yes\n",
        },
        {
          name: "综合：空串与重复元素",
          stdin: "a*\n4\n\naaa\nb\naaab\n",
          expected: "0: yes\n1: yes\n2: no\n3: no\n",
        },
      ],
    },
    quiz: [
      {
        q: "在匹配函数中加入 memo 表，主要是消除了什么？",
        options: [
          "模式解析的开销",
          "相同模式下标与文本下标组合的重复计算",
          "字符串拷贝的次数",
          "输出缓冲的刷新次数",
        ],
        answer: 1,
        explanation:
          "星号会制造大量分支，但很多分支最终落在同一组 (i, j) 上。记住这个状态的结果，就把指数级的分支树剪成了二次规模的表格。",
      },
      {
        q: "模式 a* 匹配空文本时，正确结果是什么？",
        options: [
          "失败，因为星号至少匹配一次",
          "成功，因为星号允许零次",
          "取决于文本是否为空行",
          "运行时错误，因为文本下标越界",
        ],
        answer: 1,
        explanation:
          "星号表示前一个元素出现零次或多次，零次意味着整个 a* 可以被跳过。实现里必须先判空，再尝试消耗字符，否则会在空文本上越界。",
      },
    ],
    interview: [
      {
        q: "回溯式正则引擎为什么会出现灾难性回溯？",
        a: "每个量词都是一次选择：消耗或不消耗。嵌套或串联的量词会让选择组合爆炸，而失败路径又要逐层回退。某些模式与文本组合下，实际执行的分支数随长度指数增长。缓解手段包括记忆化、把量词改写成确定性的自动机、限制回溯步数，或者直接使用 RE2 这类线性时间引擎。",
      },
      {
        q: "如果要求支持字符类与分组，你会怎么改？",
        a: "先把模式解析成语法树，节点分为字面量、字符类、连接、选择与量词；再把语法树编译成指令序列，用栈式虚拟机执行，量词编译成跳转。这样贪婪与懒惰只是跳转顺序不同，捕获组用寄存器记录起止位置。相比在两个下标上直接递归，这种结构更容易扩展，也更容易做静态分析。",
      },
    ],
  },
  {
    id: "capstone-csv-query",
    trackId: "capstone",
    chapter: "语言与算法挑战 / 数据解析",
    title: "挑战：CSV 解析与条件聚合查询",
    subtitle: "先用状态机拆对字段，再按列名做过滤与聚合，把脏数据和空值挡在统计之外。",
    difficulty: 3,
    minutes: 32,
    tags: ["CSV", "状态机", "解析", "聚合", "查询"],
    objectives: [
      "用状态机处理引号、逗号与转义引号，而不是简单按逗号切分",
      "用表头建立列名到下标映射，让查询与列顺序解耦",
      "实现 count、sum、max、min、avg 并统一空集合的语义",
    ],
    concepts: [
      { type: "h", text: "CSV 不是按逗号切分" },
      {
        type: "p",
        text: "最小看 CSV 只有逗号和换行，但一旦字段里出现逗号，就必须用双引号包起来；字段里的双引号本身要用两个双引号转义。于是解析器需要记住当前是否在引号内：引号内的逗号是普通字符，引号外的逗号才是分隔符。这个状态只有两个值，却决定了整份数据能否被正确还原。",
      },
      {
        type: "code",
        title: "两态扫描",
        code: `std::vector<std::string> splitCsv(const std::string& line) {
    std::vector<std::string> fields;
    std::string field;
    bool quoted = false;
    for (std::size_t i = 0; i < line.size(); ++i) {
        const char ch = line[i];
        if (quoted) {
            if (ch == '"') {
                if (i + 1 < line.size() && line[i + 1] == '"') {
                    field.push_back('"');
                    ++i;
                } else {
                    quoted = false;
                }
            } else {
                field.push_back(ch);
            }
        } else if (ch == '"') {
            quoted = true;
        } else if (ch == ',') {
            fields.push_back(field);
            field.clear();
        } else {
            field.push_back(ch);
        }
    }
    fields.push_back(field);
    return fields;
}`,
      },
      {
        type: "p",
        text: "状态机的价值在于每个字符只被看一次，且不需要正则或字符串替换。注意行尾与连续逗号：a,,b 应该得到三个字段，其中中间是空串；末尾逗号同样产生一个空字段。如果实现用 split 再过滤空串，就会把合法的空值丢掉，统计结果随之偏移。",
      },
      {
        type: "table",
        headers: ["输入片段", "解析结果", "说明"],
        rows: [
          ["a,b,c", "三个字段", "普通分隔"],
          ["a,,c", "a、空串、c", "空字段必须保留"],
          [`"Li, Wei",eng`, "Li, Wei、eng", "引号内逗号不分割"],
          [`"Wang, ""Ace"""`, `Wang, "Ace"`, "两个双引号表示一个"],
        ],
      },
      {
        type: "p",
        text: "表头是查询与数据之间的契约。把列名映射到下标后，查询只依赖名字，列顺序变化不会影响结果。若直接写死下标，一旦上游调整列序，统计会静默算错。列名缺失时应当报错，而不是悄悄回退到某一列。",
      },
      {
        type: "p",
        text: "聚合的语义要提前约定。count 统计行数；sum 对数值列求和；max 与 min 返回极值；avg 在本挑战里使用整数除法并向下取整。空集合时 sum 是零，count 是零，而 max、min、avg 没有定义，必须输出明确的空值标记，不能拿零冒充。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "数值解析也要有边界",
        text: "空字段、前导空格、超长数字都会让 std::stoll 抛异常或截断。真实数据里还常见千分位、货币符号与小数点。解析前先做清洗与校验，失败时报告行号与列名，比在聚合阶段悄悄跳过一行可靠得多。",
      },
      {
        type: "code",
        title: "查询解析：操作、列名与可选过滤",
        code: `std::string op, column;
std::cin >> op >> column;

std::string rest;
std::getline(std::cin, rest);        // 同一行剩下的内容

std::string filterColumn, filterValue;
const std::size_t eq = rest.find('=');
if (eq != std::string::npos) {
    filterColumn = trim(rest.substr(0, eq));
    filterValue = rest.substr(eq + 1);
}`,
      },
      {
        type: "p",
        text: "过滤与聚合可以合并成一次扫描：对每一行先判断是否满足过滤条件，满足就更新累加器。若查询很多，可以按过滤列建索引，或者把过滤下推到解析阶段；但本挑战的数据量小，单遍扫描已经把逻辑讲清楚，优化留到有测量依据时再做。",
      },
      {
        type: "p",
        text: "真实 CSV 还有 BOM、CRLF、不同编码、跨行字段与类型推断。跨行字段意味着不能按行读取，必须让状态机跨越换行继续；编码问题则要求先确认是 UTF-8 还是本地代码页。把解析器写成流式接口，逐条产出记录，才能处理超出内存的大文件。",
      },
      {
        type: "p",
        text: "输出稳定同样重要。整数除法、四舍五入、负数取整在不同语言里规则不同，必须在文档里写死。本挑战统一向下取整，且空集合输出 none，这样同样的输入在任何平台上都能得到逐字节相同的输出。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么不用 split 加正则" },
      {
        type: "p",
        text: "正则当然能匹配带引号的字段，但可读性与性能都不占优：复杂正则难以维护，回溯引擎在病态输入上可能退化；split 则会丢掉空字段，还会在转义引号上出错。手写两态状态机只有二十行，行为可以逐字符推演，出错时也容易加日志定位。解析这种边界密集的代码，简单确定的算法通常胜过聪明的表达式。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先把空值与缺失分开",
        text: "空字符串和缺失列是两件事。前者是数据，后者是结构错误。解析阶段保留空字段，查询阶段把缺失列报成错误，两件事就不会混在一起。很多统计偏差都来自把空值当成了零。",
      },
    ],
    exercise: {
      title: "按列名过滤并聚合",
      brief:
        "读入表头、若干数据行与若干查询。查询形如操作 列名 过滤列=过滤值，输出编号与结果。",
      requirements: [
        "第一行是逗号分隔的表头，第二行是数据行数",
        "字段可能被双引号包裹，引号内可含逗号，两个双引号表示一个引号",
        "查询操作为 count、sum、max、min、avg，过滤条件可选",
        "avg 使用整数除法向下取整；空集合时 max、min、avg 输出 none",
        "按查询顺序输出，每行格式为 query 编号: 结果",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

std::vector<std::string> splitCsv(const std::string& line) {
    // TODO: 用两态扫描处理引号、逗号与转义引号
    return {line};
}

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string headerLine;
    std::getline(std::cin, headerLine);
    const std::vector<std::string> header = splitCsv(headerLine);

    int rowCount = 0;
    std::cin >> rowCount;
    std::cin.ignore();

    std::vector<std::vector<std::string>> rows;
    for (int i = 0; i < rowCount; ++i) {
        std::string line;
        std::getline(std::cin, line);
        rows.push_back(splitCsv(line));
    }

    int queryCount = 0;
    std::cin >> queryCount;
    for (int i = 0; i < queryCount; ++i) {
        // TODO: 解析查询并输出结果
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <limits>
#include <string>
#include <unordered_map>
#include <vector>

std::vector<std::string> splitCsv(const std::string& line) {
    std::vector<std::string> fields;
    std::string field;
    bool quoted = false;

    for (std::size_t i = 0; i < line.size(); ++i) {
        const char ch = line[i];
        if (quoted) {
            if (ch == '"') {
                if (i + 1 < line.size() && line[i + 1] == '"') {
                    field.push_back('"');
                    ++i;
                } else {
                    quoted = false;
                }
            } else {
                field.push_back(ch);
            }
        } else if (ch == '"') {
            quoted = true;
        } else if (ch == ',') {
            fields.push_back(field);
            field.clear();
        } else {
            field.push_back(ch);
        }
    }
    fields.push_back(field);
    return fields;
}

std::string trim(const std::string& value) {
    std::size_t begin = 0;
    while (begin < value.size() && (value[begin] == ' ' || value[begin] == '\\t')) {
        ++begin;
    }
    std::size_t end = value.size();
    while (end > begin && (value[end - 1] == ' ' || value[end - 1] == '\\t')) {
        --end;
    }
    return value.substr(begin, end - begin);
}

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string headerLine;
    if (!std::getline(std::cin, headerLine)) return 0;
    const std::vector<std::string> header = splitCsv(headerLine);

    std::unordered_map<std::string, std::size_t> columnIndex;
    for (std::size_t i = 0; i < header.size(); ++i) {
        columnIndex[header[i]] = i;
    }

    int rowCount = 0;
    std::cin >> rowCount;
    std::cin.ignore();

    std::vector<std::vector<std::string>> rows;
    rows.reserve(static_cast<std::size_t>(rowCount));
    for (int i = 0; i < rowCount; ++i) {
        std::string line;
        std::getline(std::cin, line);
        rows.push_back(splitCsv(line));
    }

    int queryCount = 0;
    if (!(std::cin >> queryCount)) return 0;

    for (int query = 0; query < queryCount; ++query) {
        std::string op;
        std::cin >> op;

        std::string rest;
        std::getline(std::cin, rest);
        rest = trim(rest);

        std::string column;
        std::string filterColumn;
        std::string filterValue;
        bool hasFilter = false;

        auto parseFilter = [&rest, &hasFilter, &filterColumn, &filterValue]() {
            const std::size_t equal = rest.find('=');
            if (equal == std::string::npos) return;
            hasFilter = true;
            filterColumn = trim(rest.substr(0, equal));
            filterValue = rest.substr(equal + 1);
        };

        if (op == "count") {
            parseFilter();
        } else {
            const std::size_t space = rest.find(' ');
            if (space == std::string::npos) {
                column = rest;
            } else {
                column = rest.substr(0, space);
                rest = trim(rest.substr(space + 1));
                parseFilter();
            }
        }

        std::size_t valueColumn = 0;
        if (op != "count") {
            const auto columnIt = columnIndex.find(column);
            if (columnIt == columnIndex.end()) {
                std::cout << "query " << query << ": unknown column\\n";
                continue;
            }
            valueColumn = columnIt->second;
        }

        std::size_t filterColumnIndex = 0;
        if (hasFilter) {
            const auto filterIt = columnIndex.find(filterColumn);
            if (filterIt == columnIndex.end()) {
                std::cout << "query " << query << ": unknown column\\n";
                continue;
            }
            filterColumnIndex = filterIt->second;
        }

        long long sum = 0;
        long long best = 0;
        int matched = 0;

        for (const auto& row : rows) {
            if (hasFilter) {
                const std::string cell =
                    filterColumnIndex < row.size() ? row[filterColumnIndex] : "";
                if (cell != filterValue) continue;
            }

            const std::string cell = valueColumn < row.size() ? row[valueColumn] : "";
            ++matched;
            if (op == "count") continue;

            const long long number = cell.empty() ? 0 : std::stoll(cell);
            sum += number;
            if (matched == 1) {
                best = number;
            } else if (op == "max" && number > best) {
                best = number;
            } else if (op == "min" && number < best) {
                best = number;
            }
        }

        std::string result;
        if (op == "count") {
            result = std::to_string(matched);
        } else if (op == "sum") {
            result = std::to_string(sum);
        } else if (op == "avg") {
            result = matched == 0 ? "none" : std::to_string(sum / matched);
        } else if (op == "max" || op == "min") {
            result = matched == 0 ? "none" : std::to_string(best);
        } else {
            result = "unsupported";
        }

        std::cout << "query " << query << ": " << result << '\\n';
    }
    return 0;
}`,
      hint: "先用 getline 读表头与每一行，再用两态状态机拆分字段；引号内遇到连续两个引号时写入一个引号并跳过下一个字符。查询用先读两个词、再 getline 读剩余部分的方式解析过滤条件，按等号切开。空集合时 max、min、avg 返回 none。",
      success: "你让解析器对齐了真实数据的形状，也让统计在空集合上保持诚实。下一关把对象的生命周期收进定长池。",
      tests: [
        {
          name: "基础过滤与聚合",
          stdin:
            "name,dept,score\n4\nann,eng,90\nbob,eng,85\ncy,ops,70\ndan,ops,95\n4\ncount dept=eng\nsum score dept=eng\nmax score\nmin score dept=ops\n",
          expected: "query 0: 2\nquery 1: 175\nquery 2: 95\nquery 3: 70\n",
        },
        {
          name: "引号字段与转义引号",
          stdin:
            "name,dept,score\n3\n\"Li, Wei\",eng,90\n\"Wang, \"\"Ace\"\"\",ops,80\nplain,ops,100\n3\ncount name=plain\ncount dept=ops\nsum score dept=ops\n",
          expected: "query 0: 1\nquery 1: 2\nquery 2: 180\n",
        },
        {
          name: "平均值与空集合",
          stdin: "id,v\n4\n1,10\n2,20\n3,30\n4,40\n3\navg v\nsum v id=3\ncount v=99\n",
          expected: "query 0: 25\nquery 1: 30\nquery 2: 0\n",
        },
        {
          name: "综合：空字段与多条件过滤",
          stdin:
            "name,team,score\n5\n\"Chen, Yu\",red,88\nLi,blue,92\n\"Zhao, \"\"Z\"\"\",red,75\nWang,red,60\n,blue,50\n5\ncount team=red\nsum score team=red\nmax score team=blue\nmin score\ncount name=\n",
          expected: "query 0: 3\nquery 1: 223\nquery 2: 92\nquery 3: 50\nquery 4: 1\n",
        },
        {
          name: "综合：多列聚合与整数平均",
          stdin:
            "item,qty,price\n4\n\"Widget, Small\",3,5\nWidget,2,7\n\"Widget, Large\",1,9\nGadget,4,2\n5\nsum qty\nsum price item=Widget\navg price\nmax qty item=Widget\ncount item=Widget\n",
          expected: "query 0: 10\nquery 1: 7\nquery 2: 5\nquery 3: 2\nquery 4: 1\n",
        },
      ],
    },
    quiz: [
      {
        q: "解析 CSV 时，为什么不能直接按逗号切分？",
        options: [
          "逗号在 UTF-8 中占两个字节",
          "引号包裹的字段内部可以包含逗号",
          "按逗号切分的时间复杂度太高",
          "C++ 的 getline 不支持逗号",
        ],
        answer: 1,
        explanation:
          "CSV 允许用双引号包裹含逗号的字段，字段内的双引号还要写成两个。必须用状态机区分引号内外，才能得到正确字段。",
      },
      {
        q: "空集合上执行 max 查询，输出 none 而不是 0 的理由是什么？",
        options: [
          "0 不是合法的整数",
          "空集合没有最大值，0 会与真实数据混淆",
          "none 的输出宽度更短",
          "max 只能处理正数",
        ],
        answer: 1,
        explanation:
          "最大值在空集合上没有定义。用 0 冒充会让下游误以为存在一个取值为零的记录，统计结论就被污染了。空值与零必须分开。",
      },
    ],
    interview: [
      {
        q: "如何让 CSV 解析器支持跨行字段和超大文件？",
        a: "把按行读取改成流式字符读取，状态机在引号内遇到换行时继续累积而不是结束记录。解析器对外提供逐条产出记录的接口，调用方边读边聚合，内存只与单条记录有关。还要处理 BOM、CRLF 与编码，并在字段过长时给出明确错误。",
      },
      {
        q: "多列聚合查询怎样优化？",
        a: "先看查询模式：如果过滤条件集中在一两列，可以按这些列建哈希索引，把全表扫描变成按值取行；如果聚合列固定，可以在解析时维护增量统计。多个聚合同一列时，一次扫描同时更新多个累加器。优化前先测量数据规模与热点，避免为小文件引入索引维护成本。",
      },
    ],
  },
  {
    id: "capstone-object-pool",
    trackId: "capstone",
    chapter: "语言与算法挑战 / 资源管理",
    title: "挑战：定长对象池与空闲链表",
    subtitle: "把分配与释放变成常数时间的链表操作，让句柄稳定、峰值可测、双重释放可查。",
    difficulty: 3,
    minutes: 26,
    tags: ["对象池", "空闲链表", "生命周期", "缓存", "RAII"],
    objectives: [
      "用定长槽位与空闲链表实现 O(1) 的分配和释放",
      "解释后进先出的空闲链表为什么对缓存友好",
      "识别双重释放、越界释放与池耗尽，并给出可观测的处理方式",
    ],
    concepts: [
      { type: "h", text: "池化要解决的不是分配本身" },
      {
        type: "p",
        text: "频繁调用 new 与 delete 的代价不只在一次系统调用：通用分配器要加锁、维护空闲块、处理碎片，分配出来的地址还可能散落在堆的各个角落。对象池预先申请一整块内存，自己管理槽位，把分配与释放变成几条指针操作，同时让同类对象在地址上挨得更近，缓存命中率更高。",
      },
      {
        type: "code",
        title: "空闲链表复用对象自己的内存",
        code: `struct Slot {
    Slot* next;      // 空闲时指向下一个空槽
    int value;       // 被占用时才有效
};

Slot* freeHead = nullptr;   // 空闲链表头

// 分配：摘下头节点
Slot* take() {
    if (freeHead == nullptr) return nullptr;
    Slot* slot = freeHead;
    freeHead = freeHead->next;
    return slot;
}`,
      },
      {
        type: "p",
        text: "空闲链表最漂亮的地方是复用：对象空闲时，它的内存正好可以存放 next 指针，不需要额外的索引数组。代价是对象必须足够大，至少能放得下一个指针；若对象很小，可以用下标代替指针，既省内存又避免地址被外部窥探。",
      },
      {
        type: "p",
        text: "本挑战采用后进先出的空闲链表：释放时把槽位压回链头，分配时从链头摘下。最近释放的槽位最可能还留在缓存里，下一次分配立刻复用，命中率自然更高。若改成先进先出，刚释放的热槽位要等整条链走完才会被再次使用，等于把缓存优势让掉。",
      },
      {
        type: "table",
        headers: ["操作", "要做的事", "复杂度"],
        rows: [
          ["alloc", "空闲链表非空则摘下链头并标记占用，否则返回失败", "O(1)"],
          ["free", "校验槽位合法且处于占用状态，再压回链头", "O(1)"],
          ["stats", "读取已用数量与历史峰值", "O(1)"],
          ["reset", "重建整条空闲链表并清空占用标记", "O(容量)"],
        ],
      },
      {
        type: "p",
        text: "真实实现里，槽位的内存只是一块原始字节，对象要用 placement new 在槽位上构造，释放时显式调用析构函数。构造与析构仍然各执行一次，池化省掉的是内存分配与释放，而不是对象生命周期。把这一点讲清楚，才不会写出「池里的对象不需要析构」这种错误结论。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "双重释放是池最危险的错误",
        text: "同一个槽位被释放两次，空闲链表会出现环：下一次分配拿到它，再下一次又拿到它，两个使用者以为各自独占，实际写同一块内存。除了用占用标记挡住明显的重复释放，生产代码还会给槽位加代数计数器，句柄里带上代数，旧句柄自然失效。",
      },
      {
        type: "p",
        text: "池耗尽是必然要面对的状态。可以选择返回空指针让调用方降级，可以扩容并迁移，也可以阻塞等待归还。三种策略对应完全不同的延迟特征：返回空最简单但要调用方处理；扩容会破坏地址稳定性；阻塞则可能拖垮整条流水线。接口应该显式暴露策略，而不是在内部悄悄做决定。",
      },
      {
        type: "code",
        title: "释放时的校验",
        code: `bool release(int slot) {
    if (slot < 0 || slot >= capacity) return false;
    if (!inUse[slot]) return false;   // 挡住双重释放
    inUse[slot] = false;
    --used;
    freeList.push_back(slot);         // 后进先出
    return true;
}`,
      },
      {
        type: "p",
        text: "对象池还有一个常被忽略的好处：地址稳定。池一旦分配好，槽位地址就不会因为扩容而搬移，外部可以安全地保存指针或句柄。对比之下，std::vector 扩容会把所有元素搬到新内存，之前保存的指针立刻悬垂。需要长期引用时，池或节点式容器比连续数组更合适。",
      },
      {
        type: "p",
        text: "工程上通常把池和 RAII 绑在一起：用一个轻量句柄在构造时申请、析构时归还，异常路径也不会漏掉释放。多线程场景下，每个线程一个本地池可以减少竞争；需要共享时再给池加锁或改用无锁空闲链表，但复杂度会明显上升。",
      },
      {
        type: "p",
        text: "容量规划依赖峰值统计。只记录当前使用量不够，因为问题往往出现在短时间的突发；记录历史峰值，再结合拒绝率与等待时间，才能判断池是太小还是太大。池过大同样有害：预留的内存长期闲置，等于把碎片问题换成了浪费问题。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：对象池与通用分配器的边界" },
      {
        type: "p",
        text: "对象池适合大小固定、生命周期短、分配频繁的场景，例如网络包、粒子、语法树节点。它的优势来自批量预分配与局部性，而不是某种魔法。若对象大小差异很大、生命周期很长，或者需要与外部库共享所有权，通用分配器反而更合适。池的另一个隐性成本是容量上限：一旦设死，突发流量就会撞上耗尽路径。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先证明分配是热点",
        text: "用采样器看火焰图，确认时间确实花在分配器上，再引入池。很多项目优化到最后发现瓶颈在锁竞争或缓存未命中，池只增加了代码量。池的收益要用分配次数、缓存命中率与尾延迟一起衡量。",
      },
    ],
    exercise: {
      title: "模拟定长池的分配、释放与统计",
      brief:
        "读入容量与操作数，依次执行 alloc、free、stats、reset。alloc 返回槽位编号，池满返回 -1；free 需要挡住非法槽位与双重释放。",
      requirements: [
        "第一行读容量与操作数，容量可能为零",
        "alloc 优先复用最近释放的槽位，池满输出 alloc -1",
        "free 对越界或未占用的槽位输出 invalid，且不改变状态",
        "stats 输出已用、空闲与历史峰值三个数字",
        "reset 释放全部槽位并重建空闲链表，峰值保持不变",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

int main() {
    int capacity = 0;
    int opCount = 0;
    std::cin >> capacity >> opCount;

    std::vector<int> freeList;
    for (int i = capacity - 1; i >= 0; --i) freeList.push_back(i);
    std::vector<char> inUse(static_cast<std::size_t>(capacity), 0);

    for (int i = 0; i < opCount; ++i) {
        std::string op;
        std::cin >> op;
        // TODO: 实现 alloc、free、stats、reset，并维护已用数量与峰值
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int capacity = 0;
    int opCount = 0;
    if (!(std::cin >> capacity >> opCount)) return 0;

    std::vector<int> freeList;
    freeList.reserve(static_cast<std::size_t>(capacity));
    for (int i = capacity - 1; i >= 0; --i) {
        freeList.push_back(i);
    }

    std::vector<char> inUse(static_cast<std::size_t>(capacity), 0);
    int used = 0;
    int peak = 0;

    for (int i = 0; i < opCount; ++i) {
        std::string op;
        std::cin >> op;

        if (op == "alloc") {
            if (freeList.empty()) {
                std::cout << "alloc -1\\n";
                continue;
            }
            const int slot = freeList.back();
            freeList.pop_back();
            inUse[slot] = 1;
            ++used;
            peak = std::max(peak, used);
            std::cout << "alloc " << slot << '\\n';
        } else if (op == "free") {
            int slot = 0;
            std::cin >> slot;
            if (slot < 0 || slot >= capacity || inUse[slot] == 0) {
                std::cout << "free " << slot << " invalid\\n";
                continue;
            }
            inUse[slot] = 0;
            --used;
            freeList.push_back(slot);
            std::cout << "free " << slot << " ok\\n";
        } else if (op == "stats") {
            std::cout << "stats used " << used << " free " << (capacity - used)
                      << " peak " << peak << '\\n';
        } else if (op == "reset") {
            freeList.clear();
            for (int slot = capacity - 1; slot >= 0; --slot) {
                freeList.push_back(slot);
            }
            std::fill(inUse.begin(), inUse.end(), 0);
            used = 0;
            std::cout << "reset ok\\n";
        }
    }
    return 0;
}`,
      hint: "初始空闲链表按容量减一到零的顺序压栈，第一次 alloc 才会拿到零号槽位。释放时先校验越界与占用标记，再把槽位压回链尾。峰值在 alloc 成功后更新，reset 不清零峰值。",
      success: "你让分配与释放都变成了常数时间，也把池的失败模式写进了输出。下一关把任务依赖排成可执行的顺序。",
      tests: [
        {
          name: "分配、释放与复用",
          stdin: "3\n6\nalloc\nalloc\nstats\nfree 0\nalloc\nstats\n",
          expected:
            "alloc 0\nalloc 1\nstats used 2 free 1 peak 2\nfree 0 ok\nalloc 0\nstats used 2 free 1 peak 2\n",
        },
        {
          name: "池耗尽",
          stdin: "2\n4\nalloc\nalloc\nalloc\nstats\n",
          expected: "alloc 0\nalloc 1\nalloc -1\nstats used 2 free 0 peak 2\n",
        },
        {
          name: "后进先出的复用顺序",
          stdin: "3\n8\nalloc\nalloc\nalloc\nfree 0\nfree 2\nalloc\nalloc\nstats\n",
          expected:
            "alloc 0\nalloc 1\nalloc 2\nfree 0 ok\nfree 2 ok\nalloc 2\nalloc 0\nstats used 3 free 0 peak 3\n",
        },
        {
          name: "综合：双重释放与越界释放",
          stdin: "2\n9\nalloc\nalloc\nfree 0\nfree 0\nfree 5\nstats\nreset\nstats\nalloc\n",
          expected:
            "alloc 0\nalloc 1\nfree 0 ok\nfree 0 invalid\nfree 5 invalid\nstats used 1 free 1 peak 2\nreset ok\nstats used 0 free 2 peak 2\nalloc 0\n",
        },
        {
          name: "综合：峰值保持与多槽复用",
          stdin:
            "4\n10\nalloc\nalloc\nalloc\nstats\nfree 1\nfree 0\nalloc\nalloc\nstats\nreset\n",
          expected:
            "alloc 0\nalloc 1\nalloc 2\nstats used 3 free 1 peak 3\nfree 1 ok\nfree 0 ok\nalloc 0\nalloc 1\nstats used 3 free 1 peak 3\nreset ok\n",
        },
      ],
    },
    quiz: [
      {
        q: "把空闲链表设计成后进先出，主要收益是什么？",
        options: [
          "保证分配到的槽位编号递增",
          "最近释放的槽位更可能仍在缓存中，复用更快",
          "让释放操作从 O(1) 变成 O(log n)",
          "避免池被耗尽",
        ],
        answer: 1,
        explanation:
          "刚释放的槽位大概率还留在缓存行里，后进先出让它立刻被再次分配，减少缓存未命中。编号顺序与耗尽概率都不受影响。",
      },
      {
        q: "空闲槽位里存放 next 指针的前提是什么？",
        options: [
          "槽位必须大于指针宽度，且对象此时确实不再使用",
          "对象必须是 POD 类型",
          "池必须分配在栈上",
          "必须开启异常",
        ],
        answer: 0,
        explanation:
          "复用对象内存需要至少容纳一个指针或下标，并且进入空闲状态后原对象已经析构、没有其他引用。否则会覆盖仍在使用的数据。",
      },
    ],
    interview: [
      {
        q: "对象池和内存池有什么区别？",
        a: "内存池管理的是字节块，关心大小类、对齐与碎片，分配结果是可写的原始内存；对象池管理的是已经构造好的同类对象，关心生命周期、句柄稳定与复用顺序。对象池通常建立在某块内存之上，可以用内存池做底层，但两者解决的问题不同：前者是构造与销毁的成本，后者是分配与回收的成本。",
      },
      {
        q: "怎样检测对象池里的悬垂句柄？",
        a: "给每个槽位加一个代数计数器，句柄保存槽位下标与代数；释放时递增代数，使用句柄前比对代数，不匹配就拒绝。调试构建还可以把释放过的槽位填成哨兵值，配合地址检查工具定位越界写。生产环境则倾向于用 RAII 句柄从源头避免长期裸存。",
      },
    ],
  },
  {
    id: "capstone-task-graph",
    trackId: "capstone",
    chapter: "语言与算法挑战 / 图与调度",
    title: "挑战：任务依赖图与关键路径",
    subtitle: "用拓扑排序、最小堆与最长路径，把一张依赖图变成可执行的顺序与完工时间。",
    difficulty: 4,
    minutes: 34,
    tags: ["DAG", "拓扑排序", "关键路径", "最小堆", "调度"],
    objectives: [
      "用邻接表与入度实现 Kahn 拓扑排序，并检测环",
      "用最小堆固定同层任务的字典序，保证结果可复现",
      "计算每个任务的最早开始时间与整图的最短完工时间",
    ],
    concepts: [
      { type: "h", text: "依赖图就是一个有向无环图" },
      {
        type: "p",
        text: "把每个任务看成一个点，把「A 必须在 B 之前完成」看成一条从 A 指向 B 的边，任务系统就变成了一张有向图。只要依赖关系不绕回自己，这张图就是有向无环图，存在至少一个拓扑序：把所有点排成一列，每条边都从前指向后。构建系统、数据流水线与作业调度器都在反复解这个问题。",
      },
      {
        type: "code",
        title: "邻接表与入度",
        code: `struct Task {
    std::string name;
    int duration = 0;
    int inDegree = 0;
    int start = 0;
    int finish = 0;
    std::vector<int> deps;   // 前驱
    std::vector<int> next;   // 后继
};

// A -> B 表示 B 依赖 A
tasks[a].next.push_back(b);
tasks[b].deps.push_back(a);
++tasks[b].inDegree;`,
      },
      {
        type: "p",
        text: "Kahn 算法的流程很直接：先把所有入度为零的点放进就绪集合，每次取出一个点输出，再把它的所有后继入度减一，减到零的后继加入就绪集合。重复直到就绪集合为空。若输出的点少于总数，剩下的点必然在环里，因为环上的每个点都至少有一个未完成的前驱。",
      },
      {
        type: "p",
        text: "同一层可能有多个任务同时就绪，取哪个都不影响正确性，却影响输出的可复现性。本挑战要求每次取名字字典序最小的任务，用最小堆维护就绪集合即可。这个约定让测试可以逐字节比对，也让构建日志在多次运行之间保持一致。",
      },
      {
        type: "table",
        headers: ["环节", "数据结构", "复杂度"],
        rows: [
          ["建图", "邻接表加前驱表", "O(V + E)"],
          ["维护就绪", "以名字为键的最小堆", "每次 O(log V)"],
          ["松弛后继", "遍历后继并减少入度", "O(E)"],
          ["统计完工", "取所有完成时间的最大值", "O(V)"],
        ],
      },
      {
        type: "p",
        text: "最早开始时间由前驱决定：一个任务必须等所有前驱都完成才能开始，所以它的开始时间是所有前驱完成时间的最大值，完成时间则是开始时间加自己的时长。这个递推与拓扑序天然一致：处理到某个点时，它的所有前驱都已经算完，直接取最大值即可，不需要额外的松弛轮次。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "环不是异常，是必须报告的状态",
        text: "依赖配置写错、两个任务互相等待，都会让图出现环。此时不存在合法执行顺序，程序不能假装成功，也不能随便输出一个顺序。正确做法是明确报告环，并尽量给出环上的任务名，帮助用户定位配置错误。",
      },
      {
        type: "code",
        title: "处理一个就绪任务",
        code: `int begin = 0;
for (int dep : tasks[index].deps) {
    begin = std::max(begin, tasks[dep].finish);
}
tasks[index].start = begin;
tasks[index].finish = begin + tasks[index].duration;
makespan = std::max(makespan, tasks[index].finish);

for (int next : tasks[index].next) {
    if (--tasks[next].inDegree == 0) {
        ready.push({tasks[next].name, next});
    }
}`,
      },
      {
        type: "p",
        text: "整张图的最短完工时间等于所有任务完成时间的最大值，也就是关键路径的长度：从某个起点到某个终点、边上权重为任务时长的那条最长路径。它给出了理论下界，无论怎么调度都不能更快；实际耗时若明显高于它，说明并行度没有被用满，或者资源竞争在拖后腿。",
      },
      {
        type: "p",
        text: "真实调度还要考虑资源约束：机器数量、内存上限、许可证数量。带资源约束的调度通常是 NP 难的，工程上用启发式加回退，而不是追求最优。先把无资源约束的关键路径算对，才能判断瓶颈到底来自依赖链还是资源不足。",
      },
      {
        type: "p",
        text: "增量构建把这张图又推进了一层：文件时间戳或内容哈希决定哪些任务需要重跑，缓存命中则直接跳过。此时拓扑序仍然重要，但更重要的是正确失效：上游变了，下游必须重算；上游没变，下游的结果可以复用。图的形状与调度策略共同决定了构建时间。",
      },
      {
        type: "p",
        text: "时间单位与数值范围也要写清。本挑战用整数表示时长，累加不会溢出，比较也完全确定。换成浮点秒数后，求和顺序会影响最后几位，测试就必须允许误差。调度器内部统一用整数刻度，展示层再换算，能避免大量精度争议。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：关键路径为什么是最长路径" },
      {
        type: "p",
        text: "完工时间不可能早于任何一条依赖链上所有任务时长之和，因为链上的任务只能串行。最长的那条链给出最大的下界，而按拓扑序尽早开始每个任务，恰好能让整张图在这个下界处完成。于是关键路径既是下界，也是可达到的完工时间。路径上任何一段变慢，整体都会变慢，这就是关键二字的来源。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先固定顺序，再谈优化",
        text: "字典序 tie-break 不会让完工时间变差，却让输出稳定、问题可复现。很多调度实验的结论之所以互相矛盾，就是因为同层任务的选取顺序没有固定。把确定性当成第一要求，优化才有可比性。",
      },
    ],
    exercise: {
      title: "拓扑排序与最早完成时间",
      brief:
        "读入 n 个任务的名字、时长与依赖，输出字典序最小的拓扑序、最短完工时间，以及按该顺序排列的每个任务的开始与完成时刻。",
      requirements: [
        "第一行读任务数 n，随后每行读名字、时长、依赖个数与依赖名字",
        "依赖可能指向后面才定义的任务，必须先建表再解析",
        "每次从就绪任务中取名字字典序最小者，保证顺序唯一",
        "有环时只输出一行 cycle，不输出其他内容",
        "无环时依次输出 order、makespan 与每个任务的开始和完成时刻",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <queue>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

struct Task {
    std::string name;
    int duration = 0;
    int inDegree = 0;
    int start = 0;
    int finish = 0;
    std::vector<int> deps;
    std::vector<int> next;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    std::cin >> n;

    std::vector<Task> tasks(static_cast<std::size_t>(n));
    std::unordered_map<std::string, int> indexOf;
    for (int i = 0; i < n; ++i) {
        int depCount = 0;
        std::cin >> tasks[i].name >> tasks[i].duration >> depCount;
        for (int d = 0; d < depCount; ++d) {
            std::string dep;
            std::cin >> dep;
            // TODO: 记录依赖名字，读完全部任务后再映射为下标
        }
        indexOf[tasks[i].name] = i;
    }

    // TODO: 建图、拓扑排序、计算 start 与 finish 并输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <queue>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

struct Task {
    std::string name;
    int duration = 0;
    int inDegree = 0;
    int start = 0;
    int finish = 0;
    std::vector<int> deps;
    std::vector<int> next;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Task> tasks(static_cast<std::size_t>(n));
    std::vector<std::vector<std::string>> dependencyNames(static_cast<std::size_t>(n));
    std::unordered_map<std::string, int> indexOf;

    for (int i = 0; i < n; ++i) {
        int depCount = 0;
        std::cin >> tasks[i].name >> tasks[i].duration >> depCount;
        dependencyNames[i].resize(static_cast<std::size_t>(depCount));
        for (int d = 0; d < depCount; ++d) {
            std::cin >> dependencyNames[i][d];
        }
        indexOf[tasks[i].name] = i;
    }

    for (int i = 0; i < n; ++i) {
        for (const std::string& depName : dependencyNames[i]) {
            const auto it = indexOf.find(depName);
            if (it == indexOf.end()) {
                std::cout << "unknown " << depName << '\\n';
                return 0;
            }
            const int dep = it->second;
            tasks[i].deps.push_back(dep);
            tasks[dep].next.push_back(i);
            ++tasks[i].inDegree;
        }
    }

    using Entry = std::pair<std::string, int>;
    std::priority_queue<Entry, std::vector<Entry>, std::greater<Entry>> ready;
    for (int i = 0; i < n; ++i) {
        if (tasks[i].inDegree == 0) {
            ready.push({tasks[i].name, i});
        }
    }

    std::vector<int> order;
    order.reserve(static_cast<std::size_t>(n));
    int makespan = 0;

    while (!ready.empty()) {
        const int index = ready.top().second;
        ready.pop();

        int begin = 0;
        for (int dep : tasks[index].deps) {
            begin = std::max(begin, tasks[dep].finish);
        }
        tasks[index].start = begin;
        tasks[index].finish = begin + tasks[index].duration;
        makespan = std::max(makespan, tasks[index].finish);
        order.push_back(index);

        for (int next : tasks[index].next) {
            --tasks[next].inDegree;
            if (tasks[next].inDegree == 0) {
                ready.push({tasks[next].name, next});
            }
        }
    }

    if (static_cast<int>(order.size()) != n) {
        std::cout << "cycle\\n";
        return 0;
    }

    std::cout << "order:";
    for (int index : order) {
        std::cout << ' ' << tasks[index].name;
    }
    std::cout << '\\n';
    std::cout << "makespan: " << makespan << '\\n';

    for (int index : order) {
        std::cout << tasks[index].name << ": " << tasks[index].start << ' '
                  << tasks[index].finish << '\\n';
    }
    return 0;
}`,
      hint: "先把依赖名字存成字符串，等所有任务读完、名字表建好后再转成下标并统计入度。就绪集合用 pair 加 greater 的最小堆，pair 先比名字再比下标，名字唯一时顺序完全确定。环检测只需比较输出数量与任务总数。",
      success: "你把依赖图变成了确定的执行顺序，也拿到了理论下界。下一关把并发原语放进环形缓冲区。",
      tests: [
        {
          name: "线性依赖",
          stdin: "3\na 5 0\nb 3 1 a\nc 2 1 a\n",
          expected:
            "order: a b c\nmakespan: 8\na: 0 5\nb: 5 8\nc: 5 7\n",
        },
        {
          name: "链式依赖",
          stdin: "4\nstart 2 0\nmid 4 1 start\nlate 3 1 mid\nend 1 1 late\n",
          expected:
            "order: start mid late end\nmakespan: 10\nstart: 0 2\nmid: 2 6\nlate: 6 9\nend: 9 10\n",
        },
        {
          name: "并行分支汇合",
          stdin: "4\na 3 0\nb 7 0\nc 2 0\nd 1 3 a b c\n",
          expected:
            "order: a b c d\nmakespan: 8\na: 0 3\nb: 0 7\nc: 0 2\nd: 7 8\n",
        },
        {
          name: "综合：环检测",
          stdin: "3\na 1 1 b\nb 1 1 c\nc 1 1 a\n",
          expected: "cycle\n",
        },
        {
          name: "综合：多根节点与字典序就绪",
          stdin:
            "6\nz 2 0\na 3 0\nm 4 1 a\nb 5 1 a\nc 2 2 m b\nq 1 0\n",
          expected:
            "order: a b m c q z\nmakespan: 10\na: 0 3\nb: 3 8\nm: 3 7\nc: 8 10\nq: 0 1\nz: 0 2\n",
        },
      ],
    },
    quiz: [
      {
        q: "Kahn 算法结束时，输出任务数少于总数说明什么？",
        options: [
          "存在没有依赖的孤立任务",
          "图中存在环，剩余任务互相等待",
          "任务时长出现负数",
          "最小堆的排序规则写错了",
        ],
        answer: 1,
        explanation:
          "环上的每个任务都至少有一个环内前驱，入度永远降不到零，因此无法进入就绪集合。输出数量不足就是环存在的直接证据。",
      },
      {
        q: "任务的开始时间应该如何确定？",
        options: [
          "等于第一个前驱的完成时间",
          "等于所有前驱完成时间的最大值",
          "等于所有前驱完成时间的平均值",
          "固定为零，由执行器抢占",
        ],
        answer: 1,
        explanation:
          "一个任务必须等所有前驱都完成才能开始。取最大值才能保证每个依赖都被满足，同时让开始时间尽可能早。",
      },
    ],
    interview: [
      {
        q: "关键路径在工程里怎么用？",
        a: "它给出无资源约束下的理论最短完工时间，也是优化的着力点：路径上的任务变快，整体才会变快；非关键路径上的任务有浮动时间，优化它们收益有限。实际排期还会叠加机器数量等资源约束，此时关键路径退化为下界与诊断工具，用来判断瓶颈是依赖链还是资源不足。",
      },
      {
        q: "大规模任务图如何做增量调度？",
        a: "保留上一次的拓扑序与完成时间，只对受变更影响的下游子图重新计算；上游未变的部分直接复用结果。配合内容哈希判断任务是否真的需要重跑，可以把全量重建变成局部更新。关键是正确维护失效边界，宁可多算一小块，也不要漏掉一个下游。",
      },
    ],
  },
  {
    id: "capstone-lockfree-queue",
    trackId: "capstone",
    chapter: "语言与算法挑战 / 并发原语",
    title: "挑战：无锁环形队列与多线程压测",
    subtitle: "用单调计数器与序号标记，搭一个多生产者多消费者的有界队列，并用总和校验正确性。",
    difficulty: 4,
    minutes: 35,
    tags: ["无锁", "环形缓冲", "原子操作", "内存序", "并发"],
    objectives: [
      "用头尾计数器与取模下标实现有界环形队列",
      "解释占用序号如何区分空、满与正在发布的数据",
      "用 acquire 与 release 语义保护数据发布，并用多线程总和验证正确性",
    ],
    concepts: [
      { type: "h", text: "无锁不等于无等待" },
      {
        type: "p",
        text: "无锁描述的是前进保证：即使某个线程被挂起，其他线程也总能在有限步内完成操作，系统整体不会被一个线程卡死。它不承诺每个线程都快，也不承诺没有自旋。相比之下，无等待要求每个线程都能在有限步内完成，条件更强，实现也更难。理解这层区别，才不会把「用了原子变量」误当成「一定更快」。",
      },
      {
        type: "code",
        title: "环形缓冲的两个计数器",
        code: `std::size_t head = 0;   // 下一个可读位置
std::size_t tail = 0;   // 下一个可写位置
std::vector<int> buffer(capacity);

bool empty() const { return head == tail; }
bool full() const { return tail - head == capacity; }

std::size_t slot(std::size_t counter) const {
    return counter % capacity;
}`,
      },
      {
        type: "p",
        text: "计数器单调递增、下标取模，是环形队列的基本功。这样空与满可以区分：相等是空，差等于容量是满。若让 head 与 tail 都直接取模，空和满都会表现为两个下标相等，必须额外浪费一个槽位或维护长度。用单调计数器则不需要任何特殊约定。",
      },
      {
        type: "table",
        headers: ["操作", "前置条件", "动作"],
        rows: [
          ["push", "tail 位置空闲且序号等于 tail", "抢占 tail，写入数据，发布序号 tail 加一"],
          ["pop", "head 位置已发布且序号等于 head 加一", "抢占 head，读走数据，发布序号 head 加容量"],
          ["满", "tail 位置的序号仍小于 tail", "返回失败，由调用方重试或退避"],
          ["空", "head 位置的序号仍小于 head 加一", "返回失败"],
        ],
      },
      {
        type: "p",
        text: "单生产者单消费者只需要两个原子计数器，配上 acquire 与 release 就能工作。多生产者就复杂了：两个线程可能同时看到同一个空位，必须用比较交换抢占 tail；抢占成功后还要保证数据写完才对消费者可见。Vyukov 队列给每个槽位加一个序号，把「这个槽位现在属于谁、是否已发布」编码进序号里，从而同时解决竞争与发布顺序。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "内存序写错，测试可能永远抓不到",
        text: "把 release 写成 relaxed，数据写与序号发布之间就没有顺序保证，消费者可能读到旧值。这种错误在 x86 上常常侥幸通过，换到 ARM 才暴露。规则很简单：发布数据用 release，读取已发布数据用 acquire，纯计数用 relaxed。",
      },
      {
        type: "p",
        text: "序号方案的核心是一个恒等式：槽位 i 在计数器 pos 处可用，当且仅当它的序号等于 pos；消费者可以读取的槽位，序号等于 pos 加一。每次成功操作后，把序号推进到下一轮的对应值，槽位就交还给另一方。判断差值时必须用有符号数，否则减法下溢会把满误判成空。",
      },
      {
        type: "code",
        title: "比较交换的重试循环",
        code: `std::size_t pos = tail.load(std::memory_order_relaxed);
for (;;) {
    Cell& cell = buffer[pos % capacity];
    const std::size_t seq = cell.seq.load(std::memory_order_acquire);
    const std::ptrdiff_t diff =
        static_cast<std::ptrdiff_t>(seq) - static_cast<std::ptrdiff_t>(pos);
    if (diff == 0) {
        if (tail.compare_exchange_weak(pos, pos + 1,
                                       std::memory_order_relaxed)) {
            cell.value = value;
            cell.seq.store(pos + 1, std::memory_order_release);
            return true;
        }
    } else if (diff < 0) {
        return false;   // 队列满
    } else {
        pos = tail.load(std::memory_order_relaxed);
    }
}`,
      },
      {
        type: "p",
        text: "伪共享是另一个隐形杀手。head 与 tail 若落在同一条缓存行，生产者与消费者会互相使对方的缓存行失效，吞吐量骤降。用 alignas 把两个计数器隔到不同缓存行，是最便宜的修复。槽位数组本身也可能出现伪共享，需要按实际访问模式评估。",
      },
      {
        type: "p",
        text: "有界队列天然提供背压：满了就让生产者等待或失败，内存不会无限增长。自旋等待时配合 yield 或短暂休眠，可以避免在单核机器上白白占用时间片。若业务允许丢弃，也可以选择覆盖最旧数据，但必须把丢弃计数暴露出来，否则数据丢失会变成静默故障。",
      },
      {
        type: "p",
        text: "正确性测试不能依赖「跑几次没崩」。常用手段是：多个生产者写入互不相同的值，消费者统计总和与个数，与理论值比对；再配合线程检查工具观察数据竞争。总和校验之所以有效，是因为它能同时发现丢失、重复与错位，而不仅仅是崩溃。",
      },
      {
        type: "p",
        text: "无锁不是默认答案。它难以调试、难以移植，内存序错误往往只在特定架构上出现。只有在测量证明锁竞争确实是瓶颈、且团队有能力维护时，才值得引入。多数场景下，带条件的互斥锁加批量操作已经足够快，也更容易保证正确。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么序号能同时表达空满" },
      {
        type: "p",
        text: "单调计数器把时间信息带进了槽位：第 pos 轮写入的槽位，序号从 pos 推进到 pos 加一；被读走之后，再推进到 pos 加容量，等待下一轮。生产者看到序号小于 pos，说明上一轮的数据还没被读走，队列满；消费者看到序号小于 pos 加一，说明这一轮还没写完，队列空。一个整数同时编码了轮次与状态，省掉了额外的长度变量，也避免了空满歧义。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先用总和验证，再谈性能",
        text: "多线程队列最先要证明的是不丢、不重、不乱序破坏数据。用固定输入跑总和校验，失败了就缩小线程数与容量复现。性能数字只有在正确性稳定之后才有意义，否则优化的可能是一条错误路径。",
      },
    ],
    exercise: {
      title: "有界队列的串行模拟与并发压测",
      brief:
        "支持两种模式：serial 逐条执行 push、pop、stats；parallel 启动多个生产者线程与一个消费者线程，输出总和与个数。",
      requirements: [
        "serial 模式先读容量与操作数，容量至少为 2，push 满时输出 full，pop 空时输出 empty",
        "stats 输出当前元素个数与头尾计数器的绝对值",
        "parallel 模式读容量、生产者数、每个生产者写入的个数，值为生产者编号乘一千加序号",
        "并发模式必须等全部生产者结束后再让消费者收尾，输出 sum 与 count",
        "所有输出确定，同一输入多次运行结果一致",
      ],
      starter: `#include <atomic>
#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <thread>
#include <vector>

class BoundedQueue {
public:
    explicit BoundedQueue(std::size_t capacity)
        : capacity_(capacity), buffer_(std::make_unique<Cell[]>(capacity)) {
        for (std::size_t i = 0; i < capacity_; ++i) {
            buffer_[i].seq.store(i, std::memory_order_relaxed);
        }
    }

    bool try_push(int value) {
        // TODO: 抢占 tail，写入 value，发布序号
        (void)value;
        return false;
    }

    bool try_pop(int& value) {
        // TODO: 抢占 head，读走 value，交还槽位
        (void)value;
        return false;
    }

    std::size_t size() const {
        const std::size_t head = head_.load(std::memory_order_acquire);
        const std::size_t tail = tail_.load(std::memory_order_acquire);
        return tail >= head ? tail - head : 0;
    }

    bool empty() const { return size() == 0; }
    std::size_t head() const { return head_.load(std::memory_order_acquire); }
    std::size_t tail() const { return tail_.load(std::memory_order_acquire); }

private:
    struct Cell {
        std::atomic<std::size_t> seq{0};
        int value = 0;
    };

    std::size_t capacity_;
    std::unique_ptr<Cell[]> buffer_;
    alignas(64) std::atomic<std::size_t> head_{0};
    alignas(64) std::atomic<std::size_t> tail_{0};
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string mode;
    if (!(std::cin >> mode)) return 0;
    // TODO: 实现 serial 与 parallel 两种模式
    return 0;
}`,
      solution: `#include <atomic>
#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <thread>
#include <vector>

class BoundedQueue {
public:
    explicit BoundedQueue(std::size_t capacity)
        : capacity_(capacity), buffer_(std::make_unique<Cell[]>(capacity)) {
        for (std::size_t i = 0; i < capacity_; ++i) {
            buffer_[i].seq.store(i, std::memory_order_relaxed);
        }
    }

    bool try_push(int value) {
        std::size_t pos = tail_.load(std::memory_order_relaxed);
        for (;;) {
            Cell& cell = buffer_[pos % capacity_];
            const std::size_t seq = cell.seq.load(std::memory_order_acquire);
            const std::ptrdiff_t diff = static_cast<std::ptrdiff_t>(seq) -
                                        static_cast<std::ptrdiff_t>(pos);
            if (diff == 0) {
                if (tail_.compare_exchange_weak(pos, pos + 1,
                                                std::memory_order_relaxed)) {
                    cell.value = value;
                    cell.seq.store(pos + 1, std::memory_order_release);
                    return true;
                }
            } else if (diff < 0) {
                return false;
            } else {
                pos = tail_.load(std::memory_order_relaxed);
            }
        }
    }

    bool try_pop(int& value) {
        std::size_t pos = head_.load(std::memory_order_relaxed);
        for (;;) {
            Cell& cell = buffer_[pos % capacity_];
            const std::size_t seq = cell.seq.load(std::memory_order_acquire);
            const std::ptrdiff_t diff = static_cast<std::ptrdiff_t>(seq) -
                                        static_cast<std::ptrdiff_t>(pos + 1);
            if (diff == 0) {
                if (head_.compare_exchange_weak(pos, pos + 1,
                                                std::memory_order_relaxed)) {
                    value = cell.value;
                    cell.seq.store(pos + capacity_, std::memory_order_release);
                    return true;
                }
            } else if (diff < 0) {
                return false;
            } else {
                pos = head_.load(std::memory_order_relaxed);
            }
        }
    }

    std::size_t size() const {
        const std::size_t head = head_.load(std::memory_order_acquire);
        const std::size_t tail = tail_.load(std::memory_order_acquire);
        return tail >= head ? tail - head : 0;
    }

    bool empty() const { return size() == 0; }
    std::size_t head() const { return head_.load(std::memory_order_acquire); }
    std::size_t tail() const { return tail_.load(std::memory_order_acquire); }

private:
    struct Cell {
        std::atomic<std::size_t> seq{0};
        int value = 0;
    };

    std::size_t capacity_;
    std::unique_ptr<Cell[]> buffer_;
    alignas(64) std::atomic<std::size_t> head_{0};
    alignas(64) std::atomic<std::size_t> tail_{0};
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string mode;
    if (!(std::cin >> mode)) return 0;

    if (mode == "serial") {
        std::size_t capacity = 0;
        int opCount = 0;
        std::cin >> capacity >> opCount;
        if (capacity == 0) return 0;

        BoundedQueue queue(capacity);
        for (int i = 0; i < opCount; ++i) {
            std::string op;
            std::cin >> op;
            if (op == "push") {
                int value = 0;
                std::cin >> value;
                if (queue.try_push(value)) {
                    std::cout << "push " << value << " ok\\n";
                } else {
                    std::cout << "push " << value << " full\\n";
                }
            } else if (op == "pop") {
                int value = 0;
                if (queue.try_pop(value)) {
                    std::cout << "pop " << value << '\\n';
                } else {
                    std::cout << "pop empty\\n";
                }
            } else if (op == "stats") {
                std::cout << "stats size " << queue.size() << " head "
                          << queue.head() << " tail " << queue.tail() << '\\n';
            }
        }
        return 0;
    }

    if (mode == "parallel") {
        std::size_t capacity = 0;
        int producers = 0;
        int itemsPerProducer = 0;
        std::cin >> capacity >> producers >> itemsPerProducer;
        if (capacity == 0 || producers <= 0 || itemsPerProducer <= 0) return 0;

        BoundedQueue queue(capacity);
        std::atomic<long long> total{0};
        std::atomic<int> consumed{0};
        std::atomic<bool> done{false};

        std::thread consumer([&queue, &total, &consumed, &done] {
            long long sum = 0;
            int count = 0;
            for (;;) {
                int value = 0;
                if (queue.try_pop(value)) {
                    sum += value;
                    ++count;
                    continue;
                }
                if (done.load(std::memory_order_acquire) && queue.empty()) {
                    break;
                }
                std::this_thread::yield();
            }
            total.store(sum, std::memory_order_relaxed);
            consumed.store(count, std::memory_order_relaxed);
        });

        std::vector<std::thread> workers;
        workers.reserve(static_cast<std::size_t>(producers));
        for (int producer = 0; producer < producers; ++producer) {
            workers.emplace_back([&queue, producer, itemsPerProducer] {
                for (int item = 0; item < itemsPerProducer; ++item) {
                    const int value = producer * 1000 + item;
                    while (!queue.try_push(value)) {
                        std::this_thread::yield();
                    }
                }
            });
        }

        for (std::thread& worker : workers) {
            worker.join();
        }
        done.store(true, std::memory_order_release);
        consumer.join();

        std::cout << "sum " << total.load() << " count " << consumed.load() << '\\n';
        return 0;
    }

    return 0;
}`,
      hint: "压入时用 tail 的本地副本做比较交换，成功后写 value 再以 release 发布序号 pos 加一。弹出时检查序号是否等于 pos 加一，成功后把序号推进到 pos 加容量。并行模式先让消费者线程跑起来，生产者满了就 yield，全部 join 之后再把 done 置真。",
      success: "你把发布顺序、序号协议与背压放进了同一个结构，也用总和校验证明了它。六关至此全部完成。",
      tests: [
        {
          name: "串行模式的满与空",
          stdin:
            "serial 3 10\npush 1\npush 2\npush 3\npush 4\npop\npush 4\nstats\npop\npop\npop\n",
          expected:
            "push 1 ok\npush 2 ok\npush 3 ok\npush 4 full\npop 1\npush 4 ok\nstats size 3 head 1 tail 4\npop 2\npop 3\npop 4\n",
        },
        {
          name: "小容量队列的满与空",
          stdin: "serial 2 6\npush 5\npush 6\npush 7\npop\npop\nstats\n",
          expected:
            "push 5 ok\npush 6 ok\npush 7 full\npop 5\npop 6\nstats size 0 head 2 tail 2\n",
        },
        {
          name: "回绕后的计数",
          stdin:
            "serial 2 7\npush 1\npush 2\npop\npop\npush 3\npush 4\nstats\n",
          expected:
            "push 1 ok\npush 2 ok\npop 1\npop 2\npush 3 ok\npush 4 ok\nstats size 2 head 2 tail 4\n",
        },
        {
          name: "综合：交错操作与统计",
          stdin:
            "serial 3 12\nstats\npush 10\npush 11\npop\npush 12\npush 13\npush 14\nstats\npop\npop\npop\nstats\n",
          expected:
            "stats size 0 head 0 tail 0\npush 10 ok\npush 11 ok\npop 10\npush 12 ok\npush 13 ok\npush 14 full\nstats size 3 head 1 tail 4\npop 11\npop 12\npop 13\nstats size 0 head 4 tail 4\n",
        },
        {
          name: "综合：多线程生产消费的总和",
          stdin: "parallel 4 3 4\n",
          expected: "sum 12018 count 12\n",
        },
      ],
    },
    quiz: [
      {
        q: "环形队列用单调递增计数器而不是取模后的下标，好处是什么？",
        options: [
          "可以省掉取模运算",
          "空与满不会都表现为两个下标相等，无需额外约定",
          "计数器会自动处理缓存行对齐",
          "可以支持无限容量",
        ],
        answer: 1,
        explanation:
          "单调计数器把轮次信息保留下来，空是 head 等于 tail，满是差等于容量，语义清楚；若两者都取模，空和满难以区分，只能浪费一个槽位或额外维护长度。",
      },
      {
        q: "发布槽位数据时使用 release 语义，主要是为了保证什么？",
        options: [
          "写入 value 一定发生在序号发布之前，消费者能看到完整数据",
          "比较交换一定会成功",
          "队列不会出现伪共享",
          "生产者线程优先级更高",
        ],
        answer: 0,
        explanation:
          "release 阻止前面的写操作被重排到序号发布之后；消费者用 acquire 读取序号，就能看到对应的 value。少了这层顺序，消费者可能读到旧数据。",
      },
    ],
    interview: [
      {
        q: "无锁队列在什么情况下反而不如加锁队列？",
        a: "竞争极激烈时，大量线程在同一缓存行上做比较交换，失败重试会浪费 CPU，吞吐量可能低于让线程睡眠的互斥锁。此外，无锁实现难以维护、难以移植，内存序错误难以复现。若临界区本身较长或需要批量操作，锁的简单与可预测往往更划算。",
      },
      {
        q: "怎样验证一个有界无锁队列的正确性？",
        a: "先做单线程的边界测试，覆盖空、满、回绕与容量为一。再做多线程压力测试：多个生产者写入可区分的值，消费者统计总和与个数，与理论值比对；同时用线程检查工具观察数据竞争。最后在不同架构与不同优化级别下重复运行，因为内存序问题常常只在特定平台上暴露。",
      },
    ],
  },
];
