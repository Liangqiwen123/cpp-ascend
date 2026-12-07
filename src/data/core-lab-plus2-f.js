// Native Atlas · Core 扩展（F 部分：函数与数据）
// 与 core.js、core-plus-a.js、core-plus-b.js 共用同一套 schema：
// concepts 只使用 p / h / code / callout / table 五种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，只依赖标准库。

export const CORE_LAB_PLUS2_F_LESSONS = [
  {
    id: "deque-stack",
    trackId: "core",
    order: 9,
    chapter: "C13 / 双端队列与适配器",
    title: "deque、stack 与 queue：两端开口的取舍",
    subtitle: "在两端插入删除、后进先出与先进先出之间，选对抽象而不是硬套 vector。",
    difficulty: 1,
    minutes: 18,
    tags: ["deque", "stack", "queue", "monotonic-stack", "adaptor"],
    objectives: [
      "说清 deque 的分段存储、两端 O(1) 操作与迭代器失效规则",
      "用 stack 与 queue 适配器表达 LIFO 和 FIFO，并选对底层容器",
      "用单调栈在 O(n) 内求出每个元素右侧第一个更大值",
    ],
    concepts: [
      {
        type: "p",
        text: "std::deque 是双端队列：逻辑上两端都能增长，物理上由多段定长缓冲块拼成，另有一张中控表保存各块地址。它不像 vector 那样保证所有元素连续，因此不能把首元素地址当成数组直接交给 C 接口。头尾插入删除均摊 O(1)，随机访问也是 O(1)，但每次下标访问都要先定位缓冲块，再在块内取元素。",
      },
      {
        type: "table",
        headers: ["操作", "vector", "deque", "list"],
        rows: [
          ["尾部插入/删除", "均摊 O(1)", "均摊 O(1)", "O(1)"],
          ["头部插入/删除", "O(n)", "均摊 O(1)", "O(1)"],
          ["随机访问", "O(1)，连续内存", "O(1)，两次间接", "不支持"],
          ["中间插入/删除", "O(n)", "O(n)", "O(1) 定位后"],
          ["迭代器失效", "扩容后全部失效", "两端插入时全部失效", "仅被删元素失效"],
        ],
      },
      {
        type: "h",
        text: "分段存储是 deque 的核心取舍",
      },
      {
        type: "p",
        text: "deque 的迭代器不是裸指针，它通常要记录当前缓冲块、块内位置以及中控表中的位置。push_front 在头部块还有空间时只调整起始偏移，没有空间就分配新块并更新中控表；push_back 完全对称。因此两端扩展不需要像 vector 那样整体搬迁元素，代价是遍历与下标访问多一层间接，缓存局部性弱于 vector。中控表本身也可能重新分配，但元素所在的缓冲块不会被搬走。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "迭代器失效规则要背准",
        text: "在 deque 两端插入元素会让所有迭代器失效，但指向已有元素的引用和指针仍然有效；在中间插入会让所有迭代器、引用和指针失效。删除时要区分位置：删除两端元素只影响被删元素的迭代器与引用，删除中间元素则全部失效。跨越失效点继续使用迭代器是未定义行为。",
      },
      {
        type: "code",
        title: "deque 的两端操作",
        code: `#include <deque>
#include <iostream>

int main() {
    std::deque<int> dq{2, 3};
    dq.push_front(1);
    dq.push_back(4);

    std::cout << dq.front() << ' ' << dq.back() << '\\n'; // 1 4
    dq.pop_front();
    dq.pop_back();

    for (int value : dq) std::cout << value << ' '; // 2 3
    std::cout << '\\n';
    return 0;
}`,
      },
      {
        type: "h",
        text: "适配器只暴露必要的接口",
      },
      {
        type: "p",
        text: "stack、queue、priority_queue 是容器适配器：它们不自己管理元素，而是把一个底层序列容器包起来，只暴露符合抽象语义的操作。stack 要求 back、push_back、pop_back；queue 要求 front、back、push_back、pop_front；priority_queue 要求随机访问、push_back、pop_back 以及堆算法。适配器没有 begin 和 end，因此不能范围 for 遍历，也不能在下标层面观察内部结构。默认底层容器方面，stack 与 queue 使用 deque，priority_queue 使用 vector。",
      },
      {
        type: "table",
        headers: ["适配器", "语义", "必需操作", "可用底层容器"],
        rows: [
          ["stack", "后进先出", "back、push_back、pop_back", "vector、deque、list"],
          ["queue", "先进先出", "front、back、push_back、pop_front", "deque、list"],
          ["priority_queue", "每次取优先级最高", "随机访问、push_back、pop_back", "vector、deque"],
        ],
      },
      {
        type: "code",
        title: "stack 与 queue 的基本用法",
        code: `std::stack<int> st;
st.push(1);
st.push(2);
std::cout << st.top() << '\\n'; // 2
st.pop();                      // pop 返回 void

std::queue<int> qu;
qu.push(1);
qu.push(2);
std::cout << qu.front() << '\\n'; // 1
qu.pop();`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "别拿 vector 硬当队列",
        text: "vector 没有 pop_front，queue 的默认底层容器也不能换成 vector。若用 vector 加 erase(begin()) 模拟出队，每次都要搬移全部元素，复杂度退化为 O(n)。需要遍历或随机访问时直接用 deque；只需要 FIFO 语义时用 queue，让接口限制住误用。",
      },
      {
        type: "h",
        text: "单调栈把两两比较压成一次扫描",
      },
      {
        type: "p",
        text: "求每个元素右侧第一个更大值时，朴素做法对每个位置向后找，最坏 O(n^2)。单调栈维护一个尚未找到答案的下标序列，并让对应值从栈底到栈顶保持不增。新元素到来时，所有严格小于它的栈顶都找到了答案，弹出并写入；然后把新下标压栈。每个下标最多入栈一次、出栈一次，总时间 O(n)。把比较条件从小于改成小于等于，就会把答案从严格更大改成大于等于，语义要提前约定。把栈换成 deque，并在窗口左边界越界时从队头弹出，就得到单调队列，滑动窗口最大值正是它的直接应用。",
      },
      {
        type: "code",
        title: "右侧第一个严格更大值",
        code: `std::vector<int> next_greater(const std::vector<int>& values) {
    std::vector<int> answer(values.size(), -1);
    std::stack<std::size_t> pending;
    for (std::size_t i = 0; i < values.size(); ++i) {
        while (!pending.empty() && values[pending.top()] < values[i]) {
            answer[pending.top()] = values[i];
            pending.pop();
        }
        pending.push(i);
    }
    return answer;
}`,
      },
    ],
    exercise: {
      title: "容器适配器三连：逆序、窗口与下一个更大值",
      brief:
        "读取 n 个整数与窗口宽度 k，用 stack、queue、deque 与单调栈分别完成逆序、保序、滑动窗口最大值和右侧第一个更大值。",
      requirements: [
        "读取 n 与 k，再读取 n 个整数，保证 1 <= k <= n",
        "第一行输出 stack: 后接全部元素压栈再弹出的顺序",
        "第二行输出 queue: 后接按原顺序出队的序列",
        "第三行输出 window: 后接每个长度为 k 的窗口最大值，共 n-k+1 个",
        "第四行输出 next_greater: 后接每个位置右侧第一个严格更大值，不存在输出 -1",
      ],
      starter: `#include <deque>
#include <iostream>
#include <queue>
#include <stack>
#include <vector>

int main() {
    int n = 0;
    int k = 0;
    std::cin >> n >> k;

    std::vector<int> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        values.push_back(value);
    }

    std::cout << "stack:";
    // 全部压入 stack，再逐个 top 并 pop。
    std::cout << '\\n';

    std::cout << "queue:";
    // 全部压入 queue，再逐个 front 并 pop。
    std::cout << '\\n';

    std::cout << "window:";
    // deque 保存下标，维护长度为 k 的单调窗口。
    std::cout << '\\n';

    std::cout << "next_greater:";
    // stack 保存尚未结算的下标。
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <deque>
#include <iostream>
#include <queue>
#include <stack>
#include <vector>

int main() {
    int n = 0;
    int k = 0;
    if (!(std::cin >> n >> k)) return 0;

    const std::size_t width = static_cast<std::size_t>(k);
    std::vector<int> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        values.push_back(value);
    }

    std::stack<int> st;
    for (int value : values) st.push(value);
    std::cout << "stack:";
    while (!st.empty()) {
        std::cout << ' ' << st.top();
        st.pop();
    }
    std::cout << '\\n';

    std::queue<int> qu;
    for (int value : values) qu.push(value);
    std::cout << "queue:";
    while (!qu.empty()) {
        std::cout << ' ' << qu.front();
        qu.pop();
    }
    std::cout << '\\n';

    std::deque<std::size_t> window;
    std::cout << "window:";
    for (std::size_t i = 0; i < values.size(); ++i) {
        while (!window.empty() && values[window.back()] <= values[i]) {
            window.pop_back();
        }
        window.push_back(i);
        if (window.front() + width <= i) {
            window.pop_front();
        }
        if (i + 1 >= width) {
            std::cout << ' ' << values[window.front()];
        }
    }
    std::cout << '\\n';

    std::vector<int> next(values.size(), -1);
    std::stack<std::size_t> pending;
    for (std::size_t i = 0; i < values.size(); ++i) {
        while (!pending.empty() && values[pending.top()] < values[i]) {
            next[pending.top()] = values[i];
            pending.pop();
        }
        pending.push(i);
    }
    std::cout << "next_greater:";
    for (int value : next) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "stack 与 queue 都没有迭代器，先全部 push 再逐个 top 或 front 取出。窗口用 deque 存下标：入队前从队尾弹掉不大于当前值的候选，出队时检查队头下标是否已经滑出窗口。next_greater 用 stack 存还没结算的下标。",
      success: "你已经能把三种适配器放在同一个问题里各司其职，并说清它们为什么不能互相替代。",
      tests: [
        {
          name: "递增序列",
          stdin: "5 3\n1 2 3 4 5\n",
          expected: "stack: 5 4 3 2 1\nqueue: 1 2 3 4 5\nwindow: 3 4 5\nnext_greater: 2 3 4 5 -1\n",
        },
        {
          name: "递减序列",
          stdin: "5 3\n5 4 3 2 1\n",
          expected: "stack: 1 2 3 4 5\nqueue: 5 4 3 2 1\nwindow: 5 4 3\nnext_greater: -1 -1 -1 -1 -1\n",
        },
        {
          name: "重复值与窗口 2",
          stdin: "5 2\n2 2 3 2 3\n",
          expected: "stack: 3 2 3 2 2\nqueue: 2 2 3 2 3\nwindow: 2 3 3 3\nnext_greater: 3 3 -1 3 -1\n",
        },
        {
          name: "综合：混合正负与窗口 1",
          stdin: "6 1\n-3 0 -3 5 2 5\n",
          expected:
            "stack: 5 2 5 -3 0 -3\nqueue: -3 0 -3 5 2 5\nwindow: -3 0 -3 5 2 5\nnext_greater: 0 5 5 -1 5 -1\n",
        },
        {
          name: "综合：交错峰值与整段窗口",
          stdin: "6 6\n4 1 7 3 9 2\n",
          expected: "stack: 2 9 3 7 1 4\nqueue: 4 1 7 3 9 2\nwindow: 9\nnext_greater: 7 7 9 9 -1 -1\n",
        },
      ],
    },
    quiz: [
      {
        q: "对 std::deque 在头部插入一个元素后，下列哪项仍然有效？",
        options: [
          "所有指向已有元素的迭代器",
          "所有指向已有元素的引用和指针",
          "所有指向已有元素的指针，但引用失效",
          "没有任何迭代器、引用或指针失效",
        ],
        answer: 1,
        explanation:
          "在 deque 两端插入会令所有迭代器失效，但标准保证指向已有元素的引用和指针仍然有效；元素所在的缓冲块没有搬家，只是中控表与迭代器状态变了。",
      },
      {
        q: "用 std::stack 求右侧第一个严格更大值时，弹出条件应写成什么？",
        options: [
          "values[pending.top()] <= values[i]",
          "values[pending.top()] < values[i]",
          "values[pending.top()] > values[i]",
          "values[pending.top()] >= values[i]",
        ],
        answer: 1,
        explanation:
          "只有严格小于当前值的栈顶才能把当前值当作严格更大的答案。写成小于等于会把相等的右侧元素也算成答案，语义变成大于等于。",
      },
    ],
    interview: [
      {
        q: "为什么 std::queue 不能使用 vector 作为底层容器？",
        a: "queue 的契约要求 pop_front，而 vector 没有 pop_front；用 erase(begin()) 模拟需要搬移全部元素，不满足队头删除的常数代价。标准要求 queue 的底层容器支持 front、back、push_back、pop_front，因此默认使用 deque，list 也满足要求。",
      },
      {
        q: "单调栈为什么能把下一个更大值做到 O(n)？",
        a: "每个下标最多入栈一次、出栈一次，所有比较与赋值摊到每个元素上是常数次，所以总时间是 O(n)。栈里保存的是尚未结算的下标，对应值保持不增；当前元素一旦比栈顶大，就能连续结算一串答案。",
      },
    ],
  },
  {
    id: "priority-queue",
    trackId: "core",
    order: 10,
    chapter: "C14 / 堆与优先队列",
    title: "priority_queue：堆序、比较器与可证明的 Top-K",
    subtitle: "默认大顶堆只是起点，真正要掌握的是堆序、比较器与容量策略。",
    difficulty: 2,
    minutes: 22,
    tags: ["priority_queue", "heap", "top-k", "comparator", "two-heaps"],
    objectives: [
      "解释二叉堆的数组布局、上浮下沉与各项操作的复杂度",
      "正确配置 priority_queue 的底层容器与比较器，表达大顶堆、小顶堆和自定义优先级",
      "用固定大小的堆在 O(n log k) 内解决 Top-K，并用双堆维护运行中位数",
    ],
    concepts: [
      {
        type: "p",
        text: "std::priority_queue 是容器适配器，默认以 vector 为底层容器、以 less 为比较器，因此 top 是最大元素。它只保证堆序：每个父节点都不劣于它的孩子，而不是整个数组有序。插入与弹出是 O(log n)，读取堆顶是 O(1)。它不是 set，不能按值查找，也不能遍历。",
      },
      {
        type: "table",
        headers: ["操作", "复杂度", "说明"],
        rows: [
          ["top", "O(1)", "只读堆顶，不删除"],
          ["push", "O(log n)", "追加后上浮"],
          ["pop", "O(log n)", "交换堆顶与末尾后下沉"],
          ["size / empty", "O(1)", "不改变堆结构"],
          ["用区间构造", "O(n)", "自底向上建堆"],
          ["make_heap", "O(n)", "把已有区间整理成堆"],
        ],
      },
      {
        type: "h",
        text: "堆是数组里的完全二叉树",
      },
      {
        type: "p",
        text: "堆用层序把完全二叉树放进数组：下标 i 的父节点是 (i-1)/2，左右孩子是 2i+1 与 2i+2。大顶堆只要求父节点不小于孩子，兄弟之间没有顺序，因此不能通过中序遍历得到有序序列。因为没有指针，堆的上浮、下沉与层序访问都具有良好的缓存局部性，这是它优于节点式平衡树的地方。",
      },
      {
        type: "code",
        title: "手写上浮与下沉",
        code: `void sift_up(std::vector<int>& heap, std::size_t index) {
    while (index > 0) {
        const std::size_t parent = (index - 1) / 2;
        if (heap[parent] >= heap[index]) break;
        std::swap(heap[parent], heap[index]);
        index = parent;
    }
}

void sift_down(std::vector<int>& heap, std::size_t index) {
    const std::size_t size = heap.size();
    while (true) {
        const std::size_t left = index * 2 + 1;
        const std::size_t right = left + 1;
        std::size_t largest = index;
        if (left < size && heap[left] > heap[largest]) largest = left;
        if (right < size && heap[right] > heap[largest]) largest = right;
        if (largest == index) break;
        std::swap(heap[index], heap[largest]);
        index = largest;
    }
}`,
      },
      {
        type: "h",
        text: "比较器决定谁在堆顶",
      },
      {
        type: "p",
        text: "priority_queue 的第三个模板参数是比较器。默认 less 让最大元素成为堆顶；传入 greater 得到小顶堆。比较器 comp(a, b) 为真表示 a 的优先级低于 b，应该排在 b 后面。自定义类型要写严格弱序：comp(a, a) 必须为假，且传递性成立。优先级相同的元素不会自动稳定排序，需要把序号或名字放进比较器作为第二关键字，结果才可复现。",
      },
      {
        type: "code",
        title: "自定义任务优先级",
        code: `struct Task {
    std::string name;
    int priority = 0;
};

struct TaskCompare {
    bool operator()(const Task& a, const Task& b) const {
        if (a.priority != b.priority) return a.priority > b.priority;
        return a.name > b.name;
    }
};

std::priority_queue<Task, std::vector<Task>, TaskCompare> queue;`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用小于等于当比较器",
        text: "把比较器写成 a.priority <= b.priority 会违反严格弱序，标准库行为未定义；正确写法只用小于或大于构造严格关系。另一个常见错误是以为 priority_queue 支持修改堆中元素的优先级。它不暴露迭代器，也没有 decrease-key；需要更新时 push 一条新记录，弹出时用版本号或当前值跳过过期项。",
      },
      {
        type: "h",
        text: "Top-K 只保留 k 个名额",
      },
      {
        type: "p",
        text: "求最大的 k 个元素时，不必把所有元素建成大顶堆。维护一个大小为 k 的小顶堆：新元素入堆，堆大小超过 k 就弹出最小值。扫描结束后，堆里正好是最大的 k 个，堆顶是第 k 大。时间复杂度 O(n log k)，额外空间 O(k)，在 n 很大而 k 较小时明显优于全排序。若要求输出顺序，再把堆中元素取出并排序。",
      },
      {
        type: "code",
        title: "固定大小的 Top-K 堆",
        code: `std::priority_queue<int, std::vector<int>, std::greater<int>> best;
for (int value : values) {
    best.push(value);
    if (best.size() > static_cast<std::size_t>(k)) best.pop();
}

std::vector<int> top;
while (!best.empty()) {
    top.push_back(best.top());
    best.pop();
}
std::sort(top.begin(), top.end(), std::greater<int>());`,
      },
      {
        type: "p",
        text: "运行中位数用两个堆：大顶堆 low 保存较小的一半，小顶堆 high 保存较大的一半，并保持两堆大小相差不超过一。每次插入后把大小多的一侧堆顶搬到另一侧，中位数就是 low.top()，或者两堆顶的平均值。这个结构每次插入 O(log n)、查询 O(1)，比每次排序更适合流式数据。延迟删除同样适用：堆里可以保留过期记录，弹出时检查版本号，把失效项丢掉。",
      },
      {
        type: "code",
        title: "双堆维护运行中位数",
        code: `std::priority_queue<int> low;
std::priority_queue<int, std::vector<int>, std::greater<int>> high;

void add(int value) {
    if (low.empty() || value <= low.top()) low.push(value);
    else high.push(value);

    if (low.size() > high.size() + 1) {
        high.push(low.top());
        low.pop();
    } else if (high.size() > low.size()) {
        low.push(high.top());
        high.pop();
    }
}

double median() {
    if (low.size() == high.size()) {
        return (static_cast<double>(low.top()) + high.top()) / 2.0;
    }
    return static_cast<double>(low.top());
}`,
      },
    ],
    exercise: {
      title: "优先队列调度台：顺序、Top-K 与运行中位数",
      brief:
        "读取任务名与优先级，用自定义比较器输出执行顺序，用小顶堆求 Top-K，再用双堆计算每个前缀的中位数。",
      requirements: [
        "读取 n，随后 n 行任务名与整数优先级，任务名不含空格",
        "读取 k，保证 1 <= k <= n",
        "第一行输出 order: 后接按优先级数字升序排列的任务名，同优先级按任务名字典序升序",
        "第二行输出 topk: 后接最大的 k 个优先级，按降序输出，允许重复",
        "第三行输出 median: 后接每读入一个任务后的中位数，固定一位小数，用空格分隔",
      ],
      starter: `#include <functional>
#include <iomanip>
#include <iostream>
#include <queue>
#include <string>
#include <vector>

struct Task {
    std::string name;
    int priority = 0;
};

struct TaskCompare {
    bool operator()(const Task& a, const Task& b) const {
        if (a.priority != b.priority) {
            return a.priority > b.priority;
        }
        return a.name > b.name;
    }
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Task> tasks;
    tasks.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Task task;
        std::cin >> task.name >> task.priority;
        tasks.push_back(task);
    }
    int k = 0;
    std::cin >> k;

    std::cout << "order:";
    // 用 TaskCompare 建 priority_queue，依次输出任务名。
    std::cout << '\\n';

    std::cout << "topk:";
    // 用 greater 的小顶堆保留最大的 k 个优先级。
    std::cout << '\\n';

    std::cout << "median:";
    std::cout << std::fixed << std::setprecision(1);
    // 用 low 与 high 两个堆维护运行中位数。
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <functional>
#include <iomanip>
#include <iostream>
#include <queue>
#include <string>
#include <vector>

struct Task {
    std::string name;
    int priority = 0;
};

struct TaskCompare {
    bool operator()(const Task& a, const Task& b) const {
        if (a.priority != b.priority) return a.priority > b.priority;
        return a.name > b.name;
    }
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Task> tasks;
    tasks.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Task task;
        std::cin >> task.name >> task.priority;
        tasks.push_back(task);
    }
    int k = 0;
    std::cin >> k;

    std::priority_queue<Task, std::vector<Task>, TaskCompare> order;
    for (const Task& task : tasks) order.push(task);
    std::cout << "order:";
    while (!order.empty()) {
        std::cout << ' ' << order.top().name;
        order.pop();
    }
    std::cout << '\\n';

    std::priority_queue<int, std::vector<int>, std::greater<int>> best;
    for (const Task& task : tasks) {
        best.push(task.priority);
        if (best.size() > static_cast<std::size_t>(k)) best.pop();
    }
    std::vector<int> top;
    top.reserve(best.size());
    while (!best.empty()) {
        top.push_back(best.top());
        best.pop();
    }
    std::cout << "topk:";
    for (auto it = top.rbegin(); it != top.rend(); ++it) {
        std::cout << ' ' << *it;
    }
    std::cout << '\\n';

    std::priority_queue<int> low;
    std::priority_queue<int, std::vector<int>, std::greater<int>> high;
    std::cout << "median:";
    std::cout << std::fixed << std::setprecision(1);
    for (const Task& task : tasks) {
        if (low.empty() || task.priority <= low.top()) {
            low.push(task.priority);
        } else {
            high.push(task.priority);
        }
        if (low.size() > high.size() + 1) {
            high.push(low.top());
            low.pop();
        } else if (high.size() > low.size()) {
            low.push(high.top());
            high.pop();
        }
        const double median = (low.size() == high.size())
            ? (static_cast<double>(low.top()) + high.top()) / 2.0
            : static_cast<double>(low.top());
        std::cout << ' ' << median;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "order 的比较器返回 a.priority > b.priority，数字小的反而优先；topk 用 greater 的小顶堆，超过 k 就 pop；中位数用大顶堆存较小半、小顶堆存较大半，插入后把大小差控制在 1 以内。中位数输出前设置 fixed 与 setprecision(1)。",
      success: "你已经在同一个程序里用到了三种堆配置：自定义比较器、固定大小的 Top-K 堆和双堆。它们共享同一套堆序，只是比较器与容量策略不同。",
      tests: [
        {
          name: "基础调度与 Top-K",
          stdin: "5\nalpha 3\nbeta 1\ngamma 2\ndelta 1\nepsilon 5\n2\n",
          expected:
            "order: beta delta gamma alpha epsilon\ntopk: 5 3\nmedian: 3.0 2.0 2.0 1.5 2.0\n",
        },
        {
          name: "负数与重复优先级",
          stdin: "4\na -1\nb -5\nc 7\nd 7\n3\n",
          expected: "order: b a c d\ntopk: 7 7 -1\nmedian: -1.0 -3.0 -1.0 3.0\n",
        },
        {
          name: "全部同优先级",
          stdin: "3\nx 10\ny 10\nz 10\n1\n",
          expected: "order: x y z\ntopk: 10\nmedian: 10.0 10.0 10.0\n",
        },
        {
          name: "综合：有序前缀与全量 Top-K",
          stdin: "6\nfive 5\none 1\nfour 4\ntwo 2\nthree 3\nsix 6\n6\n",
          expected:
            "order: one two three four five six\ntopk: 6 5 4 3 2 1\nmedian: 5.0 3.0 4.0 3.0 3.0 3.5\n",
        },
        {
          name: "综合：重复优先级与负数中位数",
          stdin: "7\nsync 3\ncache -2\nauth 3\nlog 0\nretry 5\nbatch 3\nwarm -2\n2\n",
          expected:
            "order: cache warm log auth batch sync retry\ntopk: 5 3\nmedian: 3.0 0.5 3.0 1.5 3.0 3.0 3.0\n",
        },
      ],
    },
    quiz: [
      {
        q: "std::priority_queue<int> 默认的堆顶是什么？",
        options: ["最小元素", "最大元素", "最后插入的元素", "最早插入的元素"],
        answer: 1,
        explanation:
          "默认比较器是 std::less，堆顶是相较其他元素不小于任何人的最大元素。要得到小顶堆，需要显式传入 std::greater 作为第三个模板参数。",
      },
      {
        q: "求 n 个元素中最大的 k 个，维护大小为 k 的小顶堆，时间复杂度是多少？",
        options: ["O(n)", "O(k log n)", "O(n log k)", "O(n log n)"],
        answer: 2,
        explanation:
          "每个元素最多入堆一次、出堆一次，单次代价 O(log k)，总时间 O(n log k)。当 k 远小于 n 时，这比全排序的 O(n log n) 更省。",
      },
    ],
    interview: [
      {
        q: "priority_queue 为什么不能直接修改堆中元素的优先级？",
        a: "因为它不暴露迭代器，也没有 decrease-key 接口，外部拿不到元素在数组中的位置。需要更新时通常 push 一条带版本号的新记录，弹出时跳过过期版本；也可以重建堆，或者改用自己维护的堆以保存下标。",
      },
      {
        q: "从 n 个元素建堆为什么能做到 O(n)，而不是 O(n log n)？",
        a: "自底向上的 heapify 从最后一个非叶节点开始下沉。高度为 h 的节点最多有 n 除以 2 的 h+1 次方个，每个节点下沉代价 O(h)，总代价是 sum(n h / 2^h)，收敛到 O(n)。逐个插入则每次都从叶子上浮，最坏才是 O(n log n)。",
      },
    ],
  },
  {
    id: "set-algorithms",
    trackId: "core",
    order: 11,
    chapter: "C15 / 有序区间算法",
    title: "有序区间算法：并、交、差与包含",
    subtitle: "把集合运算写成线性归并，而不是一层层嵌套循环。",
    difficulty: 2,
    minutes: 20,
    tags: ["set-union", "set-intersection", "includes", "sorted-range", "two-pointers"],
    objectives: [
      "说清 set_union、set_intersection、set_difference 与 set_symmetric_difference 的有序性前提和重复元素语义",
      "用 back_inserter 与统一比较器把集合算法用于 vector，并保证输出顺序正确",
      "用 includes 与双指针在 O(n+m) 内判断子集关系",
    ],
    concepts: [
      {
        type: "p",
        text: "std::set_union、set_intersection、set_difference、set_symmetric_difference 与 includes 都工作在有序区间上，用类似归并的双指针线性扫描。它们不要求容器是 std::set，vector 排序后同样适用；名字里的 set 指的是数学集合语义，而不是容器类型。输入必须按同一个比较器有序，否则行为未定义。",
      },
      {
        type: "table",
        headers: ["算法", "结果", "重复元素处理"],
        rows: [
          ["set_union", "并集", "每个值保留两序列中出现次数的较大者"],
          ["set_intersection", "交集", "每个值保留出现次数的较小者"],
          ["set_difference", "差集 A 减 B", "保留 A 的次数减去 B 的次数，至少为零"],
          ["set_symmetric_difference", "对称差", "保留两边次数之差的绝对值"],
          ["includes", "B 是否为 A 的子集", "按多重集计数判断"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "有序性与输出区间是硬约束",
        text: "输入未排序、两个区间使用了不同比较器，或输出区间与输入重叠，都会让这些算法产生未定义行为。输出通常写到 back_inserter 或另一个 vector；如果必须原地写回，先确认目标区间不会覆盖尚未读取的输入。",
      },
      {
        type: "h",
        text: "多重集合语义",
      },
      {
        type: "p",
        text: "这些算法按多重集处理重复：并集对每个值取两边计数的最大值，交集取最小值，差集取 A 的计数减 B 的计数且不小于零，对称差取两者计数之差的绝对值。两个去重后的 set 做运算时，结果自然也是去重的；如果输入有重复，结果会保留相应份数。结果的长度最多是两边长度之和，因此可以提前 reserve。",
      },
      {
        type: "code",
        title: "并集与交集",
        code: `std::vector<int> a{1, 2, 2, 4};
std::vector<int> b{2, 3, 4};
std::vector<int> result;

std::set_union(a.begin(), a.end(), b.begin(), b.end(),
               std::back_inserter(result));
// result: 1 2 2 3 4

result.clear();
std::set_intersection(a.begin(), a.end(), b.begin(), b.end(),
                      std::back_inserter(result));
// result: 2 4`,
      },
      {
        type: "h",
        text: "比较器必须贯穿所有区间",
      },
      {
        type: "p",
        text: "如果两个序列按降序排序，调用算法时也要传 std::greater<int>；只给 sort 传 greater 而算法用默认 less，输入对算法来说就是无序的。自定义结构体同理：排序、集合运算、includes 必须使用同一个严格弱序。比较器不满足严格弱序，或者两个区间用了不同规则，结果都不可预测。",
      },
      {
        type: "code",
        title: "降序区间的交集",
        code: `std::sort(a.begin(), a.end(), std::greater<int>());
std::sort(b.begin(), b.end(), std::greater<int>());

std::vector<int> both;
std::set_intersection(a.begin(), a.end(), b.begin(), b.end(),
                      std::back_inserter(both), std::greater<int>());`,
      },
      {
        type: "h",
        text: "includes 判断子集关系",
      },
      {
        type: "p",
        text: "std::includes(first1, last1, first2, last2) 在第二个区间是第一个区间的子序列时返回 true，对多重集就是按计数判断包含关系。空区间被视为任何区间的子集，因此 B 为空时结果为 true。它同样要求两个区间按相同比较器有序，复杂度 O(n+m)。如果要判断两个无序集合的包含关系，先排序再 includes，通常比双重循环更稳。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "选择容器而不是硬套算法",
        text: "只在需要有序结果、范围查询或稳定输出时使用有序 vector 加集合算法。若只做成员判断，unordered_set 的平均 O(1) 查找更合适；若数据量很小，嵌套循环的常数可能更低。不要为了调用 set_union 而给每个查询都重新排序。",
      },
      {
        type: "code",
        title: "手写双指针交集",
        code: `std::vector<int> intersection;
std::size_t i = 0;
std::size_t j = 0;
while (i < a.size() && j < b.size()) {
    if (a[i] < b[j]) {
        ++i;
    } else if (b[j] < a[i]) {
        ++j;
    } else {
        intersection.push_back(a[i]);
        ++i;
        ++j;
    }
}`,
      },
      {
        type: "table",
        headers: ["操作", "时间", "额外空间"],
        rows: [
          ["排序两个输入", "O(n log n + m log m)", "取决于排序实现"],
          ["set_union 等四种运算", "O(n + m)", "O(n + m) 输出"],
          ["includes", "O(n + m)", "O(1)"],
          ["unordered_set 成员判断", "平均 O(1) 每次", "O(n)"],
        ],
      },
    ],
    exercise: {
      title: "有序集合运算台：并、交、差与包含",
      brief:
        "读取两个可能含重复的整数序列，用 std::greater 统一降序排序，再输出四种集合运算结果与包含判断。",
      requirements: [
        "读取 n 与 n 个整数，再读取 m 与 m 个整数，n 与 m 可以为 0",
        "用 std::greater<int> 将两个序列降序排序",
        "依次输出 union、intersection、difference、symmetric 四行，标签后接冒号与空格分隔的结果",
        "difference 表示第一个序列减去第二个序列，结果为空时只输出标签和冒号",
        "输出 includes: yes 或 includes: no，判断第二个序列是否为第一个序列的子多重集",
      ],
      starter: `#include <algorithm>
#include <functional>
#include <iostream>
#include <iterator>
#include <vector>

void print_range(const char* label, const std::vector<int>& values) {
    std::cout << label << ':';
    for (int value : values) {
        std::cout << ' ' << value;
    }
    std::cout << '\\n';
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> a;
    a.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a.push_back(value);
    }

    int m = 0;
    std::cin >> m;
    std::vector<int> b;
    b.reserve(static_cast<std::size_t>(m));
    for (int i = 0; i < m; ++i) {
        int value = 0;
        std::cin >> value;
        b.push_back(value);
    }

    std::sort(a.begin(), a.end(), std::greater<int>());
    std::sort(b.begin(), b.end(), std::greater<int>());

    std::vector<int> uni;
    std::vector<int> inter;
    std::vector<int> diff;
    std::vector<int> sym;
    // 四个结果分别写入 uni、inter、diff、sym。
    // 依次调用 print_range，最后输出 includes 的 yes 或 no。
    return 0;
}`,
      solution: `#include <algorithm>
#include <functional>
#include <iostream>
#include <iterator>
#include <vector>

void print_range(const char* label, const std::vector<int>& values) {
    std::cout << label << ':';
    for (int value : values) {
        std::cout << ' ' << value;
    }
    std::cout << '\\n';
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<int> a;
    a.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a.push_back(value);
    }

    int m = 0;
    std::cin >> m;
    std::vector<int> b;
    b.reserve(static_cast<std::size_t>(m));
    for (int i = 0; i < m; ++i) {
        int value = 0;
        std::cin >> value;
        b.push_back(value);
    }

    std::sort(a.begin(), a.end(), std::greater<int>());
    std::sort(b.begin(), b.end(), std::greater<int>());

    std::vector<int> uni;
    std::vector<int> inter;
    std::vector<int> diff;
    std::vector<int> sym;
    std::set_union(a.begin(), a.end(), b.begin(), b.end(),
                   std::back_inserter(uni), std::greater<int>());
    std::set_intersection(a.begin(), a.end(), b.begin(), b.end(),
                          std::back_inserter(inter), std::greater<int>());
    std::set_difference(a.begin(), a.end(), b.begin(), b.end(),
                        std::back_inserter(diff), std::greater<int>());
    std::set_symmetric_difference(a.begin(), a.end(), b.begin(), b.end(),
                                  std::back_inserter(sym), std::greater<int>());

    print_range("union", uni);
    print_range("intersection", inter);
    print_range("difference", diff);
    print_range("symmetric", sym);

    const bool subset = std::includes(a.begin(), a.end(), b.begin(), b.end(),
                                      std::greater<int>());
    std::cout << "includes: " << (subset ? "yes" : "no") << '\\n';
    return 0;
}`,
      hint: "四个算法都要传 std::greater<int>()，输出用 back_inserter 写入独立 vector。print_range 先输出标签和冒号，再在每个元素前输出一个空格，这样空结果也不会多出空格。includes 的最后一个参数同样要传 greater。",
      success: "集合运算的难点不在算法名，而在有序性、比较器与重复元素三件事。把这三件事固定下来，交集与并集就只是一次线性归并。",
      tests: [
        {
          name: "基本集合运算",
          stdin: "5\n1 2 2 3 4\n3\n2 3 5\n",
          expected:
            "union: 5 4 3 2 2 1\nintersection: 3 2\ndifference: 4 2 1\nsymmetric: 5 4 2 1\nincludes: no\n",
        },
        {
          name: "子集与重复元素",
          stdin: "4\n5 5 3 1\n2\n5 3\n",
          expected:
            "union: 5 5 3 1\nintersection: 5 3\ndifference: 5 1\nsymmetric: 5 1\nincludes: yes\n",
        },
        {
          name: "空集合",
          stdin: "0\n2\n1 2\n",
          expected:
            "union: 2 1\nintersection:\ndifference:\nsymmetric: 2 1\nincludes: no\n",
        },
        {
          name: "综合：子集与多重集差分",
          stdin: "7\n-1 -1 0 2 2 2 7\n3\n-1 2 2\n",
          expected:
            "union: 7 2 2 2 0 -1 -1\nintersection: 2 2 -1\ndifference: 7 2 0 -1\nsymmetric: 7 2 0 -1\nincludes: yes\n",
        },
        {
          name: "综合：完全不相交",
          stdin: "4\n9 7 5 3\n4\n8 6 4 2\n",
          expected:
            "union: 9 8 7 6 5 4 3 2\nintersection:\ndifference: 9 7 5 3\nsymmetric: 9 8 7 6 5 4 3 2\nincludes: no\n",
        },
      ],
    },
    quiz: [
      {
        q: "对两个已按升序排序的 vector 调用 std::set_union，结果中的重复元素如何处理？",
        options: [
          "只保留一份",
          "保留两序列中该值出现次数的较大者",
          "保留两序列中该值出现次数的较小者",
          "直接抛出异常",
        ],
        answer: 1,
        explanation:
          "set_union 按多重集语义取每个值计数的最大值。两个输入都去重时，结果自然也只有一份；输入有重复时，并集会保留较多的一边。",
      },
      {
        q: "以下哪种情况会让 std::set_intersection 的行为未定义？",
        options: [
          "两个输入都含有重复元素",
          "两个输入按降序排序，但算法使用默认的 std::less",
          "输出写到 back_inserter",
          "其中一个输入为空",
        ],
        answer: 1,
        explanation:
          "算法要求输入按传入的比较器有序。降序区间对默认 less 来说不是有序的，违反前提后行为未定义。重复元素、空区间与 back_inserter 本身都不会导致未定义。",
      },
    ],
    interview: [
      {
        q: "set_union 等算法为什么不要求参数是 std::set？",
        a: "它们只依赖有序区间和迭代器，不依赖具体容器，因此排序后的 vector、deque 或数组都可以使用。名字里的 set 表示数学集合运算的语义。这种设计把数据结构与算法解耦，也让算法可以复用在连续内存上，获得更好的缓存局部性。",
      },
      {
        q: "如何判断 B 是 A 的子集？如果两个集合无序呢？",
        a: "若两个序列已按同一比较器有序，直接调用 std::includes，时间 O(n+m)，并能处理重复元素的计数关系。若无序，可以先把两边排序再 includes，代价 O(n log n + m log m)；也可以用一个哈希表统计 A 的频次，再遍历 B 逐个扣减，平均 O(n+m)，但需要额外 O(n) 空间。",
      },
    ],
  },
];
