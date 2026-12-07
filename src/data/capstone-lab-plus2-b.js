// Native Lab · 综合挑战扩展包（二）B。
// 六课都归入 capstone 的「语言与算法挑战」模块，全部是纯 C++20 的 stdin/stdout 程序，
// 不依赖第三方库，输出完全确定，可直接交给 Native Lab 的 clang++ 编译器判定。
// 习题覆盖概率结构、分层索引、序列对比、熵编码、流式统计与依赖调度六个方向。

export const CAPSTONE_LAB_PLUS2_B_LESSONS = [
  {
    id: "capstone-bloom",
    trackId: "capstone",
    module: "语言与算法挑战",
    chapter: "语言与算法挑战 / 概率结构",
    title: "挑战：布隆过滤器的位数组与误判",
    subtitle: "用一张位数组和 k 次哈希，把「一定没见过」挡在昂贵的查询之前。",
    difficulty: 3,
    minutes: 34,
    tags: ["Bloom Filter", "位数组", "双重哈希", "误判率", "缓存穿透"],
    objectives: [
      "用双重哈希在一维位数组上构造 k 个可复现的槽位",
      "推出填充率与误判率的关系，并说明为什么不可能出现假阴性",
      "统计误判数与填充率，判断给定的参数是否合理",
    ],
    concepts: [
      { type: "h", text: "一个只回答「可能在」的结构" },
      {
        type: "p",
        text: "布隆过滤器是一个概率型集合：查询只会得到两种答案，一定不存在，或者可能存在。它不保存键本身，只把每个键映射到位数组上的若干位。插入时把这些位置一，查询时只要有一位为零，就可以断定这个键从未被加入；全部为一则只能说可能，因为那些位也许是被别的键共同置一的。",
      },
      {
        type: "p",
        text: "这个不对称是设计出来的。位只增不减，所以已经加入的键在查询时，它的那几位必然全是一，假阴性为零。代价是多个键共享同一批位，别人的置位会让一个从未出现过的键被误判为存在，也就是假阳性。工程上恰恰可以接受这种误判：宁可多查一次磁盘，也不要把真正存在的数据挡在外面。",
      },
      {
        type: "code",
        title: "插入与查询只差一个循环",
        code: `std::vector<unsigned char> bits(m, 0);

void add(const std::string& key, int k) {
    for (int i = 0; i < k; ++i) bits[slot_of(key, i)] = 1;
}

bool maybe_contains(const std::string& key, int k) {
    for (int i = 0; i < k; ++i) {
        if (bits[slot_of(key, i)] == 0) return false;   // 一定不在
    }
    return true;                                        // 可能在
}`,
      },
      {
        type: "p",
        text: "空间收益非常直接。一百万个平均二十字节的字符串，哈希表光是键就占几十 MB，还要算上桶与指针；换成误判率百分之一的布隆过滤器，每个元素大约需要 9.6 位，总共约 1.2 MB。节省的倍数来自「不存键、只存概率」这个根本取舍，而不是某种编码技巧。",
      },
      {
        type: "p",
        text: "误判率可以算出来。假设哈希均匀，插入 n 个元素、每个元素置 k 位后，某一位仍为零的概率约为 e 的负 kn/m 次方，于是查询时 k 位全为一的概率是 (1 - e^{-kn/m})^k。固定 m 与 n，让这个式子对 k 求极小，得到最优哈希个数约为 (m/n) 乘以自然对数二，也就是 0.69 倍的元素平均位数；此时误判率约为 0.6185 的 m/n 次方。",
      },
      {
        type: "table",
        headers: ["每元素位数 m/n", "最优 k", "误判率"],
        rows: [
          ["4", "3", "约 0.15"],
          ["8", "6", "约 0.02"],
          ["10", "7", "约 0.008"],
          ["14", "10", "约 0.001"],
        ],
      },
      {
        type: "p",
        text: "k 个槽位可以用双重哈希廉价地造出来：先算两个独立的 64 位哈希 h1 与 h2，第 i 个槽位取 (h1 + i * h2) 对 m 取模。这样只需要两次哈希计算，而不是 k 次完整哈希。h2 必须非零，通常强制把最低位置一；当 m 不是 2 的幂时，还要注意 h2 与 m 不互素会让槽位序列提前回到起点，重复访问同一批位置，等效于降低了 k。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "弱哈希会把位数组用成几个格子",
        text: "FNV-1a 的高位分布不错，低位却很弱：键的最后一个字符稍有规律，低几位就会重复。位数组大小取 2 的幂时，取模等价于截取低位，几个不同的键会稳定地落到同一批槽位上，误判率远超公式预期。解决办法是在取模之前做一次雪崩混合，或者选择一个本身低位也均匀的哈希，再或者把 m 取成素数。",
      },
      {
        type: "code",
        title: "先混合，再取模",
        code: `std::uint64_t mix(std::uint64_t value) {
    value ^= value >> 33;
    value *= 0xff51afd7ed558ccdULL;
    value ^= value >> 33;
    value *= 0xc4ceb9fe1a85ec53ULL;
    value ^= value >> 33;
    return value;
}

std::size_t slot(const std::string& key, int i, std::uint64_t m) {
    const std::uint64_t h1 = fnv1a(key, 1469598103934665603ULL);
    const std::uint64_t h2 = fnv1a(key, 1099511628211ULL) | 1ULL;
    return static_cast<std::size_t>((h1 + static_cast<std::uint64_t>(i) * h2) % m);
}`,
      },
      {
        type: "p",
        text: "位只能置一，不能清零，所以布隆过滤器天然不支持删除。误删会清掉别人的位，直接制造假阴性，把「一定不在」这个唯一可靠的结论破坏掉。需要删除时有三条路：计数型布隆把每一位换成小计数器，代价是空间翻几倍；分层布隆按时间分桶，整桶过期；Cuckoo 过滤器保存短指纹并允许搬迁，支持删除且查询更快，但插入可能失败。",
      },
      {
        type: "p",
        text: "参数必须在建表时定好。容量不足时，插入的元素越多，位数组越满，误判率会迅速趋近于一：所有查询都返回可能在，过滤器退化成一句废话。反过来，m 留得过大虽然误判率低，却浪费内存；k 取得过大也会加速填满。工程上通常按峰值容量乘以一个安全系数来预留位数，并把当前填充率作为运行指标暴露出去。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用统计量验收，而不是用单个例子",
        text: "误判是概率事件，单独一次查询返回什么并不能说明参数好坏。可靠的验收方式是跑一批已知不在集合里的键，统计误判比例，再和公式给出的期望值比较；同时观察填充率是否与设计容量吻合。只要假阴性不为零，就说明实现或并发写有 bug，必须先修。",
      },
      {
        type: "p",
        text: "真实系统里，布隆过滤器最常见的落点是挡在昂贵查询之前：缓存穿透时先问布隆，能挡住绝大多数不存在的键；LSM 树的每个 SSTable 带一个布隆过滤器，读路径先用它排除不可能命中的文件；爬虫用超大规模的位数组做 URL 去重；数据库在扫描前用它跳过不含目标键的数据块。它们共同的前提是：漏判不可接受，误判可以容忍，而且集合只增不删。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么不直接用哈希表" },
      {
        type: "p",
        text: "哈希表给出精确答案，但每个键都要完整保存。十亿条 URL 去重，平均长度几十字节，哈希表轻松超过五十 GB，还要承担扩容与指针开销；同样的任务用百分之一误判率的布隆过滤器，大约一点二 GB 就能跑完。这里换掉的不是精度，而是「把键存下来」这件事本身。误判的后果只是多抓一次，漏判的后果才是漏数据，所以这个交换在去重与预过滤场景里几乎总是划算的。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把误判率写进接口契约",
        text: "调用方需要知道 maybe_contains 只保证「不在时一定返回假」。如果上层把它当成精确集合使用，就会写出「过滤器说在，所以直接返回缓存值」这类错误逻辑。正确的用法是把它当廉价的否定证据：返回假就立刻放弃，返回真再去查真正的数据源。",
      },
    ],
    quiz: [
      {
        q: "对一个已经成功加入布隆过滤器的键做查询，结果是什么？",
        options: [
          "一定判为存在，不会出现假阴性",
          "有一定概率判为不存在，取决于哈希函数",
          "只有位数组饱和时才会漏判",
          "取决于槽位数是否为 2 的幂",
        ],
        answer: 0,
        explanation:
          "插入时该键的 k 个槽位已经被置一，查询走的是同一组槽位，必然全部为一。只要没有删除或清位操作，假阴性为零，这是布隆过滤器唯一给出的确定性保证。",
      },
      {
        q: "位数组大小与元素个数固定，逐步增大哈希个数 k，误判率会怎样变化？",
        options: [
          "单调下降，k 越大越好",
          "单调上升，k 越大越差",
          "先下降后上升，在 (m/n) ln 2 附近取到最小值",
          "与 k 无关，只由位数组大小决定",
        ],
        answer: 2,
        explanation:
          "k 增大让每次查询检查更多位，单键碰撞概率下降；但置位总数也随之增加，位数组更快被填满。两者叠加使误判率呈 U 形，最优点约为每元素位数的 0.69 倍。",
      },
    ],
    interview: [
      {
        q: "布隆过滤器和哈希表在去重场景里怎么选？",
        a: "看三件事：能否容忍误判、是否需要删除、键的数量级。需要精确判断或频繁删除时用哈希表；只判断见过与否、数据量大、误判可以转成一次额外查询时用布隆过滤器。常见的折中是两级结构：布隆做前置过滤，返回真再查哈希表或磁盘，把绝大多数否定查询挡在最便宜的一层。",
      },
      {
        q: "线上布隆过滤器的误判率突然升高，你会怎么排查？",
        a: "先看填充率，如果已接近一，说明实际插入量远超设计容量，需要扩容或重建；再确认 k 与位数组大小是否被改动过；然后检查哈希质量，特别是取模前是否做了雪崩混合、m 是否为 2 的幂；最后排查并发写入是否丢失置位、是否有重建流程把新旧过滤器接错。定位后按峰值容量重新估算 m 与 k，并把填充率做成监控指标。",
      },
    ],
    exercise: {
      title: "布隆过滤器的插入、查询与统计",
      brief:
        "读入位数组大小、哈希个数、要加入的键与要查询的键，输出每次查询的结果，以及位数组与误判的统计。",
      requirements: [
        "第一行四个整数：槽位数 slots、哈希个数 hashes、加入次数 additions、查询次数 queries",
        "随后是 additions 个键，再随后是 queries 个键，键都是不含空白的小写字符串",
        "第 i 个槽位用 (h1 + i * h2) % slots 计算，i 从 0 开始，h2 需强制为奇数，哈希用 FNV-1a 加雪崩混合",
        "加入时把 hashes 个槽位全部置一；查询时任一槽位为零输出 0，全部为一输出 1",
        "随后依次输出 bits、slots、members、hits、false_positives、negatives 六行统计",
        "members 是去重后的加入键数，negatives 是加入键中被判为不存在的个数，必须为零",
      ],
      starter: `#include <cstddef>
#include <cstdint>
#include <iostream>
#include <string>
#include <unordered_set>
#include <vector>

namespace {

constexpr std::uint64_t kOffsetA = 1469598103934665603ULL;
constexpr std::uint64_t kOffsetB = 1099511628211ULL;
constexpr std::uint64_t kPrime = 1099511628211ULL;

std::uint64_t mix(std::uint64_t value) {
    value ^= value >> 33;
    value *= 0xff51afd7ed558ccdULL;
    value ^= value >> 33;
    value *= 0xc4ceb9fe1a85ec53ULL;
    value ^= value >> 33;
    return value;
}

std::uint64_t fnv1a(const std::string& text, std::uint64_t offset) {
    std::uint64_t hash = offset;
    for (unsigned char ch : text) {
        hash ^= static_cast<std::uint64_t>(ch);
        hash *= kPrime;
    }
    return mix(hash);
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int slots = 0;
    int hashes = 0;
    int additions = 0;
    int queries = 0;
    if (!(std::cin >> slots >> hashes >> additions >> queries)) return 0;
    if (slots <= 0) slots = 1;
    if (hashes <= 0) hashes = 1;

    std::vector<unsigned char> bits(static_cast<std::size_t>(slots), 0);
    std::unordered_set<std::string> members;
    members.reserve(static_cast<std::size_t>(additions) * 2 + 1);

    const std::uint64_t modulus = static_cast<std::uint64_t>(slots);
    auto slot_of = [&](const std::string& key, int index) {
        const std::uint64_t first = fnv1a(key, kOffsetA);
        const std::uint64_t second = fnv1a(key, kOffsetB) | 1ULL;
        return static_cast<std::size_t>(
            (first + static_cast<std::uint64_t>(index) * second) % modulus);
    };

    std::string key;
    for (int i = 0; i < additions; ++i) {
        std::cin >> key;
        members.insert(key);
        for (int h = 0; h < hashes; ++h) {
            bits[slot_of(key, h)] = 1;
        }
    }

    int hits = 0;
    int false_positives = 0;
    for (int i = 0; i < queries; ++i) {
        std::cin >> key;
        bool present = true;
        // TODO: 逐个检查 hashes 个槽位，任一为零就判为不存在并跳出
        if (present) {
            ++hits;
            if (members.find(key) == members.end()) ++false_positives;
        }
        std::cout << (present ? 1 : 0) << '\\n';
    }

    int negatives = 0;
    // TODO: 写回所有加入过的键，统计被误判为不存在的个数
    int filled = 0;
    // TODO: 统计位数组中被置一的槽位数

    std::cout << "bits: " << filled << '\\n';
    std::cout << "slots: " << slots << '\\n';
    std::cout << "members: " << members.size() << '\\n';
    std::cout << "hits: " << hits << '\\n';
    std::cout << "false_positives: " << false_positives << '\\n';
    std::cout << "negatives: " << negatives << '\\n';
    return 0;
}`,
      solution: `#include <cstddef>
#include <cstdint>
#include <iostream>
#include <string>
#include <unordered_set>
#include <vector>

namespace {

constexpr std::uint64_t kOffsetA = 1469598103934665603ULL;
constexpr std::uint64_t kOffsetB = 1099511628211ULL;
constexpr std::uint64_t kPrime = 1099511628211ULL;

std::uint64_t mix(std::uint64_t value) {
    value ^= value >> 33;
    value *= 0xff51afd7ed558ccdULL;
    value ^= value >> 33;
    value *= 0xc4ceb9fe1a85ec53ULL;
    value ^= value >> 33;
    return value;
}

std::uint64_t fnv1a(const std::string& text, std::uint64_t offset) {
    std::uint64_t hash = offset;
    for (unsigned char ch : text) {
        hash ^= static_cast<std::uint64_t>(ch);
        hash *= kPrime;
    }
    return mix(hash);
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int slots = 0;
    int hashes = 0;
    int additions = 0;
    int queries = 0;
    if (!(std::cin >> slots >> hashes >> additions >> queries)) return 0;
    if (slots <= 0) slots = 1;
    if (hashes <= 0) hashes = 1;

    std::vector<unsigned char> bits(static_cast<std::size_t>(slots), 0);
    std::unordered_set<std::string> members;
    members.reserve(static_cast<std::size_t>(additions) * 2 + 1);

    const std::uint64_t modulus = static_cast<std::uint64_t>(slots);
    auto slot_of = [&](const std::string& key, int index) {
        const std::uint64_t first = fnv1a(key, kOffsetA);
        const std::uint64_t second = fnv1a(key, kOffsetB) | 1ULL;
        return static_cast<std::size_t>(
            (first + static_cast<std::uint64_t>(index) * second) % modulus);
    };

    std::string key;
    for (int i = 0; i < additions; ++i) {
        std::cin >> key;
        members.insert(key);
        for (int h = 0; h < hashes; ++h) bits[slot_of(key, h)] = 1;
    }

    int hits = 0;
    int false_positives = 0;
    for (int i = 0; i < queries; ++i) {
        std::cin >> key;
        bool present = true;
        for (int h = 0; h < hashes; ++h) {
            if (bits[slot_of(key, h)] == 0) {
                present = false;
                break;
            }
        }
        if (present) {
            ++hits;
            if (members.find(key) == members.end()) ++false_positives;
        }
        std::cout << (present ? 1 : 0) << '\\n';
    }

    int negatives = 0;
    for (const std::string& member : members) {
        bool present = true;
        for (int h = 0; h < hashes; ++h) {
            if (bits[slot_of(member, h)] == 0) {
                present = false;
                break;
            }
        }
        if (!present) ++negatives;
    }

    int filled = 0;
    for (unsigned char bit : bits) filled += bit;

    std::cout << "bits: " << filled << '\\n';
    std::cout << "slots: " << slots << '\\n';
    std::cout << "members: " << members.size() << '\\n';
    std::cout << "hits: " << hits << '\\n';
    std::cout << "false_positives: " << false_positives << '\\n';
    std::cout << "negatives: " << negatives << '\\n';
    return 0;
}`,
      hint: "两次 FNV-1a 得到 h1 与 h2，把 h2 的最低位强制置一，再按 (h1 + i * h2) % slots 逐位置位或检查。统计 negatives 时要重新遍历加入过的键，它是验证「没有假阴性」的自检项。",
      success: "你已经把一个概率结构写成了可复现的判定器，也看清了误判率、填充率与哈希质量三者如何互相牵制。下一关用分层索引把有序查找压到对数级。",
      tests: [
        {
          name: "基本命中与未命中",
          stdin: "32 3 5 7\napple banana cherry date apple\napple banana kiwi grape cherry date apple\n",
          expected:
            "1\n1\n0\n0\n1\n1\n1\nbits: 9\nslots: 32\nmembers: 4\nhits: 5\nfalse_positives: 0\nnegatives: 0\n",
        },
        {
          name: "只有一个槽位",
          stdin: "1 2 3 4\nkid book pen\nkid book pen toy\n",
          expected:
            "1\n1\n1\n1\nbits: 1\nslots: 1\nmembers: 3\nhits: 4\nfalse_positives: 1\nnegatives: 0\n",
        },
        {
          name: "大位数组没有误判",
          stdin: "256 2 3 5\nalpha beta gamma\nalpha beta gamma delta epsilon\n",
          expected:
            "1\n1\n1\n0\n0\nbits: 6\nslots: 256\nmembers: 3\nhits: 3\nfalse_positives: 0\nnegatives: 0\n",
        },
        {
          name: "综合：偏满的位数组与误判",
          stdin:
            "24 4 8 10\nant bee cat dog eel fox gnu hen\nant bee cat dog eel fox owl pig yak zebra\n",
          expected:
            "1\n1\n1\n1\n1\n1\n0\n0\n1\n0\nbits: 19\nslots: 24\nmembers: 8\nhits: 7\nfalse_positives: 1\nnegatives: 0\n",
        },
        {
          name: "综合：重复加入与重复查询",
          stdin:
            "12 3 8 12\nalpha beta gamma delta epsilon zeta eta theta\nalpha beta gamma delta epsilon zeta iota kappa lambda mu alpha theta\n",
          expected:
            "1\n1\n1\n1\n1\n1\n0\n1\n0\n1\n1\n1\nbits: 11\nslots: 12\nmembers: 8\nhits: 10\nfalse_positives: 2\nnegatives: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-skiplist",
    trackId: "capstone",
    module: "语言与算法挑战",
    chapter: "语言与算法挑战 / 分层索引",
    title: "挑战：跳表的分层索引与探针统计",
    subtitle: "用抛硬币决定层高，把有序链表的线性查找压到期望对数级。",
    difficulty: 3,
    minutes: 36,
    tags: ["跳表", "分层索引", "期望复杂度", "探针", "有序结构"],
    objectives: [
      "用 next 指针数组实现多层索引，并写出插入、查找、删除的前驱维护",
      "解释几何分布层高为什么带来期望 O(log n) 的查找代价",
      "用探针计数观察层数与键分布对查找路径的影响",
    ],
    concepts: [
      { type: "h", text: "有序链表缺少的东西" },
      {
        type: "p",
        text: "有序链表插入很便宜，查找却必须从头逐个走，代价与节点数成正比。数组可以二分，但插入要搬动元素；平衡树能同时拿到对数级的查找与插入，代价是旋转、颜色标记和复杂的删除逻辑。跳表想用另一种方式拿到对数级：在链表上加索引，让查找可以一次跳过一大段。",
      },
      {
        type: "p",
        text: "最朴素的做法是每隔两个节点抽一个到上一层，查找时先在稀疏的层上走，发现下一个节点比目标大就下降一层。每多一层，需要走过的节点数大约减半。层数越多，跳过的跨度越大，但索引本身也越占空间；层数取到对数级，查找就变成对数级。",
      },
      {
        type: "code",
        title: "节点持有一个指针数组",
        code: `struct Node {
    int key = 0;
    std::vector<Node*> next;   // next[i] 是第 i 层的下一个节点
};

struct SkipList {
    Node* head = nullptr;      // 哨兵，持有 max_level 个指针
    int max_level = 1;
    int size = 0;
};`,
      },
      {
        type: "p",
        text: "如果严格规定「每两个抽一个」，每次插入删除都要重建索引，维护成本立刻变得和链表一样糟。跳表的办法是把层高变成随机变量：每个节点以概率 p 升到下一层，层高服从几何分布。这样插入时只需为新节点掷几次硬币，完全不碰其他节点，索引的密度在期望意义上仍然是每层按比例递减。",
      },
      {
        type: "p",
        text: "期望分析很干净。一个节点层高至少为 i 的概率是 p 的 i-1 次方，所以第 i 层的节点数约为 n 乘以 p 的 i-1 次方，层数约为以 p 为底 n 的对数。查找时每层期望走过 1/p 个节点，总代价是层数乘以 1/p，仍然是 O(log n)。空间上每个节点的期望指针数是 1/(1-p)，p 取二分之一时是两个指针，取四分之一时只有一点三三个。",
      },
      {
        type: "table",
        headers: ["操作", "做法", "期望复杂度"],
        rows: [
          ["FIND", "从最高层向右走，不能走就下降", "O(log n)"],
          ["INSERT", "记录每层前驱，再按层高逐层挂链", "O(log n)"],
          ["ERASE", "同样记录前驱，命中后逐层摘链", "O(log n)"],
          ["遍历", "沿第 1 层顺序走完", "O(n)"],
        ],
      },
      {
        type: "p",
        text: "查找路径的规则只有一句：从最高层开始，只要右边的节点键更小就向右走，否则下降一层，直到第 1 层。向右走是在同一层上逼近目标，下降是在缩小步长。每一层走过的节点数期望是常数，所以总步数由层数决定。这个「先粗后细」的策略和 B 树的分层下降、二分查找的区间收缩本质相同。",
      },
      {
        type: "code",
        title: "确定性层高：数哈希的低位",
        code: `std::uint32_t mix(int key) {
    std::uint32_t x = static_cast<std::uint32_t>(key) + 0x9e3779b9u;
    x ^= x >> 16; x *= 0x7feb352du;
    x ^= x >> 15; x *= 0x846ca68bu;
    x ^= x >> 16;
    return x;
}

int level_for(int key, int max_level) {
    const std::uint32_t hash = mix(key);
    int level = 1;
    while (level < max_level && ((hash >> (level - 1)) & 1u) != 0u) ++level;
    return level;
}`,
      },
      {
        type: "p",
        text: "真实实现通常用随机数决定层高：循环掷硬币，正面就升一层，直到反面或触顶。测试与复现要求更强时，可以像这里一样把层高定义成键的哈希函数：低位连续为一的个数就是升了几层，分布同样是几何分布，而且同一个键每次都得到同一个层高。代价是恶意的键集合可以让层高集中，真实系统里应当换成带种子的高质量伪随机数，并固定种子以便回放。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "删除之后高度不会自己下降",
        text: "删掉最高层的节点后，head 仍持有那一层的空指针，height 只是不再有节点。这不会影响正确性，但如果实现里假设 head 的层数等于当前高度，就会越界访问。另一种常见错误是保存了指向节点的指针，删除后继续使用：跳表节点是独立分配的，删除后必须从所有层的链上摘干净，否则下一次查找会踩到已释放内存。",
      },
      {
        type: "p",
        text: "探针数是这个挑战特意暴露的观察量：查找过程中每沿 next 指针向前跨过一个节点，就计一次。它近似等于比较次数，也直接反映查找路径的长度。固定键集合时，层数上限越大、索引越稀疏，探针数通常越少；但层数上限过大只会让高层长期为空，head 白白多出几个指针。实际取值一般让 maxLevel 覆盖到 log 的倒数第二项，p 取四分之一以节省指针。",
      },
      {
        type: "p",
        text: "跳表在工业界的出场率比想象中高。Redis 的有序集合用它同时支持按分数范围查询与排名；LevelDB 与 RocksDB 的内存表用它承接写入并支持顺序遍历；Java 的 ConcurrentSkipListMap 用它绕开平衡树的全局重平衡，让并发插入只需要局部锁；Lucene 的倒排表用跳跃指针在 posting list 上做跳读。它们看中的都是同一组性质：范围查询天然、增删只影响局部、实现比平衡树短得多。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先固定层高策略，再谈性能",
        text: "层高由随机数决定时，同一个键在不同运行里可能落在不同层，测试与线上回放都会变得不可复现。把层高策略、最大层数与哈希函数写进接口契约，才能让探针数、高度分布这些指标具备可比性；换策略时也要重跑基准，而不是只看单次查找的快慢。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么不用红黑树" },
      {
        type: "p",
        text: "红黑树给出最坏 O(log n) 的保证，跳表只有期望 O(log n)。但跳表的常数项更友好：查找是几次指针跳转，插入只需改动相邻节点的指针，没有旋转、没有颜色修复，代码量常常只有红黑树的三分之一。范围查询上跳表优势更明显，第 1 层本身就是有序链表，找到起点后顺序走即可；红黑树需要中序遍历或线索化。代价是跳表每个节点多出若干指针，缓存局部性不如紧凑的树节点数组。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "最坏情况藏在哈希里",
        text: "层高来自随机数时，跳表的最坏情况是极小概率事件；层高来自键的哈希时，攻击者可以构造一批低位全是一的键，把它们全部推到最高层，查找退化成链表。对外暴露键集合的系统必须用带密钥的哈希或真随机数，这一点和哈希表的抗碰撞攻击是同一个问题。",
      },
    ],
    quiz: [
      {
        q: "跳表查找过程中，在某一层发现右边的节点键大于目标，下一步应该做什么？",
        options: [
          "回到 head 从头再来",
          "下降一层，在更细的粒度上继续向右",
          "立即判定目标不存在",
          "直接跳到第 1 层的末尾",
        ],
        answer: 1,
        explanation:
          "右边的节点已经越过目标，说明这一层的步长太大，需要下降一层用更密的索引继续逼近。回到表头会丢掉已经走过的前缀，判定不存在则跳过了第 1 层的最后一次核对。",
      },
      {
        q: "跳表的期望查找代价是对数级，根本原因是什么？",
        options: [
          "每一层的节点数按固定概率递减，层数约为 log n",
          "插入时会自动把节点排成完全二叉树",
          "底层使用数组存储，可以直接二分",
          "哈希表把每个键映射到了固定位置",
        ],
        answer: 0,
        explanation:
          "层高服从几何分布，使得第 i 层节点数约为 n 乘以 p 的 i-1 次方，层数是 log 级别；每层期望走常数个节点，于是总代价是层数乘以常数，仍是对数级。",
      },
    ],
    interview: [
      {
        q: "跳表和平衡树各自适合什么场景？",
        a: "需要最坏情况保证、内存紧凑、查询缓存友好时，平衡树更稳；需要范围扫描、并发插入、实现简单时，跳表更合适。Redis 的有序集合、LSM 的内存表、并发映射都选了跳表，因为它们的共同诉求是顺序遍历与局部更新，而不是严格的最坏界。选型时还要看键的分布是否会被人为构造，那会直接威胁跳表基于随机数的复杂度假设。",
      },
      {
        q: "为什么本挑战用哈希而不是随机数决定层高？",
        a: "为了让输出完全确定：同一个键每次都得到同一层高，测试才能固定期望值，探针数与层分布也才能横向比较。真实实现更常用带种子的伪随机数，避免攻击者构造键集合把节点全推到高层；如果坚持用哈希，至少要用带密钥的强哈希，并把最大层数限制住。",
      },
    ],
    exercise: {
      title: "跳表的插入、查找与删除",
      brief:
        "读入最大层数与操作序列，模拟一个跳表，输出每次查找与删除的结果，以及规模、高度、探针与层分布。",
      requirements: [
        "第一行两个整数：最大层数 maxLevel 与操作数 operations，maxLevel 超出 1 到 16 时按边界截断",
        "随后每行是 INSERT key、FIND key 或 ERASE key，key 为整数",
        "层高由 splitmix32(key) 决定：从 1 开始，只要哈希的第 level-1 位为 1 且未达 maxLevel，就再加一层",
        "重复插入同一个键不改变规模；删除不存在的键输出 absent，删除成功输出 erased",
        "FIND 输出 hit key 或 miss key，探针数只统计查找时沿 next 向前跨过的节点",
        "最后输出 size、height、probes 三行，再输出第 1 到 maxLevel 层的节点数",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace {

std::uint32_t mix(int key) {
    std::uint32_t x = static_cast<std::uint32_t>(key) + 0x9e3779b9u;
    x ^= x >> 16;
    x *= 0x7feb352du;
    x ^= x >> 15;
    x *= 0x846ca68bu;
    x ^= x >> 16;
    return x;
}

struct Node {
    int key = 0;
    std::vector<Node*> next;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int max_level = 0;
    int operations = 0;
    if (!(std::cin >> max_level >> operations)) return 0;
    if (max_level < 1) max_level = 1;
    if (max_level > 16) max_level = 16;

    std::vector<std::unique_ptr<Node>> pool;
    std::vector<int> per_level(static_cast<std::size_t>(max_level) + 1, 0);
    int size = 0;

    auto make_node = [&](int key, int level) {
        auto node = std::make_unique<Node>();
        node->key = key;
        node->next.assign(static_cast<std::size_t>(level) + 1, nullptr);
        pool.push_back(std::move(node));
        return pool.back().get();
    };

    Node* head = make_node(-1, max_level);

    auto level_for = [&](int key) {
        const std::uint32_t hash = mix(key);
        int level = 1;
        while (level < max_level && ((hash >> (level - 1)) & 1u) != 0u) ++level;
        return level;
    };

    auto find_predecessors = [&](int key) {
        std::vector<Node*> update(static_cast<std::size_t>(max_level) + 1, head);
        Node* cur = head;
        for (int level = max_level; level >= 1; --level) {
            while (cur->next[level] != nullptr && cur->next[level]->key < key) {
                cur = cur->next[level];
            }
            update[level] = cur;
        }
        return update;
    };

    auto insert = [&](int key) {
        std::vector<Node*> update = find_predecessors(key);
        if (update[1]->next[1] != nullptr && update[1]->next[1]->key == key) return;
        const int level = level_for(key);
        Node* node = make_node(key, level);
        for (int i = 1; i <= level; ++i) {
            node->next[i] = update[i]->next[i];
            update[i]->next[i] = node;
        }
        ++per_level[static_cast<std::size_t>(level)];
        ++size;
    };

    int probes = 0;
    auto contains = [&](int key) {
        Node* cur = head;
        for (int level = max_level; level >= 1; --level) {
            while (cur->next[level] != nullptr && cur->next[level]->key < key) {
                cur = cur->next[level];
                ++probes;
            }
        }
        // TODO: 检查 cur->next[1] 是否就是目标键
        return false;
    };

    auto erase = [&](int key) {
        // TODO: 先取各层前驱，命中后逐层摘链，并更新 size 与 per_level
        (void)key;
        return false;
    };

    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        int key = 0;
        std::cin >> key;
        if (op == "INSERT") {
            insert(key);
        } else if (op == "FIND") {
            std::cout << (contains(key) ? "hit " : "miss ") << key << '\\n';
        } else if (op == "ERASE") {
            std::cout << (erase(key) ? "erased " : "absent ") << key << '\\n';
        }
    }

    int height = 0;
    for (int level = max_level; level >= 1; --level) {
        if (head->next[static_cast<std::size_t>(level)] != nullptr) {
            height = level;
            break;
        }
    }

    std::cout << "size: " << size << '\\n';
    std::cout << "height: " << height << '\\n';
    std::cout << "probes: " << probes << '\\n';
    for (int level = 1; level <= max_level; ++level) {
        std::cout << "level " << level << ": " << per_level[static_cast<std::size_t>(level)] << '\\n';
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace {

std::uint32_t mix(int key) {
    std::uint32_t x = static_cast<std::uint32_t>(key) + 0x9e3779b9u;
    x ^= x >> 16;
    x *= 0x7feb352du;
    x ^= x >> 15;
    x *= 0x846ca68bu;
    x ^= x >> 16;
    return x;
}

struct Node {
    int key = 0;
    std::vector<Node*> next;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int max_level = 0;
    int operations = 0;
    if (!(std::cin >> max_level >> operations)) return 0;
    if (max_level < 1) max_level = 1;
    if (max_level > 16) max_level = 16;

    std::vector<std::unique_ptr<Node>> pool;
    std::vector<int> per_level(static_cast<std::size_t>(max_level) + 1, 0);
    int size = 0;

    auto make_node = [&](int key, int level) {
        auto node = std::make_unique<Node>();
        node->key = key;
        node->next.assign(static_cast<std::size_t>(level) + 1, nullptr);
        pool.push_back(std::move(node));
        return pool.back().get();
    };

    Node* head = make_node(-1, max_level);

    auto level_for = [&](int key) {
        const std::uint32_t hash = mix(key);
        int level = 1;
        while (level < max_level && ((hash >> (level - 1)) & 1u) != 0u) ++level;
        return level;
    };

    auto find_predecessors = [&](int key) {
        std::vector<Node*> update(static_cast<std::size_t>(max_level) + 1, head);
        Node* cur = head;
        for (int level = max_level; level >= 1; --level) {
            while (cur->next[level] != nullptr && cur->next[level]->key < key) {
                cur = cur->next[level];
            }
            update[level] = cur;
        }
        return update;
    };

    auto insert = [&](int key) {
        std::vector<Node*> update = find_predecessors(key);
        if (update[1]->next[1] != nullptr && update[1]->next[1]->key == key) return;
        const int level = level_for(key);
        Node* node = make_node(key, level);
        for (int i = 1; i <= level; ++i) {
            node->next[i] = update[i]->next[i];
            update[i]->next[i] = node;
        }
        ++per_level[static_cast<std::size_t>(level)];
        ++size;
    };

    int probes = 0;
    auto contains = [&](int key) {
        Node* cur = head;
        for (int level = max_level; level >= 1; --level) {
            while (cur->next[level] != nullptr && cur->next[level]->key < key) {
                cur = cur->next[level];
                ++probes;
            }
        }
        return cur->next[1] != nullptr && cur->next[1]->key == key;
    };

    auto erase = [&](int key) {
        std::vector<Node*> update = find_predecessors(key);
        Node* target = update[1]->next[1];
        if (target == nullptr || target->key != key) return false;
        const int level = static_cast<int>(target->next.size()) - 1;
        for (int i = 1; i <= level; ++i) {
            if (update[static_cast<std::size_t>(i)]->next[i] == target) {
                update[static_cast<std::size_t>(i)]->next[i] = target->next[i];
            }
        }
        --per_level[static_cast<std::size_t>(level)];
        --size;
        return true;
    };

    for (int i = 0; i < operations; ++i) {
        std::string op;
        std::cin >> op;
        int key = 0;
        std::cin >> key;
        if (op == "INSERT") {
            insert(key);
        } else if (op == "FIND") {
            std::cout << (contains(key) ? "hit " : "miss ") << key << '\\n';
        } else if (op == "ERASE") {
            std::cout << (erase(key) ? "erased " : "absent ") << key << '\\n';
        }
    }

    int height = 0;
    for (int level = max_level; level >= 1; --level) {
        if (head->next[static_cast<std::size_t>(level)] != nullptr) {
            height = level;
            break;
        }
    }

    std::cout << "size: " << size << '\\n';
    std::cout << "height: " << height << '\\n';
    std::cout << "probes: " << probes << '\\n';
    for (int level = 1; level <= max_level; ++level) {
        std::cout << "level " << level << ": " << per_level[static_cast<std::size_t>(level)] << '\\n';
    }
    return 0;
}`,
      hint: "插入与删除都需要一份各层前驱数组：从最高层开始向右走，走不动就把当前节点记为该层前驱。删除时只有第 1 层命中才真正摘链，并且要逐层检查前驱的下一个节点是否就是目标，不能无脑改指针。",
      success: "你已经用概率结构换掉了重平衡，也看清了层高策略对复杂度和可复现性的双重影响。下一关把两条序列对齐成一份编辑脚本。",
      tests: [
        {
          name: "分层查找与删除",
          stdin:
            "4 10\nINSERT 4\nINSERT 7\nINSERT 13\nFIND 13\nFIND 9\nINSERT 17\nFIND 17\nFIND 4\nERASE 7\nFIND 7\n",
          expected:
            "hit 13\nmiss 9\nhit 17\nhit 4\nerased 7\nmiss 7\nsize: 3\nheight: 4\nprobes: 5\nlevel 1: 0\nlevel 2: 2\nlevel 3: 0\nlevel 4: 1\n",
        },
        {
          name: "删除后重复删除",
          stdin:
            "5 9\nINSERT 4\nINSERT 8\nINSERT 15\nINSERT 16\nFIND 8\nERASE 8\nFIND 8\nERASE 8\nERASE 15\n",
          expected:
            "hit 8\nerased 8\nmiss 8\nabsent 8\nerased 15\nsize: 2\nheight: 2\nprobes: 2\nlevel 1: 1\nlevel 2: 1\nlevel 3: 0\nlevel 4: 0\nlevel 5: 0\n",
        },
        {
          name: "空表查找与重复插入",
          stdin: "3 7\nFIND 1\nINSERT 7\nINSERT 7\nFIND 7\nERASE 99\nINSERT 7\nFIND 7\n",
          expected:
            "miss 1\nhit 7\nabsent 99\nhit 7\nsize: 1\nheight: 3\nprobes: 0\nlevel 1: 0\nlevel 2: 0\nlevel 3: 1\n",
        },
        {
          name: "综合：二十个键的层分布",
          stdin:
            "6 31\nINSERT 1\nINSERT 2\nINSERT 3\nINSERT 4\nINSERT 5\nINSERT 6\nINSERT 7\nINSERT 8\nINSERT 9\nINSERT 10\nINSERT 11\nINSERT 12\nINSERT 13\nINSERT 14\nINSERT 15\nINSERT 16\nINSERT 17\nINSERT 18\nINSERT 19\nINSERT 20\nFIND 1\nFIND 8\nFIND 13\nFIND 20\nFIND 21\nFIND 7\nFIND 16\nERASE 8\nERASE 17\nFIND 8\nFIND 17\n",
          expected:
            "hit 1\nhit 8\nhit 13\nhit 20\nmiss 21\nhit 7\nhit 16\nerased 8\nerased 17\nmiss 8\nmiss 17\nsize: 18\nheight: 5\nprobes: 24\nlevel 1: 10\nlevel 2: 5\nlevel 3: 2\nlevel 4: 0\nlevel 5: 1\nlevel 6: 0\n",
        },
        {
          name: "综合：单层跳表退化成链表",
          stdin:
            "1 11\nINSERT 10\nINSERT 20\nINSERT 30\nINSERT 40\nINSERT 50\nFIND 30\nFIND 35\nERASE 30\nFIND 30\nERASE 10\nFIND 50\n",
          expected:
            "hit 30\nmiss 35\nerased 30\nmiss 30\nerased 10\nhit 50\nsize: 3\nheight: 1\nprobes: 9\nlevel 1: 3\n",
        },
      ],
    },
  },
  {
    id: "capstone-diff",
    trackId: "capstone",
    module: "语言与算法挑战",
    chapter: "语言与算法挑战 / 序列对比",
    title: "挑战：LCS 差分与编辑脚本",
    subtitle: "把两条序列对齐成最短的增删脚本，并让平局规则完全可复现。",
    difficulty: 2,
    minutes: 32,
    tags: ["LCS", "diff", "动态规划", "编辑脚本", "回溯"],
    objectives: [
      "用后缀 LCS 表推导两个序列的最长公共子序列长度",
      "从表中回溯出只含保留、删除、插入三类操作的最短编辑脚本",
      "固定平局规则，使同一对输入永远产生同一份输出",
    ],
    concepts: [
      { type: "h", text: "差分是一次对齐" },
      {
        type: "p",
        text: "把旧文本变成新文本，最自然的描述是一串操作：保留某个词、删掉某个词、插入某个词。最少需要多少次增删，取决于两条序列有多少内容可以对齐保留；能保留的部分越多，脚本越短。这个「最多能保留多少」正是最长公共子序列，简称 LCS。",
      },
      {
        type: "p",
        text: "设旧序列长度 n、新序列长度 m、最长公共子序列长度 L，那么最短编辑脚本的长度是 n 加 m 减两倍 L：旧序列里不在公共子序列中的元素各删一次，新序列里不在其中的各插一次。每一步只处理一个元素，所以三类操作的次数直接由对齐结果决定，不需要额外的替换操作。",
      },
      {
        type: "code",
        title: "后缀表：从右下往左上填",
        code: `std::vector<std::vector<int>> lcs(n + 1, std::vector<int>(m + 1, 0));
for (int i = n - 1; i >= 0; --i) {
    for (int j = m - 1; j >= 0; --j) {
        if (left[i] == right[j]) {
            lcs[i][j] = lcs[i + 1][j + 1] + 1;
        } else {
            lcs[i][j] = std::max(lcs[i + 1][j], lcs[i][j + 1]);
        }
    }
}`,
      },
      {
        type: "p",
        text: "表里 lcs[i][j] 的含义是「旧序列从 i 开始的后缀与新序列从 j 开始的后缀」的 LCS 长度。相等时两个元素一定可以配对，取右下角加一；不等时至少要放弃一侧的一个元素，取下方与右方的较大值。这个定义让回溯可以从左上角正向走，不必先把结果反转。",
      },
      {
        type: "table",
        headers: ["操作", "含义", "对计数的影响"],
        rows: [
          ["= word", "两边都有，保留", "keep 加一"],
          ["- word", "只在旧序列里，删除", "del 加一"],
          ["+ word", "只在新序列里，插入", "ins 加一"],
        ],
      },
      {
        type: "p",
        text: "回溯规则必须写死。两个词相等时当然保留；不相等时，比较下方的 lcs[i+1][j] 与右方的 lcs[i][j+1]，谁大就沿着谁走：下方更大说明放弃旧序列当前元素不会损失公共长度，于是删除；右方更大则插入。两者相等时存在多条同样短的脚本，本挑战统一选择删除左侧，保证同一对输入只有一种输出。",
      },
      {
        type: "p",
        text: "平局规则看起来只是细节，实际决定了 diff 的可读性。同一处改动，先删后插和先插后删在行级 diff 里会呈现成完全不同的两段；如果工具在平局时随机选择，同一份提交在两次查看里可能显示不同的差异块，评审者会以为代码又变了。所有成熟的 diff 工具都会把平局策略固定下来，并写进测试用例。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不稳定的输入会制造噪声 diff",
        text: "如果分词依赖哈希表的遍历顺序、依赖未定义的并发顺序、或者依赖浮点比较，同一份内容可能每次得到不同的词序列，diff 结果自然抖动。差分之前先做归一化：统一换行符、统一空白、统一大小写策略、固定分词器版本，再把结果交给算法。否则算法再正确，输出也不可复现。",
      },
      {
        type: "p",
        text: "粒度决定了 diff 的用途。字符级 diff 适合单行内的小改动，词级 diff 适合自然语言与配置，行级 diff 最适合代码评审。行级 diff 通常还会合并相邻改动，保留上下文行，把结果切成若干块，每块标注旧起点与新起点；这就是补丁文件里那些以 @ 开头的头部信息的来源。",
      },
      {
        type: "p",
        text: "真实工具不会对任意大的文件都跑满 O(nm) 的动态规划。git 默认的 Myers 算法按编辑距离分层搜索，代价与差异大小成正比，文本几乎相同时非常快；patience diff 先找两边都只出现一次的行作为锚点，再在锚点之间递归，对代码重排特别友好；直方图 diff 用出现频率做锚点，是 git 的另一种可选策略。它们都在牺牲一部分最优性，换取规模与可读性。",
      },
      {
        type: "code",
        title: "正向回溯，边走边输出",
        code: `int i = 0;
int j = 0;
while (i < n && j < m) {
    if (left[i] == right[j]) {
        std::cout << "= " << left[i] << '\\n';
        ++i; ++j;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
        std::cout << "- " << left[i] << '\\n';
        ++i;
    } else {
        std::cout << "+ " << right[j] << '\\n';
        ++j;
    }
}`,
      },
      {
        type: "p",
        text: "这段循环结束后，至少有一条序列被走完。旧序列剩下的元素全部删除，新序列剩下的元素全部插入，不需要再查表。把这两个收尾循环写清楚，比在循环里塞各种边界判断更可靠；空序列的情况也会自然落到收尾循环里，不必单独开分支。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先把小规模做对，再谈大规模",
        text: "几千个词的输入，O(nm) 的表完全够用，代码也最容易验证。真正需要处理整仓库历史时，再换 Myers 或分治回溯；那时要解决的是内存与最坏情况，而不是这个练习里的对齐逻辑。优化之前先用一批人工构造的用例把平局与空序列跑通。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么不用编辑距离" },
      {
        type: "p",
        text: "编辑距离允许替换，把一个词换成另一个词的代价是一；而 diff 想表达的是「删掉这一行、加上那一行」，替换会被展开成一次删除加一次插入。两者在数学上可以互相转换，但对输出格式的要求不同：编辑距离只要一个数字，diff 需要具体的操作序列与对齐位置。用 LCS 描述对齐，再让替换自然展开成两条操作，得到的脚本更贴近评审者阅读补丁的方式。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "平局规则是接口的一部分",
        text: "同一对输入可能存在多条最短脚本，选哪一条不是数学问题，而是产品决策。把它写进需求、写进测试，调用方才能依赖输出的稳定性；反过来，如果只保证「最短」而不保证「唯一」，任何缓存、增量计算与人工比对都会被随机抖动干扰。",
      },
    ],
    quiz: [
      {
        q: "旧序列长度 n、新序列长度 m、最长公共子序列长度 L，最短编辑脚本包含多少次增删？",
        options: ["n + m - 2L", "n + m - L", "L", "n * m - L"],
        answer: 0,
        explanation:
          "公共子序列的每个元素都保留，旧序列剩下的 n - L 个元素各删一次，新序列剩下的 m - L 个元素各插一次，合计 n + m - 2L。",
      },
      {
        q: "回溯时两个词不相等，且下方与右方的 LCS 值相等，本挑战如何处理？",
        options: [
          "随机选择一条路径以打散结果",
          "固定删除左侧当前元素",
          "直接判定两条序列无关",
          "同时执行删除与插入",
        ],
        answer: 1,
        explanation:
          "平局说明存在多条同样短的脚本，必须固定一条才能保证输出可复现。本挑战规定下方不小于右方时删除左侧，于是平局总是走删除分支。",
      },
    ],
    interview: [
      {
        q: "git diff 的算法和这份 O(nm) 的实现差在哪里？",
        a: "这份实现求的是全局最优 LCS，代价与两个序列长度的乘积成正比。git 默认的 Myers 算法按编辑距离分层推进，代价与差异大小成正比，文本高度相似时远快于动态规划；patience 与直方图策略则先用唯一行或低频行做锚点，把问题切成小块递归求解，结果未必最短，但对代码重排更友好。它们的共同点是都固定了平局与分块规则，保证同一份输入得到同一份补丁。",
      },
      {
        q: "怎样让 diff 的输出稳定可复现？",
        a: "输入侧先归一化：换行符、行尾空白、编码、分词器版本都要固定；算法侧固定平局规则与遍历顺序，不使用哈希表遍历序或并发结果；输出侧固定分块与上下文行数。最后用一批覆盖空序列、全等、全异、多处平局的用例做回归，任何一次输出变化都能被测试捕获。",
      },
    ],
    exercise: {
      title: "词级 LCS 差分",
      brief:
        "读入两段词序列，用后缀 LCS 表求最长公共子序列，并输出一份可复现的增删脚本与统计。",
      requirements: [
        "第一行整数 n，随后 n 个词；接着一行整数 m，随后 m 个词，词之间用空白分隔",
        "所有词只含小写字母，n 与 m 都可以为零",
        "从 (0, 0) 正向回溯：两个词相等输出 = word 并同时前进",
        "不相等时比较 lcs[i + 1][j] 与 lcs[i][j + 1]，前者不小于后者就输出 - word 并只前进 i，否则输出 + word 并只前进 j",
        "任一序列先走完时，剩余元素按顺序全部输出为删除或插入",
        "最后依次输出 keep、del、ins、lcs 四行统计",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::string> left(static_cast<std::size_t>(n));
    for (std::string& word : left) std::cin >> word;

    int m = 0;
    if (!(std::cin >> m)) return 0;
    std::vector<std::string> right(static_cast<std::size_t>(m));
    for (std::string& word : right) std::cin >> word;

    std::vector<std::vector<int>> lcs(
        static_cast<std::size_t>(n) + 1,
        std::vector<int>(static_cast<std::size_t>(m) + 1, 0));
    for (int i = n - 1; i >= 0; --i) {
        for (int j = m - 1; j >= 0; --j) {
            if (left[static_cast<std::size_t>(i)] == right[static_cast<std::size_t>(j)]) {
                lcs[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)] =
                    lcs[static_cast<std::size_t>(i) + 1][static_cast<std::size_t>(j) + 1] + 1;
            } else {
                lcs[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)] =
                    std::max(lcs[static_cast<std::size_t>(i) + 1][static_cast<std::size_t>(j)],
                             lcs[static_cast<std::size_t>(i)][static_cast<std::size_t>(j) + 1]);
            }
        }
    }

    int keep = 0;
    int deleted = 0;
    int inserted = 0;
    int i = 0;
    int j = 0;
    while (i < n && j < m) {
        // TODO: 两个词相等就原样输出并同时前进；
        // TODO: 否则比较 lcs[i + 1][j] 与 lcs[i][j + 1]，大的一方决定删左还是插右，平局删左
    }
    while (i < n) {
        std::cout << "- " << left[static_cast<std::size_t>(i)] << '\\n';
        ++deleted;
        ++i;
    }
    while (j < m) {
        std::cout << "+ " << right[static_cast<std::size_t>(j)] << '\\n';
        ++inserted;
        ++j;
    }

    std::cout << "keep: " << keep << '\\n';
    std::cout << "del: " << deleted << '\\n';
    std::cout << "ins: " << inserted << '\\n';
    std::cout << "lcs: " << lcs[0][0] << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::string> left(static_cast<std::size_t>(n));
    for (std::string& word : left) std::cin >> word;

    int m = 0;
    if (!(std::cin >> m)) return 0;
    std::vector<std::string> right(static_cast<std::size_t>(m));
    for (std::string& word : right) std::cin >> word;

    std::vector<std::vector<int>> lcs(
        static_cast<std::size_t>(n) + 1,
        std::vector<int>(static_cast<std::size_t>(m) + 1, 0));
    for (int i = n - 1; i >= 0; --i) {
        for (int j = m - 1; j >= 0; --j) {
            if (left[static_cast<std::size_t>(i)] == right[static_cast<std::size_t>(j)]) {
                lcs[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)] =
                    lcs[static_cast<std::size_t>(i) + 1][static_cast<std::size_t>(j) + 1] + 1;
            } else {
                lcs[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)] =
                    std::max(lcs[static_cast<std::size_t>(i) + 1][static_cast<std::size_t>(j)],
                             lcs[static_cast<std::size_t>(i)][static_cast<std::size_t>(j) + 1]);
            }
        }
    }

    int keep = 0;
    int deleted = 0;
    int inserted = 0;
    int i = 0;
    int j = 0;
    while (i < n && j < m) {
        if (left[static_cast<std::size_t>(i)] == right[static_cast<std::size_t>(j)]) {
            std::cout << "= " << left[static_cast<std::size_t>(i)] << '\\n';
            ++keep;
            ++i;
            ++j;
        } else if (lcs[static_cast<std::size_t>(i) + 1][static_cast<std::size_t>(j)] >=
                   lcs[static_cast<std::size_t>(i)][static_cast<std::size_t>(j) + 1]) {
            std::cout << "- " << left[static_cast<std::size_t>(i)] << '\\n';
            ++deleted;
            ++i;
        } else {
            std::cout << "+ " << right[static_cast<std::size_t>(j)] << '\\n';
            ++inserted;
            ++j;
        }
    }
    while (i < n) {
        std::cout << "- " << left[static_cast<std::size_t>(i)] << '\\n';
        ++deleted;
        ++i;
    }
    while (j < m) {
        std::cout << "+ " << right[static_cast<std::size_t>(j)] << '\\n';
        ++inserted;
        ++j;
    }

    std::cout << "keep: " << keep << '\\n';
    std::cout << "del: " << deleted << '\\n';
    std::cout << "ins: " << inserted << '\\n';
    std::cout << "lcs: " << lcs[0][0] << '\\n';
    return 0;
}`,
      hint: "先填后缀表，再从左上角正向走：相等对角走，不等时比较下方与右方。收尾的两个循环负责把剩余元素全部输出，空序列的情况也会被它们覆盖。",
      success: "你已经能生成一份最短且唯一的编辑脚本，也看清了平局规则为什么必须写进契约。下一关把频率换成码长，用更少的比特表示同一段文本。",
      tests: [
        {
          name: "替换与保留交错",
          stdin: "5\nthe quick brown fox jumps\n5\nthe slow brown fox leaps\n",
          expected:
            "= the\n- quick\n+ slow\n= brown\n= fox\n- jumps\n+ leaps\nkeep: 3\ndel: 2\nins: 2\nlcs: 3\n",
        },
        {
          name: "纯插入",
          stdin: "3\na b c\n5\na x b y c\n",
          expected: "= a\n+ x\n= b\n+ y\n= c\nkeep: 3\ndel: 0\nins: 2\nlcs: 3\n",
        },
        {
          name: "完全无关",
          stdin: "3\nred green blue\n3\ncyan magenta black\n",
          expected:
            "- red\n- green\n- blue\n+ cyan\n+ magenta\n+ black\nkeep: 0\ndel: 3\nins: 3\nlcs: 0\n",
        },
        {
          name: "综合：平局优先删除",
          stdin: "2\na b\n2\nb a\n",
          expected: "- a\n= b\n+ a\nkeep: 1\ndel: 1\nins: 1\nlcs: 1\n",
        },
        {
          name: "综合：旧序列为空",
          stdin: "0\n3\nalpha beta gamma\n",
          expected: "+ alpha\n+ beta\n+ gamma\nkeep: 0\ndel: 0\nins: 3\nlcs: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-compress",
    trackId: "capstone",
    module: "语言与算法挑战",
    chapter: "语言与算法挑战 / 熵编码",
    title: "挑战：哈夫曼编码与码长预算",
    subtitle: "按频率分配变长码字，把最贵的比特留给最稀缺的字符。",
    difficulty: 3,
    minutes: 35,
    tags: ["哈夫曼", "前缀码", "优先队列", "熵", "压缩"],
    objectives: [
      "用优先队列自底向上构造哈夫曼树，并把树映射成前缀码",
      "解释前缀码与二叉树的对应关系，以及贪心合并为什么最优",
      "统计加权码长并与熵、定长编码做对比",
    ],
    concepts: [
      { type: "h", text: "让常见的字符少花比特" },
      {
        type: "p",
        text: "定长编码给每个字符八位，不管它出现多少次。文本里字符频率往往极不均匀，空格与元音远多于生僻字母，把每个字符都按八位处理等于浪费。变长编码的思路很直接：频率高的字符给短码字，频率低的给长码字，只要码字平均长度足够短，总量就会下降。",
      },
      {
        type: "p",
        text: "变长编码的前提是能无歧义地解码。若 a 的码字是 0、b 是 01，读到 0 时无法确定是 a 还是 b 的开头。前缀码要求任何码字都不是另一个码字的前缀，于是解码器可以逐位读、一旦匹配到某个码字就立刻输出，不会误判。前缀码与二叉树一一对应：左分支记 0，右分支记 1，码字就是从根到叶子的路径，叶子之间天然不存在前缀关系。",
      },
      {
        type: "code",
        title: "节点与优先队列",
        code: `struct Node {
    long long freq = 0;
    int min_symbol = 0;   // 子树里最小的字符，用于平局定序
    int left = -1;
    int right = -1;
};

struct Compare {
    const std::vector<Node>* nodes = nullptr;
    bool operator()(int a, int b) const {
        const Node& x = (*nodes)[a];
        const Node& y = (*nodes)[b];
        if (x.freq != y.freq) return x.freq > y.freq;
        return x.min_symbol > y.min_symbol;
    }
};`,
      },
      {
        type: "p",
        text: "构造过程是自底向上的贪心：把每个出现的字符做成叶子，按频率放进小顶堆；每次取出频率最小的两个节点，合并成一个新节点，频率相加，再放回堆里。重复到堆里只剩一个节点，它就是根。每合并一次，树高一增，两个被合并的子树里所有叶子码长都加一，这正是把更稀有的字符压到更深处的过程。",
      },
      {
        type: "table",
        headers: ["字符", "频率", "码字", "码长"],
        rows: [
          ["a", "3", "0", "1"],
          ["b", "2", "11", "2"],
          ["c", "1", "10", "2"],
          ["合计", "6", "—", "加权 9 位"],
        ],
      },
      {
        type: "p",
        text: "贪心为什么最优，可以用交换论证说明。在任意一棵最优前缀树里，频率最小的两个字符一定可以放在最深的一层：把更深、频率更大的叶子与它们交换，加权码长不会增加。于是先把这两个最深的叶子合并成一个整体，问题规模减一，归纳下去就得到哈夫曼树。这个论证依赖三个前提：字符之间独立、按单个符号编码、频率已知。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "平局不定序，码表就不稳定",
        text: "频率相同的节点谁先出堆，会直接改变树的形状，进而改变每个字符的码字。如果比较器只比较频率，堆的内部顺序取决于实现细节，同一份输入可能生成不同的码表，测试与增量压缩都会失效。这里把子树中最小字符作为第二关键字，让每个节点的排序键唯一，码表就完全确定。",
      },
      {
        type: "p",
        text: "衡量压缩效果有两个基准。一个是定长编码的八位每字符，也就是原始比特数；另一个是信息熵，等于负的频率占比乘以以二为底的对数再求和，它给出任何前缀码都无法突破的下界。哈夫曼编码的期望码长满足「不小于熵、且小于熵加一」的夹逼关系，所以它是最优的前缀码，但通常仍比熵多出不到一位。",
      },
      {
        type: "code",
        title: "码字来自路径，不来自频率",
        code: `std::vector<std::string> code(nodes.size());
std::vector<std::pair<int, std::string>> stack{{root, ""}};
while (!stack.empty()) {
    auto [index, prefix] = stack.back();
    stack.pop_back();
    const Node& node = nodes[index];
    if (node.left < 0) {            // 叶子
        code[index] = prefix.empty() ? "0" : prefix;
        continue;
    }
    stack.push_back({node.right, prefix + "1"});
    stack.push_back({node.left, prefix + "0"});
}`,
      },
      {
        type: "p",
        text: "只有一个不同字符时，哈夫曼树退化成单个叶子，没有任何分支。数学上的码字是空串，但空串无法解码，也无法计算长度，所以工程上固定写成 0 并把码长记为一。这个特例也提醒我们：编码方案要对退化输入给出明确约定，而不是依赖树的形状碰巧正确。",
      },
      {
        type: "p",
        text: "码长还能进一步压缩。规范哈夫曼只要求同一码长内的码字按字符顺序递增，于是码表只需存每个字符的码长，解码器可以重建整张表；许多格式还会限制最大码长，避免极端偏斜的频率产生超长码字。自适应哈夫曼在编码过程中同步更新频率与树，不需要预先扫描，适合流式数据。",
      },
      {
        type: "p",
        text: "真实压缩器很少只用裸哈夫曼。DEFLATE 先做 LZ77 匹配，再对长度与距离做哈夫曼；JPEG 对量化后的系数做游程加哈夫曼；算术编码与 ANS 把整条消息映射成一个分数或一个状态，能逼近熵而不受「整数位码长」的限制。它们共同的思路是：先消除重复，再按统计分布分配比特。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先算熵，再决定值不值得",
        text: "频率接近均匀时，哈夫曼的相对收益很小，甚至因为要保存码表而净亏；只有少数符号占主导时才有明显压缩空间。实现之前先算熵与频率分布，估算理论下界和码表开销，再决定用定长、哈夫曼还是更重的方案。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：哈夫曼编码为什么是最优前缀码" },
      {
        type: "p",
        text: "核心是两条交换性质。第一，频率最小的字符一定可以放在最深的一层，因为把更深的叶子与它交换只会让加权和变小或不变。第二，最深的两个叶子是兄弟，把它们替换成频率最小的两个字符，树的结构不变，代价不增。于是可以把最小两个字符合并成一个虚拟字符，问题规模减一，归纳得到贪心构造的最优性。注意它只对「按符号、独立、静态频率」这一类编码成立；一旦允许按上下文建模，算术编码与基于神经网络的模型可以做得更好。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "最优不等于最实用",
        text: "哈夫曼在给定频率下最优，但码表要随数据一起传输，长块还会遇到频率漂移。实际格式通常划分成小块、每块重建码表，或者改用自适应与 ANS：牺牲一点理论最优，换取流式处理、随机访问与更小的元数据开销。",
      },
    ],
    quiz: [
      {
        q: "前缀码要求所有码字满足什么性质？",
        options: [
          "任何码字都不是另一个码字的前缀",
          "所有码字长度必须相同",
          "码字必须按字符顺序递增",
          "频率高的字符码字必须更长",
        ],
        answer: 0,
        explanation:
          "只有保证没有码字是别人的前缀，解码器才能从左到右逐位匹配、命中即输出。码长相同是定长编码的特例，按字符递增是规范哈夫曼的附加约定，都不是前缀码的必要条件。",
      },
      {
        q: "输入只有一个不同字符，例如 zzzzzzzz，本挑战的码字与 bits 是多少？",
        options: [
          "码字 0，bits 为 8",
          "码字 1，bits 为 8",
          "码字 0，bits 为 64",
          "空码字，bits 为 0",
        ],
        answer: 0,
        explanation:
          "单叶子树的码字固定为 0、码长记为一，八个字符共八位；原始比特是六十四位，压缩收益来自这个约定而不是树的分支。",
      },
    ],
    interview: [
      {
        q: "哈夫曼编码与算术编码的区别是什么？",
        a: "哈夫曼给每个符号分配整数位的码字，码长期望至少比熵多出零到一位；算术编码把整条消息映射到区间内的一个分数，可以用接近熵的位数表示，代价是必须顺序处理、随机访问困难。工程上还有 ANS，用整数状态实现接近熵的效果并支持并行。选择取决于是否需要随机访问、能否接受码表开销、以及数据是否流式到达。",
      },
      {
        q: "解码器如何知道每个字符的码字？规范哈夫曼解决了什么问题？",
        a: "解码器必须拿到码表，或者从码长重建码表。直接把码字写进码表要占不少空间；规范哈夫曼约定同一码长内的码字按字符顺序连续递增，于是只需存每个字符的码长，解码器扫描一遍就能重建完整码表。它还让解码可以用查表加速，并方便限制最大码长、构造受限哈夫曼树。",
      },
    ],
    exercise: {
      title: "哈夫曼码表与比特预算",
      brief:
        "读入一个只含小写字母的字符串，构造哈夫曼树，按字母升序输出码字，并给出加权码长与原始比特数。",
      requirements: [
        "读入一个不含空白的字符串，只统计 a 到 z 的出现次数",
        "每次从堆中取出排序键最小的两个节点，排序键先比频率、再比子树最小字符",
        "先取出的节点作为左子树，码字追加 0；后取出的作为右子树，码字追加 1",
        "只有一个不同字符时，码字固定为 0，码长按一计算",
        "按字母升序每行输出「字符 码字」，只输出出现过的字符",
        "最后输出 bits 为各字符频率乘码长之和，raw 为字符串长度乘八",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <queue>
#include <string>
#include <utility>
#include <vector>

namespace {

struct Node {
    long long freq = 0;
    int min_symbol = 0;
    int left = -1;
    int right = -1;
};

struct Compare {
    const std::vector<Node>* nodes = nullptr;

    bool operator()(int a, int b) const {
        const Node& x = (*nodes)[static_cast<std::size_t>(a)];
        const Node& y = (*nodes)[static_cast<std::size_t>(b)];
        if (x.freq != y.freq) return x.freq > y.freq;
        return x.min_symbol > y.min_symbol;
    }
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string text;
    if (!(std::cin >> text)) return 0;

    std::vector<long long> freq(26, 0);
    for (char ch : text) {
        if (ch >= 'a' && ch <= 'z') ++freq[static_cast<std::size_t>(ch - 'a')];
    }

    std::vector<Node> nodes;
    std::priority_queue<int, std::vector<int>, Compare> heap{Compare{&nodes}};
    std::vector<int> leaf(26, -1);
    for (int symbol = 0; symbol < 26; ++symbol) {
        if (freq[static_cast<std::size_t>(symbol)] == 0) continue;
        leaf[static_cast<std::size_t>(symbol)] = static_cast<int>(nodes.size());
        nodes.push_back(Node{freq[static_cast<std::size_t>(symbol)], symbol, -1, -1});
        heap.push(static_cast<int>(nodes.size()) - 1);
    }

    if (nodes.empty()) {
        std::cout << "bits: 0\\n";
        std::cout << "raw: 0\\n";
        return 0;
    }

    // TODO: 每次弹出频率最小的两个节点，合并成新节点后压回堆，直到堆里只剩一个根
    const int root = heap.top();

    std::vector<std::string> code(nodes.size());
    if (nodes[static_cast<std::size_t>(root)].left < 0) {
        code[static_cast<std::size_t>(root)] = "0";
    }
    // TODO: 从根开始遍历，左子树追加 0、右子树追加 1，走到叶子时把码字写进 code

    long long bits = 0;
    for (int symbol = 0; symbol < 26; ++symbol) {
        const std::size_t index = static_cast<std::size_t>(symbol);
        if (freq[index] == 0) continue;
        const std::string& symbol_code = code[static_cast<std::size_t>(leaf[index])];
        std::cout << static_cast<char>('a' + symbol) << ' ' << symbol_code << '\\n';
        bits += freq[index] * static_cast<long long>(symbol_code.size());
    }

    std::cout << "bits: " << bits << '\\n';
    std::cout << "raw: " << static_cast<long long>(text.size()) * 8 << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <queue>
#include <string>
#include <utility>
#include <vector>

namespace {

struct Node {
    long long freq = 0;
    int min_symbol = 0;
    int left = -1;
    int right = -1;
};

struct Compare {
    const std::vector<Node>* nodes = nullptr;

    bool operator()(int a, int b) const {
        const Node& x = (*nodes)[static_cast<std::size_t>(a)];
        const Node& y = (*nodes)[static_cast<std::size_t>(b)];
        if (x.freq != y.freq) return x.freq > y.freq;
        return x.min_symbol > y.min_symbol;
    }
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string text;
    if (!(std::cin >> text)) return 0;

    std::vector<long long> freq(26, 0);
    for (char ch : text) {
        if (ch >= 'a' && ch <= 'z') ++freq[static_cast<std::size_t>(ch - 'a')];
    }

    std::vector<Node> nodes;
    std::priority_queue<int, std::vector<int>, Compare> heap{Compare{&nodes}};
    std::vector<int> leaf(26, -1);
    for (int symbol = 0; symbol < 26; ++symbol) {
        if (freq[static_cast<std::size_t>(symbol)] == 0) continue;
        leaf[static_cast<std::size_t>(symbol)] = static_cast<int>(nodes.size());
        nodes.push_back(Node{freq[static_cast<std::size_t>(symbol)], symbol, -1, -1});
        heap.push(static_cast<int>(nodes.size()) - 1);
    }

    if (nodes.empty()) {
        std::cout << "bits: 0\\n";
        std::cout << "raw: 0\\n";
        return 0;
    }

    while (heap.size() > 1) {
        const int a = heap.top();
        heap.pop();
        const int b = heap.top();
        heap.pop();
        const int merged = static_cast<int>(nodes.size());
        nodes.push_back(Node{nodes[static_cast<std::size_t>(a)].freq + nodes[static_cast<std::size_t>(b)].freq,
                             std::min(nodes[static_cast<std::size_t>(a)].min_symbol,
                                      nodes[static_cast<std::size_t>(b)].min_symbol),
                             a, b});
        heap.push(merged);
    }

    const int root = heap.top();
    std::vector<std::string> code(nodes.size());
    std::vector<std::pair<int, std::string>> stack;
    stack.push_back({root, ""});
    while (!stack.empty()) {
        const std::pair<int, std::string> item = stack.back();
        stack.pop_back();
        const Node& node = nodes[static_cast<std::size_t>(item.first)];
        if (node.left < 0 && node.right < 0) {
            code[static_cast<std::size_t>(item.first)] = item.second.empty() ? "0" : item.second;
            continue;
        }
        stack.push_back({node.right, item.second + "1"});
        stack.push_back({node.left, item.second + "0"});
    }

    long long bits = 0;
    for (int symbol = 0; symbol < 26; ++symbol) {
        const std::size_t index = static_cast<std::size_t>(symbol);
        if (freq[index] == 0) continue;
        const std::string& symbol_code = code[static_cast<std::size_t>(leaf[index])];
        std::cout << static_cast<char>('a' + symbol) << ' ' << symbol_code << '\\n';
        bits += freq[index] * static_cast<long long>(symbol_code.size());
    }

    std::cout << "bits: " << bits << '\\n';
    std::cout << "raw: " << static_cast<long long>(text.size()) * 8 << '\\n';
    return 0;
}`,
      hint: "合并时把新节点的 min_symbol 取两个子树的最小值，比较器先比频率再比它，码表就唯一。遍历树时先压右子树再压左子树，弹出的顺序才是从左到右，但这不影响码字本身，只影响遍历的次序。",
      success: "你已经把频率分布变成了具体的码表，也能用熵判断压缩收益的天花板。下一关把堆换成固定大小，处理不会一次到齐的数据流。",
      tests: [
        {
          name: "三个字符的偏斜频率",
          stdin: "aaabbc\n",
          expected: "a 0\nb 11\nc 10\nbits: 9\nraw: 48\n",
        },
        {
          name: "单一字符",
          stdin: "zzzzzzzz\n",
          expected: "z 0\nbits: 8\nraw: 64\n",
        },
        {
          name: "四个字符等频率",
          stdin: "abcd\n",
          expected: "a 00\nb 01\nc 10\nd 11\nbits: 8\nraw: 32\n",
        },
        {
          name: "综合：嵌套树的码长差异",
          stdin: "mississippi\n",
          expected: "i 11\nm 100\np 101\ns 0\nbits: 21\nraw: 88\n",
        },
        {
          name: "综合：七级频率阶梯",
          stdin: "aaaaaaaaaaaabbbbbbbcccccddddeeeffg\n",
          expected:
            "a 11\nb 01\nc 101\nd 100\ne 000\nf 0011\ng 0010\nbits: 86\nraw: 272\n",
        },
      ],
    },
  },
  {
    id: "capstone-topk",
    trackId: "capstone",
    module: "语言与算法挑战",
    chapter: "语言与算法挑战 / 流式统计",
    title: "挑战：流式第 K 大与固定大小堆",
    subtitle: "用 k 个格子的门槛挡住长流，每一步都能立刻回答当前第 K 大。",
    difficulty: 2,
    minutes: 30,
    tags: ["Top-K", "小顶堆", "流式", "优先队列", "多重集"],
    objectives: [
      "用小顶堆维护当前最大的 k 个元素，并说明堆顶为什么就是第 k 大",
      "在数据逐个到达时输出当前第 k 大，处理不足 k 个的前缀",
      "比较堆、全排序与快速选择在不同 k 与 n 比例下的代价",
    ],
    concepts: [
      { type: "h", text: "只要第 K 名，不必排好全部" },
      {
        type: "p",
        text: "求前 k 大最直接的办法是全部排序再取前 k 个，代价是 n log n，还需要把 n 个元素都放进内存。但真正需要的只是「当前最大的 k 个」这一小块状态，剩下的元素一旦确认挤不进前 k，就可以立刻丢掉。堆正好提供这种固定大小的门槛结构。",
      },
      {
        type: "p",
        text: "维护一个大小为 k 的小顶堆：堆顶是这 k 个元素里最小的那个。对第 k 大而言，堆顶就是答案，因为堆里恰好是最大的 k 个，而它们之中最小的那个正好排在第 k 位。新元素到来时先压入堆，堆大小超过 k 就弹出堆顶；被弹出的元素一定是当前 k+1 个候选里最小的，弹出它不会影响前 k 大。",
      },
      {
        type: "code",
        title: "小顶堆就是门槛",
        code: `std::priority_queue<int, std::vector<int>, std::greater<int>> heap;
for (int i = 0; i < n; ++i) {
    int value = 0;
    std::cin >> value;
    heap.push(value);
    if (static_cast<int>(heap.size()) > k) heap.pop();
    std::cout << (static_cast<int>(heap.size()) == k ? heap.top() : -1) << '\\n';
}`,
      },
      {
        type: "p",
        text: "为什么必须是小顶堆而不是大顶堆，是这道题最容易答错的地方。若用大顶堆保存 k 个元素，堆顶是这 k 个里最大的，它回答的是第 k 小而不是第 k 大；而且新元素与堆顶比较时，你无法判断它是否应该进入前 k。小顶堆的堆顶是「进入前 k 的最低门槛」，比门槛大才值得替换，这个判断只需要一次比较。",
      },
      {
        type: "table",
        headers: ["场景", "堆内元素", "每步输出"],
        rows: [
          ["k 等于 1", "当前最大值", "读到就输出最大值"],
          ["k 等于 n", "全部元素", "读满后输出当前最小值"],
          ["k 大于 n", "始终不足 k 个", "每步输出 -1，最后降序输出全部"],
          ["存在重复值", "按多重集计数", "重复值各自占一个名额"],
        ],
      },
      {
        type: "p",
        text: "重复值要按多重集处理：三个 9 就是三个名额，不能被去重压成一个。堆天然支持这一点，压入三次就占三个位置。若题目要求「第 k 大的不同值」，那就得先去重或改用有序集合，语义完全不同，必须在接口上写清楚。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "k 的边界决定输出格式",
        text: "k 为零或负数没有意义，应当拒绝或按一处理；k 大于元素个数时，第 k 大不存在，需要用约定的哨兵值表示，并在最后把已有的元素全部按降序输出。很多实现只在 k 小于等于 n 时正确，一遇到短流就越界或输出垃圾，测试必须覆盖这几种边界。",
      },
      {
        type: "p",
        text: "流式语义是这个挑战的核心：每读入一个元素就输出一次当前第 k 大，而不是等全部读完再算。这让算法无法回头重排，也让「当前」这个词有了明确含义。监控系统里的 P99 延迟、广告系统的实时热搜、风控里的高频 IP，都是这种形态：数据不断到达，答案必须随时可用。",
      },
      {
        type: "p",
        text: "离线场景还有另一种选择：快速选择。它借用快速排序的分区思想，期望 O(n) 时间就能把第 k 大放到正确位置，不需要维护堆。代价是需要随机访问全部数据、会修改输入、最坏情况退化到平方级。数据能一次性放进内存且只问一次时，快速选择通常更快；数据是流、需要持续回答、或者 k 远小于 n 时，堆更合适。",
      },
      {
        type: "code",
        title: "最后把堆摊平成降序结果",
        code: `std::vector<int> top;
while (!heap.empty()) {
    top.push_back(heap.top());   // 小顶堆弹出的是升序
    heap.pop();
}

std::cout << "top:";
for (auto it = top.rbegin(); it != top.rend(); ++it) std::cout << ' ' << *it;
std::cout << '\\n';`,
      },
      {
        type: "p",
        text: "分布式环境下，Top-K 通常分两步：每个分片各自维护一个大小为 k 的堆，再把各分片的候选合并成新的堆。因为全局前 k 一定落在各分片前 k 的并集里，这个归并是精确的，不会丢结果。分片数很多时，中间结果有分片数乘 k 个元素，仍远小于全量数据。",
      },
      {
        type: "p",
        text: "并列名次与输出稳定性也值得提前约定。按多重集计数时不存在并列问题；若要求「第 k 大的不同值」，就要说明并列的名额怎么算。把排序键、并列规则、哨兵值写进接口，调用方才能依赖结果，否则同一份数据在不同实现上会给出不同的前 k 名顺序。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先看 k 与 n 的比例",
        text: "k 接近 n 时，堆的每次操作都是 log k，整体接近 n log n，还不如直接排序；k 很小而 n 很大时，堆的 O(n log k) 几乎是线性，优势明显。选型前先估一下这两个量级，再决定堆、排序还是快速选择。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么堆的复杂度是 O(n log k)" },
      {
        type: "p",
        text: "每次压入与弹出都是 O(log k)，因为堆的高度是 log k；n 个元素各做一次压入，最多各做一次弹出，所以总代价是 O(n log k)，额外空间是 O(k)。k 远小于 n 时，log k 近似常数，整体接近 O(n)；k 等于 n 时退化为 O(n log n)，与全排序同阶，但常数更大、还多了一次次弹出。这个分析也解释了为什么不能无脑用堆：k 很大时它并不划算。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "堆是流式场景的唯一稳妥选择",
        text: "数据只能顺序读一遍、不能回放时，快速选择无从下手；堆只需要保存 k 个元素，读完就能给出答案。反过来，若数据可以反复访问且只问一次，快速选择的期望线性更诱人。先确认数据能不能回放，再谈复杂度。",
      },
    ],
    quiz: [
      {
        q: "维护当前最大的 k 个元素、随时回答第 k 大，应该用哪种堆？",
        options: [
          "小顶堆，堆顶就是当前第 k 大",
          "大顶堆，堆顶就是当前第 k 大",
          "两种都可以，结果相同",
          "必须用有序数组，堆做不到",
        ],
        answer: 0,
        explanation:
          "小顶堆的堆顶是堆内最小值，而堆内恰好是最大的 k 个，所以堆顶就是第 k 大；大顶堆的堆顶是这 k 个里最大的，回答的是第 k 小，逻辑正好相反。",
      },
      {
        q: "k 大于元素个数时，本挑战的输出约定是什么？",
        options: [
          "程序应报错退出",
          "每步输出 -1，最后按降序输出全部元素",
          "自动把 k 调整为元素个数并照常输出",
          "输出 0 作为哨兵",
        ],
        answer: 1,
        explanation:
          "第 k 大不存在，用 -1 表示当前无法回答；最终结果仍要把已有的元素按降序全部输出，而不是丢掉。约定写清楚，调用方才能安全处理短流。",
      },
    ],
    interview: [
      {
        q: "一亿个数里找最大的 100 个，内存放不下，怎么做？",
        a: "顺序扫描，维护一个大小为 100 的小顶堆：新数比堆顶大就替换并下沉，否则直接丢弃。内存只需 100 个元素，时间是一次遍历加少量对数级调整。若数据分布在多个文件或机器上，各分片先算出本地前 100，再把所有候选合并成最终前 100；全局前 100 一定在候选并集里，结果是精确的。",
      },
      {
        q: "堆和快速选择分别适合什么场景？",
        a: "数据能全部放进内存、只问一次、且不介意修改输入时，快速选择的期望线性更快；数据是流、需要持续回答、k 远小于 n、或者内存放不下全量时，固定大小的堆更合适。还要考虑最坏情况：快速选择在最坏分区下会退化到平方级，堆则有稳定的 O(n log k) 上界。",
      },
    ],
    exercise: {
      title: "流式第 K 大",
      brief:
        "读入 n 个整数与 k，每读一个数就输出当前第 k 大（不足 k 个时输出 -1），最后输出降序的前 k 个。",
      requirements: [
        "第一行两个整数 n 与 k，k 小于一按一处理",
        "第二行 n 个整数，允许负数与重复值，重复值按多重集各占一个名额",
        "每读入一个数，若已读数量不少于 k，输出当前第 k 大，否则输出 -1",
        "所有输出各占一行，顺序与读入顺序一致",
        "最后一行输出 top: 加降序排列的前 k 个，不足 k 个时输出全部",
      ],
      starter: `#include <functional>
#include <iostream>
#include <queue>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    int k = 0;
    if (!(std::cin >> n >> k)) return 0;
    if (k < 1) k = 1;

    std::priority_queue<int, std::vector<int>, std::greater<int>> heap;
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        // TODO: 把 value 压入堆，堆大小超过 k 时弹出堆顶
        // TODO: 堆大小等于 k 时输出堆顶，否则输出 -1
    }

    std::vector<int> top;
    top.reserve(heap.size());
    while (!heap.empty()) {
        top.push_back(heap.top());
        heap.pop();
    }

    std::cout << "top:";
    for (auto it = top.rbegin(); it != top.rend(); ++it) std::cout << ' ' << *it;
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <functional>
#include <iostream>
#include <queue>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    int k = 0;
    if (!(std::cin >> n >> k)) return 0;
    if (k < 1) k = 1;

    std::priority_queue<int, std::vector<int>, std::greater<int>> heap;
    std::vector<int> values;
    values.reserve(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        heap.push(value);
        if (static_cast<int>(heap.size()) > k) heap.pop();
        std::cout << (static_cast<int>(heap.size()) == k ? heap.top() : -1) << '\\n';
    }

    std::vector<int> top;
    top.reserve(heap.size());
    while (!heap.empty()) {
        top.push_back(heap.top());
        heap.pop();
    }

    std::cout << "top:";
    for (auto it = top.rbegin(); it != top.rend(); ++it) std::cout << ' ' << *it;
    std::cout << '\\n';
    return 0;
}`,
      hint: "压入后用堆大小与 k 比较：超过 k 就 pop，等于 k 时 top 就是答案。最后把堆逐个弹出得到升序序列，反向打印就是降序。",
      success: "你已经把「随时回答」压缩成 k 个格子的状态，也看清了堆顶门槛与多重集语义的关系。下一关把元素换成任务，让时间沿依赖边传播。",
      tests: [
        {
          name: "基本流式第 K 大",
          stdin: "6 3\n5 1 9 3 9 2\n",
          expected: "-1\n-1\n1\n3\n5\n5\ntop: 9 9 5\n",
        },
        {
          name: "只取最大值",
          stdin: "4 1\n4 4 2 7\n",
          expected: "4\n4\n4\n7\ntop: 7\n",
        },
        {
          name: "K 大于元素个数",
          stdin: "3 5\n8 6 7\n",
          expected: "-1\n-1\n-1\ntop: 8 7 6\n",
        },
        {
          name: "综合：负数与重复值",
          stdin: "10 4\n7 -3 7 0 -9 12 7 5 -3 2\n",
          expected:
            "-1\n-1\n-1\n-3\n-3\n0\n7\n7\n7\n7\ntop: 12 7 7 7\n",
        },
        {
          name: "综合：波动长流的门槛变化",
          stdin: "12 5\n-5 -2 1 4 7 10 -4 -1 2 5 8 11\n",
          expected:
            "-1\n-1\n-1\n-1\n-5\n-2\n-2\n-1\n1\n2\n4\n5\ntop: 11 10 8 7 5\n",
        },
      ],
    },
  },
  {
    id: "capstone-scheduler",
    trackId: "capstone",
    module: "语言与算法挑战",
    chapter: "语言与算法挑战 / 依赖调度",
    title: "挑战：依赖图调度与关键路径",
    subtitle: "让时间沿依赖边传播，算出每个任务的最早开始与整个工程的最短工期。",
    difficulty: 3,
    minutes: 38,
    tags: ["DAG", "拓扑排序", "关键路径", "调度", "Kahn"],
    objectives: [
      "用入度表与优先队列生成确定的拓扑序",
      "把最早开始时间写成前驱完成时间的最大值，并算出总工期",
      "识别环依赖，并说明关键路径为什么决定工期下界",
    ],
    concepts: [
      { type: "h", text: "谁先谁后是一张图" },
      {
        type: "p",
        text: "把每个任务看成图上的一个节点，把「A 必须在 B 之前完成」看成一条从 A 指向 B 的有向边，调度问题就变成图上的时间传播。依赖关系必须无环，否则这些任务永远无法开始：A 等 B、B 等 A，谁也不能先动。这样的图叫有向无环图，简称 DAG。",
      },
      {
        type: "p",
        text: "拓扑序是节点的一个线性排列，保证每条边的起点都排在终点之前。只要图无环，拓扑序一定存在，而且通常不止一个：没有任何依赖关系的两个任务谁先谁后都合法。所以调度算法除了要正确，还要有一条固定的排序规则，否则同一张图在不同运行里会给出不同的执行顺序，测试与回放都失去意义。",
      },
      {
        type: "p",
        text: "有了拓扑序，时间就可以逐点推导。一个任务的最早开始时间等于它所有前驱完成时间的最大值：必须等所有前置任务都结束，它才能开始；完成时间等于开始时间加工期。整个工程的工期就是所有完成时间的最大值。这条递推本质上是 DAG 上的最长路径，因为任何一个任务的开始时间，都由它最长的那条前置链决定。",
      },
      {
        type: "code",
        title: "Kahn：从入度为零的节点出发",
        code: `std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
for (int task = 1; task <= n; ++task) {
    if (indegree[task] == 0) ready.push(task);
}

while (!ready.empty()) {
    const int task = ready.top();
    ready.pop();
    finish[task] = start[task] + duration[task];
    for (int follower : next[task]) {
        start[follower] = std::max(start[follower], finish[task]);
        if (--indegree[follower] == 0) ready.push(follower);
    }
}`,
      },
      {
        type: "p",
        text: "这段循环同时完成两件事：拓扑排序与时间传播。入度为零意味着所有前驱都已处理完，此时它的 start 已经收到所有前驱的完成时间，可以定稿。处理完一个节点后，把它的完成时间推给每个后继，并把后继的入度减一；减到零就说明后继也准备好了，可以进就绪队列。",
      },
      {
        type: "p",
        text: "优先队列让输出确定。就绪集合里可能同时躺着多个任务，如果按编号最小优先取出，同一张图每次都会得到同一个拓扑序与同一份输出。这个规则本身没有性能含义，它是可复现性契约：换规则可以，但必须写进需求，并让测试跟着改。",
      },
      {
        type: "table",
        headers: ["模型", "假设", "能回答的问题"],
        rows: [
          ["纯拓扑排序", "只关心先后", "执行顺序是否合法"],
          ["关键路径", "并行度不限", "最短工期与每个任务的最早开始"],
          ["资源受限调度", "机器或人力有限", "在约束下接近最优的安排"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "环形依赖不会自己暴露",
        text: "Kahn 循环正常结束并不代表图是 DAG：环上的节点入度永远减不到零，它们只是从未进入就绪队列。必须比较已处理数量与节点总数，或者事后扫描入度表，才能确认是否存在环。更友好的报错还应给出环上的具体节点，否则用户只能对着几千行依赖猜。",
      },
      {
        type: "p",
        text: "总工期由关键路径决定：从某个入口到某个出口、路径上工期之和最大的那条链。关键路径上的任务一旦延迟一天，整个工程就延迟一天；非关键任务有松弛时间，晚一点开始也不影响总工期。这个结论直接指导优化：想让工程更快，只能压缩关键路径，去优化一条本来就有富余的分支毫无意义。",
      },
      {
        type: "p",
        text: "关键路径假设并行度无限，现实中机器、人力、带宽都是有限的。资源受限调度要决定「现在让哪个就绪任务先跑」，常见启发式有最短工期优先、关键路径优先、最早截止时间优先。它们都只能给出近似解，而且可能出现优先级反转：低优先级任务占着资源不放，把高优先级任务堵在门口。",
      },
      {
        type: "p",
        text: "这套模型在工程里随处可见。make 与 Bazel 按依赖图决定编译顺序，并靠时间戳或内容哈希判断哪些目标需要重建；任务队列系统把作业组织成 DAG，失败时只重跑受影响的下游；数据平台按依赖触发每日任务；编译器把优化 pass 之间的前置条件也写成依赖。它们的共同难点不是排序本身，而是依赖发现得晚、依赖会动态变化。",
      },
      {
        type: "p",
        text: "真实依赖常常在运行时才完整。C 语言的头文件依赖要预处理后才知道，构建系统于是先跑一次依赖扫描，再增量修正图；微服务之间的调用依赖靠链路追踪观测，而不是靠声明。图一旦变化，之前算好的关键路径就失效，所以调度器需要支持增量重算，而不是每次从头构建。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先算关键路径，再谈资源约束",
        text: "关键路径给出的是理论下界，任何调度都不可能比它更快。先算出这个下界与每个任务的松弛时间，再引入机器数量做模拟，才能判断是资源不足还是依赖链太长。跳过这一步直接调启发式，很容易把优化花在本来就不是瓶颈的分支上。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么不用反复扫描入度" },
      {
        type: "p",
        text: "每轮扫描所有节点找入度为零者，复杂度是 O(V) 一轮，最多 V 轮，总计 O(V 平方)，边多时还要加上遍历边的开销。Kahn 用一次建图把所有入度为零的节点放进队列，之后每个节点入队出队各一次、每条边被检查一次，总代价 O(V + E)。代价是需要额外的入度数组与邻接表，但对任何非玩具规模的图都值得。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "报错要指出环，而不只是说「有环」",
        text: "检测到环之后，从任意一个入度仍大于零的节点出发，沿后继一直走，必然能回到走过的节点，把这段路径打印出来就得到环上的任务列表。用户拿到具体节点，才能判断是配置写错还是依赖真的成环；只报一句「存在循环依赖」，排查成本高得多。",
      },
    ],
    quiz: [
      {
        q: "一个任务的最早开始时间由什么决定？",
        options: [
          "所有前驱任务完成时间的最大值",
          "所有前驱任务完成时间的最小值",
          "它的工期",
          "它在输入里出现的先后顺序",
        ],
        answer: 0,
        explanation:
          "必须等所有前置任务都结束才能开始，所以取前驱完成时间的最大值。取最小值会忽略较慢的前驱，开始时间过早，调度结果不可执行。",
      },
      {
        q: "Kahn 算法结束后，仍有节点没有被处理，说明什么？",
        options: [
          "输入里存在环形依赖",
          "工期出现了负数",
          "优先队列用错了比较器",
          "图中存在孤立节点",
        ],
        answer: 0,
        explanation:
          "环上的节点入度永远减不到零，因此永远不会进入就绪队列。孤立节点入度本来就为零，一开始就会被处理，不会造成残留。",
      },
    ],
    interview: [
      {
        q: "构建系统如何决定编译顺序？增量构建又靠什么判断要不要重编？",
        a: "先根据源文件与头文件的包含关系建出依赖图，再用拓扑序安排编译，保证被依赖的目标先完成。增量构建比较目标文件与输入的修改时间，或者更稳妥地比较内容哈希：输入哈希没变就跳过。头文件依赖需要预处理后扫描得到，所以构建系统通常会缓存依赖信息，并在源文件改动时重新扫描，避免图过期。",
      },
      {
        q: "关键路径怎么找，如何用它优化工期？",
        a: "在拓扑序上递推每个任务的最早开始与完成时间，总工期是最大完成时间；再从工期最长的出口反向回溯，把完成时间等于工期的前驱链串起来，就得到关键路径。关键路径上的任务松弛时间为零，压缩它们才能缩短总工期；非关键任务有富余，提前或延后都不影响结果。优化前先算这条路径，避免在非瓶颈分支上浪费人力。",
      },
    ],
    exercise: {
      title: "依赖图的最早开始与总工期",
      brief:
        "读入任务、工期与依赖边，按拓扑序输出每个任务的最早开始与完成时间，并给出总工期；存在环时只输出 cycle。",
      requirements: [
        "第一行两个整数 n 与 m，表示任务数与依赖边数，任务编号从 1 到 n",
        "第二行 n 个非负整数，依次是每个任务的工期",
        "随后 m 行，每行两个整数 u 与 v，表示 u 必须在 v 之前完成",
        "就绪任务中编号最小的先处理，并行度不限，开始时间取所有前驱完成时间的最大值",
        "按处理顺序每行输出 t编号 开始 完成，最后输出 makespan: 总工期",
        "存在环时不输出任何任务行，只输出 cycle",
      ],
      starter: `#include <algorithm>
#include <functional>
#include <iostream>
#include <queue>
#include <sstream>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    int edges = 0;
    if (!(std::cin >> n >> edges)) return 0;

    std::vector<long long> duration(static_cast<std::size_t>(n) + 1, 0);
    for (int task = 1; task <= n; ++task) std::cin >> duration[static_cast<std::size_t>(task)];

    std::vector<std::vector<int>> next(static_cast<std::size_t>(n) + 1);
    std::vector<int> indegree(static_cast<std::size_t>(n) + 1, 0);
    for (int e = 0; e < edges; ++e) {
        int before = 0;
        int after = 0;
        std::cin >> before >> after;
        next[static_cast<std::size_t>(before)].push_back(after);
        ++indegree[static_cast<std::size_t>(after)];
    }

    std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
    for (int task = 1; task <= n; ++task) {
        if (indegree[static_cast<std::size_t>(task)] == 0) ready.push(task);
    }

    std::vector<long long> start(static_cast<std::size_t>(n) + 1, 0);
    std::vector<long long> finish(static_cast<std::size_t>(n) + 1, 0);
    std::ostringstream out;
    int scheduled = 0;
    long long makespan = 0;

    while (!ready.empty()) {
        const int task = ready.top();
        ready.pop();
        const std::size_t index = static_cast<std::size_t>(task);
        finish[index] = start[index] + duration[index];
        makespan = std::max(makespan, finish[index]);
        out << "t" << task << ' ' << start[index] << ' ' << finish[index] << '\\n';
        ++scheduled;
        for (int follower : next[index]) {
            const std::size_t target = static_cast<std::size_t>(follower);
            // TODO: 用 finish[index] 更新 start[target] 的最早开始时间
            if (--indegree[target] == 0) ready.push(follower);
        }
    }

    if (scheduled != n) {
        std::cout << "cycle\\n";
        return 0;
    }

    std::cout << out.str();
    std::cout << "makespan: " << makespan << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <functional>
#include <iostream>
#include <queue>
#include <sstream>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    int edges = 0;
    if (!(std::cin >> n >> edges)) return 0;

    std::vector<long long> duration(static_cast<std::size_t>(n) + 1, 0);
    for (int task = 1; task <= n; ++task) std::cin >> duration[static_cast<std::size_t>(task)];

    std::vector<std::vector<int>> next(static_cast<std::size_t>(n) + 1);
    std::vector<int> indegree(static_cast<std::size_t>(n) + 1, 0);
    for (int e = 0; e < edges; ++e) {
        int before = 0;
        int after = 0;
        std::cin >> before >> after;
        next[static_cast<std::size_t>(before)].push_back(after);
        ++indegree[static_cast<std::size_t>(after)];
    }

    std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
    for (int task = 1; task <= n; ++task) {
        if (indegree[static_cast<std::size_t>(task)] == 0) ready.push(task);
    }

    std::vector<long long> start(static_cast<std::size_t>(n) + 1, 0);
    std::vector<long long> finish(static_cast<std::size_t>(n) + 1, 0);
    std::ostringstream out;
    int scheduled = 0;
    long long makespan = 0;

    while (!ready.empty()) {
        const int task = ready.top();
        ready.pop();
        const std::size_t index = static_cast<std::size_t>(task);
        finish[index] = start[index] + duration[index];
        makespan = std::max(makespan, finish[index]);
        out << "t" << task << ' ' << start[index] << ' ' << finish[index] << '\\n';
        ++scheduled;
        for (int follower : next[index]) {
            const std::size_t target = static_cast<std::size_t>(follower);
            start[target] = std::max(start[target], finish[index]);
            if (--indegree[target] == 0) ready.push(follower);
        }
    }

    if (scheduled != n) {
        std::cout << "cycle\\n";
        return 0;
    }

    std::cout << out.str();
    std::cout << "makespan: " << makespan << '\\n';
    return 0;
}`,
      hint: "建图时同时统计入度，把入度为零的任务放进小顶优先队列。每弹出一个任务，用它的完成时间更新所有后继的开始时间，后继入度减到零就入队；处理数量不足 n 就说明有环。",
      success: "你已经把一张依赖图变成了可执行的时间表，也看到了关键路径对工期的支配作用。把六关串起来，你已经覆盖了从概率结构到调度的一整条工程链路。",
      tests: [
        {
          name: "基本链式依赖",
          stdin: "4 3\n3 2 4 1\n1 2\n1 3\n2 4\n",
          expected: "t1 0 3\nt2 3 5\nt3 3 7\nt4 5 6\nmakespan: 7\n",
        },
        {
          name: "菱形依赖的最长路径",
          stdin: "4 4\n2 3 5 1\n1 2\n1 3\n2 4\n3 4\n",
          expected: "t1 0 2\nt2 2 5\nt3 2 7\nt4 7 8\nmakespan: 8\n",
        },
        {
          name: "环依赖检测",
          stdin: "3 3\n1 1 1\n1 2\n2 3\n3 1\n",
          expected: "cycle\n",
        },
        {
          name: "综合：零工期与多入口",
          stdin: "6 5\n2 0 3 1 4 2\n1 4\n2 4\n3 5\n4 6\n5 6\n",
          expected:
            "t1 0 2\nt2 0 0\nt3 0 3\nt4 2 3\nt5 3 7\nt6 7 9\nmakespan: 9\n",
        },
        {
          name: "综合：重复边与孤立任务",
          stdin: "7 5\n1 1 1 1 1 1 1\n1 3\n1 3\n2 4\n4 5\n5 6\n",
          expected:
            "t1 0 1\nt2 0 1\nt3 1 2\nt4 1 2\nt5 2 3\nt6 3 4\nt7 0 1\nmakespan: 4\n",
        },
      ],
    },
  },
];
