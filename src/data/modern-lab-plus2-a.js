// Native Lab · 现代 C++ 对象模型扩建（对象布局 / 五法则 / 拷贝消除）
// 与 modern.js 共用同一套 schema：concepts 只使用 p / h / code / table / callout / list。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖外部库与文件系统。

export const MODERN_LAB_PLUS2_A_LESSONS = [
  {
    id: "class-layout",
    trackId: "modern",
    module: "对象模型",
    chapter: "M07 / 对象布局",
    title: "类布局与对象大小：对齐、填充与重排",
    subtitle: "sizeof 不是成员大小之和：对齐把对象切成可寻址的槽位，空出来的字节就是填充。",
    difficulty: 2,
    minutes: 22,
    tags: ["对象布局", "对齐", "填充", "offsetof", "空基类优化"],
    objectives: [
      "按对齐规则手算成员偏移、对象大小与填充字节",
      "重排成员把填充压到最小，并判断这点收益是否值得",
      "说清 vptr、空基类优化与标准布局对 sizeof 和可移植性的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "对象的内存布局不是「成员按声明顺序紧挨着排」，而是「每个成员都落在自己对齐要求的整数倍偏移上」。编译器在成员之间插入填充字节，让 double 从 8 的倍数开始；结构体总大小再向上取整到所有成员对齐的最大值，这样数组里每个元素都满足对齐。于是 sizeof 经常大于成员大小之和，差值就是填充。",
      },
      {
        type: "code",
        title: "同一个结构体的两种排法",
        code:
          "struct Plain {\n" +
          "    char   c;   // 偏移 0\n" +
          "    double d;   // 偏移 8，中间 7 字节填充\n" +
          "    int    i;   // 偏移 16\n" +
          "};              // sizeof = 24\n" +
          "\n" +
          "struct Packed {\n" +
          "    double d;   // 偏移 0\n" +
          "    int    i;   // 偏移 8\n" +
          "    char   c;   // 偏移 12\n" +
          "};              // sizeof = 16\n",
      },
      {
        type: "h",
        text: "两条规则就够了",
      },
      {
        type: "p",
        text: "把游标从 0 开始：处理每个成员时，先把游标向上取整到它的对齐，这个位置就是偏移；再让游标前进该成员的大小。全部放完后，把游标向上取整到结构体的对齐，得到 sizeof。写成公式是 offset = ceil(cursor / align) * align，size = ceil(end / max_align) * max_align。成员的声明顺序不改变对齐要求，却直接决定填充总量。",
      },
      {
        type: "table",
        headers: [
          "类型",
          "大小（64 位）",
          "对齐",
        ],
        rows: [
          ["char", "1", "1"],
          ["short", "2", "2"],
          ["int", "4", "4"],
          ["long long", "8", "8"],
          ["double", "8", "8"],
          ["指针", "8", "8"],
          ["空类", "1", "1"],
        ],
      },
      {
        type: "p",
        text: "填充不是浪费，而是硬件契约。有些架构要求 8 字节访问落在 8 的倍数上，否则触发总线错误；x86 允许未对齐访问，但一次跨缓存行的读取要拆成两次访存。原子操作与 SIMD 加载对对齐有硬性要求。编译器在布局层面一次性满足这些要求，代价是几个字节的填充。",
      },
      {
        type: "code",
        title: "重排成员，填充自然消失",
        code:
          "struct Padded {\n" +
          "    char   flag;   // 偏移 0\n" +
          "    double value;  // 偏移 8\n" +
          "    int    code;   // 偏移 16\n" +
          "};                 // sizeof = 24，填充 11 字节\n" +
          "\n" +
          "struct Tight {\n" +
          "    double value;  // 偏移 0\n" +
          "    int    code;   // 偏移 8\n" +
          "    char   flag;   // 偏移 12\n" +
          "};                 // sizeof = 16，填充 3 字节\n",
      },
      {
        type: "callout",
        tone: "warn",
        title: "布局不是可移植契约",
        text: "标准只规定成员按声明顺序出现、标准布局类型的第一个成员偏移为 0，其余填充一律由 ABI 决定。所以不要把结构体直接 memcpy 到文件再换个编译器读回来，不要用「成员大小之和」当序列化长度，也不要在非标准布局类型上使用 offsetof。",
      },
      {
        type: "h",
        text: "多态对象首部多一个 vptr",
      },
      {
        type: "p",
        text: "只要类里有虚函数，对象里就会多一个指向虚函数表的指针，位置由实现决定：Itanium ABI（GCC、Clang）把它放在偏移 0，MSVC 也放在开头但细节不同。它是对象大小的一部分：struct WithVptr { virtual ~WithVptr() = default; int value; }; 在 64 位平台上 sizeof 是 16，value 从偏移 8 开始。派生类对象里基类子对象排在前面，所以多继承下把派生类指针转成第二个基类的指针时，地址会发生调整。",
      },
      {
        type: "code",
        title: "空基类优化与 no_unique_address",
        code:
          "struct Empty {};\n" +
          "\n" +
          "struct Derived : Empty {   // 空基类优化：基类子对象不占空间\n" +
          "    int x;                 // 偏移 0\n" +
          "};                         // sizeof = 4\n" +
          "\n" +
          "struct Tagged {\n" +
          "    [[no_unique_address]] Empty tag;  // C++20：空成员也不占位\n" +
          "    int x;\n" +
          "};\n",
      },
      {
        type: "p",
        text: "空基类优化让没有非静态数据成员、也没有虚函数的基类不占空间，标准库的分配器、比较器、哈希器正依赖这一点；C++20 的 [[no_unique_address]] 把同样的待遇给成员。但同一类型的两个空基类子对象仍然必须有不同地址，所以两个 Empty 基类不会都消失。比省几个字节更重要的是缓存：热点字段放在一起、冷热分离、别让两个线程写同一缓存行里的不同字段，这些收益通常大得多。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测量，再重排",
        text: "用 sizeof、alignof、offsetof 把假设写成 static_assert 或测试；重排只在结构体被大量实例化或字段被频繁访问时才值得。改布局前先确认它没有被跨进程、跨文件、跨语言共享。",
      },
    ],
    exercise: {
      title: "布局计算器：从成员表推出偏移与大小",
      brief:
        "给定一串成员的大小与对齐，按编译器的规则算出每个成员的偏移、对象大小和填充字节；再按对齐从大到小重排算一次，比较两种排法差多少空间。",
      requirements: [
        "第一行是成员数量 n，随后 n 行每行三个字段：名字、大小、对齐",
        "按声明顺序输出每个成员的偏移，格式为 offset 名字: 数字",
        "输出 size、align 与 padding：size 向上取整到最大对齐，padding 为 size 减去全部成员大小之和",
        "按 align 从大到小重排后再算一次，输出 reordered 为新的 size",
        "没有成员时输出 size: 0、align: 1、padding: 0 与 reordered: 0",
      ],
      starter:
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "struct Member {\n" +
        "    std::string name;\n" +
        "    std::size_t size = 0;\n" +
        "    std::size_t align = 1;\n" +
        "};\n" +
        "\n" +
        "std::size_t round_up(std::size_t value, std::size_t align) {\n" +
        "    // TODO: 返回不小于 value 且是 align 的倍数的最小值\n" +
        "    (void)align;\n" +
        "    return value;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    std::size_t n = 0;\n" +
        "    if (!(std::cin >> n)) return 0;\n" +
        "    std::vector<Member> members;\n" +
        "    members.reserve(n);\n" +
        "    for (std::size_t i = 0; i < n; ++i) {\n" +
        "        Member m;\n" +
        "        std::cin >> m.name >> m.size >> m.align;\n" +
        "        members.push_back(m);\n" +
        "    }\n" +
        "\n" +
        "    std::size_t cursor = 0;\n" +
        "    std::size_t max_align = 1;\n" +
        "    std::size_t payload = 0;\n" +
        "    for (const Member& m : members) {\n" +
        "        (void)m;\n" +
        "        // TODO: 先把游标对齐到 m.align，再记录偏移、前进 m.size，\n" +
        "        //       同时更新 max_align 与 payload\n" +
        "    }\n" +
        "\n" +
        "    // TODO: 输出每个成员的偏移，格式为 offset 名字: 数字\n" +
        "    const std::size_t size = round_up(cursor, max_align);\n" +
        "    std::cout << \"size: \" << size << '\\n';\n" +
        "    std::cout << \"align: \" << max_align << '\\n';\n" +
        "    std::cout << \"padding: \" << size - payload << '\\n';\n" +
        "\n" +
        "    std::vector<Member> packed = members;\n" +
        "    std::stable_sort(packed.begin(), packed.end(),\n" +
        "                     [](const Member& lhs, const Member& rhs) { return lhs.align > rhs.align; });\n" +
        "    (void)packed;\n" +
        "    // TODO: 用重排后的成员再算一次大小，输出 reordered\n" +
        "    std::cout << \"reordered: \" << size << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "struct Member {\n" +
        "    std::string name;\n" +
        "    std::size_t size = 0;\n" +
        "    std::size_t align = 1;\n" +
        "};\n" +
        "\n" +
        "struct Layout {\n" +
        "    std::vector<std::size_t> offsets;\n" +
        "    std::size_t size = 0;\n" +
        "    std::size_t align = 1;\n" +
        "};\n" +
        "\n" +
        "std::size_t round_up(std::size_t value, std::size_t align) {\n" +
        "    return (value + align - 1) / align * align;\n" +
        "}\n" +
        "\n" +
        "Layout compute(const std::vector<Member>& members) {\n" +
        "    Layout layout;\n" +
        "    layout.offsets.resize(members.size());\n" +
        "    std::size_t cursor = 0;\n" +
        "    std::size_t max_align = 1;\n" +
        "    for (std::size_t i = 0; i < members.size(); ++i) {\n" +
        "        cursor = round_up(cursor, members[i].align);\n" +
        "        layout.offsets[i] = cursor;\n" +
        "        cursor += members[i].size;\n" +
        "        max_align = std::max(max_align, members[i].align);\n" +
        "    }\n" +
        "    layout.align = max_align;\n" +
        "    layout.size = round_up(cursor, max_align);\n" +
        "    return layout;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    std::size_t n = 0;\n" +
        "    if (!(std::cin >> n)) return 0;\n" +
        "    std::vector<Member> members;\n" +
        "    members.reserve(n);\n" +
        "    for (std::size_t i = 0; i < n; ++i) {\n" +
        "        Member m;\n" +
        "        std::cin >> m.name >> m.size >> m.align;\n" +
        "        members.push_back(m);\n" +
        "    }\n" +
        "\n" +
        "    const Layout laid = compute(members);\n" +
        "    std::size_t payload = 0;\n" +
        "    for (const Member& m : members) payload += m.size;\n" +
        "    for (std::size_t i = 0; i < members.size(); ++i) {\n" +
        "        std::cout << \"offset \" << members[i].name << \": \" << laid.offsets[i] << '\\n';\n" +
        "    }\n" +
        "    std::cout << \"size: \" << laid.size << '\\n';\n" +
        "    std::cout << \"align: \" << laid.align << '\\n';\n" +
        "    std::cout << \"padding: \" << laid.size - payload << '\\n';\n" +
        "\n" +
        "    std::vector<Member> packed = members;\n" +
        "    std::stable_sort(packed.begin(), packed.end(),\n" +
        "                     [](const Member& lhs, const Member& rhs) { return lhs.align > rhs.align; });\n" +
        "    std::cout << \"reordered: \" << compute(packed).size << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      hint: "round_up 就是 (value + align - 1) / align * align。处理每个成员时先对齐游标再记偏移，循环结束后把总长再向上取整一次。padding 要把尾部填充算进去，它等于 size 减去所有成员大小之和；重排只需要把成员按 align 从大到小排序，再调用同一个计算函数。",
      success: "你能从成员表推出编译器给出的布局，也就明白了重排为什么省内存、为什么结构体不能随便 memcpy 出去。接下来看五个特殊成员函数如何共同守住这份布局。",
      tests: [
        {
          name: "尾部填充与对齐上取整",
          stdin: "2\na 4 4\nb 1 1\n",
          expected: "offset a: 0\noffset b: 4\nsize: 8\nalign: 4\npadding: 3\nreordered: 8\n",
        },
        {
          name: "对齐空洞产生填充",
          stdin: "3\na 1 1\nb 8 8\nc 1 1\n",
          expected: "offset a: 0\noffset b: 8\noffset c: 16\nsize: 24\nalign: 8\npadding: 14\nreordered: 16\n",
        },
        {
          name: "没有成员时对齐退化为 1",
          stdin: "0\n",
          expected: "size: 0\nalign: 1\npadding: 0\nreordered: 0\n",
        },
        {
          name: "综合：vptr 与数据成员同台",
          stdin: "5\nvptr 8 8\nflag 1 1\nid 4 4\nvalue 8 8\ntag 2 2\n",
          expected: "offset vptr: 0\noffset flag: 8\noffset id: 12\noffset value: 16\noffset tag: 24\nsize: 32\nalign: 8\npadding: 9\nreordered: 24\n",
        },
        {
          name: "综合：六成员布局与重排",
          stdin: "6\nvptr 8 8\nref 8 8\nflag 1 1\ncode 2 2\ncount 4 4\npad 1 1\n",
          expected: "offset vptr: 0\noffset ref: 8\noffset flag: 16\noffset code: 18\noffset count: 20\noffset pad: 24\nsize: 32\nalign: 8\npadding: 8\nreordered: 24\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "ABI 才是布局的最终解释者",
      },
      {
        type: "p",
        text: "Itanium ABI 规定虚表指针位于对象起始处、基类子对象按声明顺序排列、空基类不占空间；MSVC 在多重继承与虚基类上的细节不同，所以同一个类在两个编译器下的 sizeof 可能不同。这也是跨语言边界只能传标准布局的平凡类型的原因：JNI 与 FFI 的双方必须显式约定字段宽度与对齐，用 int32_t 而不是 long，用 alignas 固定对齐，不要指望两边编译器想到一块去。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "填充字节会泄露内存内容",
        text: "结构体的填充里是上一次留在栈上的数据。把整个对象 write 到网络或文件，会把残留内容一起送出去，这是被记录过的信息泄露来源。需要按字节传输时逐字段序列化，或者先用 memset 清零；不要假设填充本来就是 0。",
      },
    ],
    quiz: [
      {
        q: "struct Plain { char c; double d; int i; }; 在 64 位平台上 sizeof 是多少？",
        options: [
          "9",
          "16",
          "24",
          "32",
        ],
        answer: 2,
        explanation:
          "c 占偏移 0，double 要求 8 对齐所以从 8 开始，int 落在 16，总长 20 再向上取整到 8 的倍数得到 24，其中 11 字节是填充。",
      },
      {
        q: "offsetof 对下面哪一类类型有标准保证？",
        options: [
          "任意 class",
          "标准布局类型",
          "含虚函数的类",
          "成员访问权限不一致的类",
        ],
        answer: 1,
        explanation:
          "标准只对标准布局类型定义 offsetof；含虚函数或虚基类、成员访问权限不一致的类型都不满足标准布局，空基类不影响。非标准布局类型的偏移量由实现决定。",
      },
    ],
    interview: [
      {
        q: "一个含虚函数、两个 int 成员的类，对象里都有什么？sizeof 大概是多少？",
        a: "对象里先是一个虚表指针（Itanium ABI 放在偏移 0），随后是两个 int。64 位平台上通常是 8 + 4 + 4 = 16 字节，8 字节对齐。虚表本身不在对象里，每个类一份，对象只存指向它的指针。派生类对象会把基类子对象放在前面，多继承时第二个基类的子对象地址与派生类地址不同，所以指针转换需要做偏移调整。",
      },
      {
        q: "怎么减小一个结构体的大小？有什么风险？",
        a: "先量：用 sizeof 与 offsetof 确认填充在哪里，再把成员按对齐从大到小重排，通常能消掉大部分内部填充；极端情况下可以用 alignas 或编译器的 pack 选项改变对齐，或者把结构体数组拆成按字段分开的数组。风险是布局改变会影响二进制接口与序列化格式，packed 结构还会带来未对齐访问的性能损失甚至崩溃；跨进程、跨语言共享的结构体，重排前必须同步所有使用方。",
      },
    ],
  },
  {
    id: "rule-of-five",
    trackId: "modern",
    module: "对象模型",
    chapter: "M08 / 特殊成员函数",
    title: "五法则：五个特殊成员函数必须一起想",
    subtitle: "声明一个，编译器就收回另一个：五个特殊成员函数是一组联动的开关。",
    difficulty: 2,
    minutes: 24,
    tags: ["五法则", "特殊成员函数", "noexcept", "copy-and-swap", "Rule of Zero"],
    objectives: [
      "说清五个特殊成员函数在什么条件下被隐式声明、被删除或被抑制",
      "用 noexcept 与 copy-and-swap 写出满足强异常安全的实现",
      "判断何时该退回 Rule of Zero，把资源交给标准库类型",
    ],
    concepts: [
      {
        type: "p",
        text: "编译器会为一个类隐式声明五个特殊成员函数：析构、拷贝构造、拷贝赋值、移动构造、移动赋值。它们不是彼此独立的开关：你一旦声明其中一个，编译器就会收回某些隐式版本，规则写在标准里，也写在每个踩过坑的人的经验里。",
      },
      {
        type: "table",
        headers: [
          "你写了什么",
          "随之改变的是什么",
          "实际后果",
        ],
        rows: [
          ["析构函数", "移动构造与移动赋值不再被隐式声明", "std::move 退化为拷贝"],
          ["拷贝构造或拷贝赋值", "移动构造与移动赋值不再被隐式声明", "同上，右值绑定到 const 引用"],
          ["移动构造或移动赋值", "拷贝构造与拷贝赋值被定义为 deleted", "只能移动，拷贝会编译失败"],
          ["任意构造函数", "默认构造不再生成", "需要显式写 = default"],
          ["移动构造 = delete", "移动操作仍参与重载决议", "std::move 直接编译失败"],
        ],
      },
      {
        type: "code",
        title: "只声明析构函数，移动就退化成拷贝",
        code:
          "class Legacy {\n" +
          "public:\n" +
          "    explicit Legacy(std::string name) : name_(std::move(name)) {}\n" +
          "    Legacy(const Legacy& other) : name_(other.name_) {}\n" +
          "    ~Legacy() {}                     // 只多了这一行\n" +
          "\n" +
          "private:\n" +
          "    std::string name_;\n" +
          "};\n" +
          "\n" +
          "Legacy a(\"x\");\n" +
          "Legacy b = std::move(a);             // 调用的是拷贝构造，不是移动\n",
      },
      {
        type: "callout",
        tone: "danger",
        title: "= delete 的移动不是「退回拷贝」",
        text: "把移动构造写成 = delete 并不能让 std::move 改用拷贝：重载决议会选中这个被删除的函数，然后编译失败。要让移动退化为拷贝，正确做法是根本不声明移动操作；反过来，声明了移动操作会让拷贝操作被定义为 deleted，这正是「只能移动的类型」的实现方式。",
      },
      {
        type: "h",
        text: "noexcept 是契约的一部分",
      },
      {
        type: "p",
        text: "标准库容器扩容时要保证强异常安全：如果搬移元素时抛出异常，旧缓冲区已经部分搬走，无法回滚。于是 vector 用 move_if_noexcept 决策——元素可拷贝且移动构造没有标记 noexcept 时，宁可拷贝。结论很直接：移动构造与移动赋值应当标记 noexcept，否则你的类型在容器里会悄悄退化成拷贝，性能优势全部消失。",
      },
      {
        type: "code",
        title: "把 noexcept 写成可检查的契约",
        code:
          "class Buffer {\n" +
          "public:\n" +
          "    Buffer(Buffer&& other) noexcept\n" +
          "        : data_(std::exchange(other.data_, nullptr)),\n" +
          "          size_(std::exchange(other.size_, 0)) {}\n" +
          "\n" +
          "    Buffer& operator=(Buffer&& other) noexcept {\n" +
          "        if (this != &other) {\n" +
          "            delete[] data_;\n" +
          "            data_ = std::exchange(other.data_, nullptr);\n" +
          "            size_ = std::exchange(other.size_, 0);\n" +
          "        }\n" +
          "        return *this;\n" +
          "    }\n" +
          "\n" +
          "private:\n" +
          "    int* data_ = nullptr;\n" +
          "    std::size_t size_ = 0;\n" +
          "};\n" +
          "\n" +
          "static_assert(std::is_nothrow_move_constructible_v<Buffer>);\n",
      },
      {
        type: "p",
        text: "移动之后源对象处于「有效但未指定」的状态：标准只要求它能被安全析构、能被重新赋值，没要求它为空。因此业务代码不要依赖「移动后 size 一定是 0」，只依赖这两条保证。上面的实现把指针置空，是为了让源对象析构时不重复释放，而不是给调用方提供「已清空」的语义。",
      },
      {
        type: "h",
        text: "copy-and-swap：一次拷贝换两重保证",
      },
      {
        type: "p",
        text: "拷贝赋值最容易写错的两处是自赋值与异常安全。copy-and-swap 把复制放进临时对象：复制失败时原对象一个字节都没动，满足强异常保证；复制成功后用 noexcept 的 swap 接管，旧资源随临时对象析构。因为所有修改都发生在临时对象上，a = a 也天然安全。",
      },
      {
        type: "code",
        title: "copy-and-swap 的标准写法",
        code:
          "Buffer& operator=(const Buffer& other) {\n" +
          "    Buffer copy(other);   // 复制失败时原对象一个字节都没动\n" +
          "    swap(copy);           // noexcept 提交\n" +
          "    return *this;\n" +
          "}\n" +
          "\n" +
          "void swap(Buffer& other) noexcept {\n" +
          "    std::swap(data_, other.data_);\n" +
          "    std::swap(size_, other.size_);\n" +
          "}\n",
      },
      {
        type: "p",
        text: "如果类里只有 vector、string、unique_ptr 这类已经正确管理资源的成员，就一个特殊成员函数都不要写：编译器生成的版本逐成员处理，既正确又高效，这就是 Rule of Zero。手写五法则的唯一理由是你在管理原始资源，或者需要表达「只能移动」「禁止拷贝」这样的语义。",
      },
      {
        type: "list",
        items: [
          "需要自定义析构吗？需要，就同时检查拷贝与移动",
          "移动构造与移动赋值能标 noexcept 吗？能，就一定要标",
          "需要拷贝吗？不需要就 = delete，让错误在编译期暴露",
          "资源能交给标准库类型吗？能，就退回 Rule of Zero",
          "契约能用 static_assert 固化吗？能，就别只写在注释里",
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "把默认版本写出来",
        text: "= default 与「什么都不写」在语义上等价，但在评审时完全不同：写出来等于声明「我考虑过这个函数」。五个函数一起出现，读者一眼就能看出这个类的所有权模型。",
      },
    ],
    exercise: {
      title: "特殊成员调用计数器",
      brief:
        "实现一个持有堆数组的 Tracked 类，五个特殊成员函数各自计数；再实现一个只声明析构与拷贝的 Legacy，观察 std::move 如何退化成拷贝。主程序按命令驱动操作，最后打印每个函数的调用次数、存活对象数与 noexcept 检查结果。",
      requirements: [
        "支持 copy、move、assign 大小、move-assign 大小、legacy 五种命令",
        "Tracked 的五个特殊成员函数都要维护 ctor、copy_ctor、move_ctor、copy_assign、move_assign、dtor 与 live 计数",
        "移动构造与移动赋值标记 noexcept，结束时输出 noexcept_move 一行",
        "移动赋值必须处理自赋值，移动后的源对象要能被安全析构",
        "Legacy 只声明析构与拷贝，std::move 构造必须落到拷贝构造上；统计共输出 11 行",
      ],
      starter:
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <type_traits>\n" +
        "#include <utility>\n" +
        "\n" +
        "class Tracked {\n" +
        "public:\n" +
        "    explicit Tracked(int size = 0) : data_(new int[size > 0 ? size : 1]), size_(size) {\n" +
        "        ++ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Tracked(const Tracked& other) : data_(new int[other.capacity()]), size_(other.size_) {\n" +
        "        std::copy(other.data_, other.data_ + other.size_, data_);\n" +
        "        // TODO: 统计拷贝构造并维护 live\n" +
        "    }\n" +
        "\n" +
        "    Tracked(Tracked&& other) noexcept : data_(other.data_), size_(other.size_) {\n" +
        "        other.data_ = nullptr;\n" +
        "        other.size_ = 0;\n" +
        "        // TODO: 统计移动构造并维护 live\n" +
        "    }\n" +
        "\n" +
        "    Tracked& operator=(const Tracked& other) {\n" +
        "        // TODO: 先复制到新缓冲区再释放旧缓冲区，统计拷贝赋值\n" +
        "        (void)other;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    Tracked& operator=(Tracked&& other) noexcept {\n" +
        "        // TODO: 释放自己的缓冲区，接管 other 的资源，统计移动赋值\n" +
        "        (void)other;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Tracked() {\n" +
        "        delete[] data_;\n" +
        "        // TODO: 统计析构并维护 live\n" +
        "    }\n" +
        "\n" +
        "    std::size_t capacity() const { return size_ > 0 ? static_cast<std::size_t>(size_) : 1U; }\n" +
        "\n" +
        "    inline static int ctor = 0;\n" +
        "    inline static int copy_ctor = 0;\n" +
        "    inline static int move_ctor = 0;\n" +
        "    inline static int copy_assign = 0;\n" +
        "    inline static int move_assign = 0;\n" +
        "    inline static int dtor = 0;\n" +
        "    inline static int live = 0;\n" +
        "\n" +
        "private:\n" +
        "    int* data_ = nullptr;\n" +
        "    int size_ = 0;\n" +
        "};\n" +
        "\n" +
        "class Legacy {\n" +
        "public:\n" +
        "    explicit Legacy(const std::string& name) : name_(name) {\n" +
        "        ++ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Legacy(const Legacy& other) : name_(other.name_) {\n" +
        "        ++copy_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Legacy& operator=(const Legacy& other) {\n" +
        "        name_ = other.name_;\n" +
        "        ++copy_assign;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Legacy() {\n" +
        "        ++dtor;\n" +
        "        --live;\n" +
        "    }\n" +
        "\n" +
        "    inline static int ctor = 0;\n" +
        "    inline static int copy_ctor = 0;\n" +
        "    inline static int move_ctor = 0;\n" +
        "    inline static int copy_assign = 0;\n" +
        "    inline static int dtor = 0;\n" +
        "    inline static int live = 0;\n" +
        "\n" +
        "private:\n" +
        "    std::string name_;\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int size = 0;\n" +
        "    if (!(std::cin >> size)) return 0;\n" +
        "    {\n" +
        "        Tracked current(size);\n" +
        "        std::string command;\n" +
        "        while (std::cin >> command) {\n" +
        "            if (command == \"copy\") {\n" +
        "                Tracked copy = current;\n" +
        "                (void)copy;\n" +
        "            } else if (command == \"move\") {\n" +
        "                Tracked moved = std::move(current);\n" +
        "                (void)moved;\n" +
        "            } else if (command == \"assign\") {\n" +
        "                int next = 0;\n" +
        "                std::cin >> next;\n" +
        "                Tracked temp(next);\n" +
        "                current = temp;\n" +
        "            } else if (command == \"move-assign\") {\n" +
        "                int next = 0;\n" +
        "                std::cin >> next;\n" +
        "                // TODO: 用临时对象触发一次移动赋值\n" +
        "            } else if (command == \"legacy\") {\n" +
        "                // TODO: 构造 Legacy 并对它执行 std::move 构造，观察计数\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::cout << \"ctor: \" << Tracked::ctor << '\\n';\n" +
        "    std::cout << \"copy_ctor: \" << Tracked::copy_ctor << '\\n';\n" +
        "    std::cout << \"move_ctor: \" << Tracked::move_ctor << '\\n';\n" +
        "    std::cout << \"copy_assign: \" << Tracked::copy_assign << '\\n';\n" +
        "    std::cout << \"move_assign: \" << Tracked::move_assign << '\\n';\n" +
        "    std::cout << \"dtor: \" << Tracked::dtor << '\\n';\n" +
        "    std::cout << \"live: \" << Tracked::live << '\\n';\n" +
        "    std::cout << \"legacy_ctor: \" << Legacy::ctor << '\\n';\n" +
        "    std::cout << \"legacy_copy: \" << Legacy::copy_ctor << '\\n';\n" +
        "    std::cout << \"legacy_move: \" << Legacy::move_ctor << '\\n';\n" +
        "    std::cout << \"noexcept_move: \" << std::is_nothrow_move_constructible_v<Tracked> << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <type_traits>\n" +
        "#include <utility>\n" +
        "\n" +
        "class Tracked {\n" +
        "public:\n" +
        "    explicit Tracked(int size = 0) : data_(new int[size > 0 ? size : 1]), size_(size) {\n" +
        "        ++ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Tracked(const Tracked& other) : data_(new int[other.capacity()]), size_(other.size_) {\n" +
        "        std::copy(other.data_, other.data_ + other.size_, data_);\n" +
        "        ++copy_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Tracked(Tracked&& other) noexcept : data_(other.data_), size_(other.size_) {\n" +
        "        other.data_ = nullptr;\n" +
        "        other.size_ = 0;\n" +
        "        ++move_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Tracked& operator=(const Tracked& other) {\n" +
        "        ++copy_assign;\n" +
        "        if (this != &other) {\n" +
        "            int* fresh = new int[other.capacity()];\n" +
        "            std::copy(other.data_, other.data_ + other.size_, fresh);\n" +
        "            delete[] data_;\n" +
        "            data_ = fresh;\n" +
        "            size_ = other.size_;\n" +
        "        }\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    Tracked& operator=(Tracked&& other) noexcept {\n" +
        "        ++move_assign;\n" +
        "        if (this != &other) {\n" +
        "            delete[] data_;\n" +
        "            data_ = other.data_;\n" +
        "            size_ = other.size_;\n" +
        "            other.data_ = nullptr;\n" +
        "            other.size_ = 0;\n" +
        "        }\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Tracked() {\n" +
        "        delete[] data_;\n" +
        "        ++dtor;\n" +
        "        --live;\n" +
        "    }\n" +
        "\n" +
        "    std::size_t capacity() const { return size_ > 0 ? static_cast<std::size_t>(size_) : 1U; }\n" +
        "\n" +
        "    inline static int ctor = 0;\n" +
        "    inline static int copy_ctor = 0;\n" +
        "    inline static int move_ctor = 0;\n" +
        "    inline static int copy_assign = 0;\n" +
        "    inline static int move_assign = 0;\n" +
        "    inline static int dtor = 0;\n" +
        "    inline static int live = 0;\n" +
        "\n" +
        "private:\n" +
        "    int* data_ = nullptr;\n" +
        "    int size_ = 0;\n" +
        "};\n" +
        "\n" +
        "class Legacy {\n" +
        "public:\n" +
        "    explicit Legacy(const std::string& name) : name_(name) {\n" +
        "        ++ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Legacy(const Legacy& other) : name_(other.name_) {\n" +
        "        ++copy_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Legacy& operator=(const Legacy& other) {\n" +
        "        name_ = other.name_;\n" +
        "        ++copy_assign;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Legacy() {\n" +
        "        ++dtor;\n" +
        "        --live;\n" +
        "    }\n" +
        "\n" +
        "    inline static int ctor = 0;\n" +
        "    inline static int copy_ctor = 0;\n" +
        "    inline static int move_ctor = 0;\n" +
        "    inline static int copy_assign = 0;\n" +
        "    inline static int dtor = 0;\n" +
        "    inline static int live = 0;\n" +
        "\n" +
        "private:\n" +
        "    std::string name_;\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int size = 0;\n" +
        "    if (!(std::cin >> size)) return 0;\n" +
        "    {\n" +
        "        Tracked current(size);\n" +
        "        std::string command;\n" +
        "        while (std::cin >> command) {\n" +
        "            if (command == \"copy\") {\n" +
        "                Tracked copy = current;\n" +
        "                (void)copy;\n" +
        "            } else if (command == \"move\") {\n" +
        "                Tracked moved = std::move(current);\n" +
        "                (void)moved;\n" +
        "            } else if (command == \"assign\") {\n" +
        "                int next = 0;\n" +
        "                std::cin >> next;\n" +
        "                Tracked temp(next);\n" +
        "                current = temp;\n" +
        "            } else if (command == \"move-assign\") {\n" +
        "                int next = 0;\n" +
        "                std::cin >> next;\n" +
        "                current = Tracked(next);\n" +
        "            } else if (command == \"legacy\") {\n" +
        "                Legacy source(\"legacy\");\n" +
        "                Legacy clone = std::move(source);\n" +
        "                (void)clone;\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::cout << \"ctor: \" << Tracked::ctor << '\\n';\n" +
        "    std::cout << \"copy_ctor: \" << Tracked::copy_ctor << '\\n';\n" +
        "    std::cout << \"move_ctor: \" << Tracked::move_ctor << '\\n';\n" +
        "    std::cout << \"copy_assign: \" << Tracked::copy_assign << '\\n';\n" +
        "    std::cout << \"move_assign: \" << Tracked::move_assign << '\\n';\n" +
        "    std::cout << \"dtor: \" << Tracked::dtor << '\\n';\n" +
        "    std::cout << \"live: \" << Tracked::live << '\\n';\n" +
        "    std::cout << \"legacy_ctor: \" << Legacy::ctor << '\\n';\n" +
        "    std::cout << \"legacy_copy: \" << Legacy::copy_ctor << '\\n';\n" +
        "    std::cout << \"legacy_move: \" << Legacy::move_ctor << '\\n';\n" +
        "    std::cout << \"noexcept_move: \" << std::is_nothrow_move_constructible_v<Tracked> << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      hint: "拷贝赋值先分配新缓冲区再释放旧的，顺序反了会在 new 抛异常时留下悬垂指针。移动构造只接管指针，然后立刻把源对象置空。legacy 分支里对 Legacy 执行 std::move 并构造新对象，计数器会告诉你它走的是拷贝构造。",
      success: "你让五个函数互相一致，也用计数器证明了「声明析构就丢失移动」这条规则。返回值那条路上还有一次拷贝可以省掉，下一节看编译器怎么把它变成零。",
      tests: [
        {
          name: "拷贝构造与销毁",
          stdin: "3\ncopy\n",
          expected: "ctor: 1\ncopy_ctor: 1\nmove_ctor: 0\ncopy_assign: 0\nmove_assign: 0\ndtor: 2\nlive: 0\nlegacy_ctor: 0\nlegacy_copy: 0\nlegacy_move: 0\nnoexcept_move: 1\n",
        },
        {
          name: "拷贝赋值走独立路径",
          stdin: "3\nassign 5\n",
          expected: "ctor: 2\ncopy_ctor: 0\nmove_ctor: 0\ncopy_assign: 1\nmove_assign: 0\ndtor: 2\nlive: 0\nlegacy_ctor: 0\nlegacy_copy: 0\nlegacy_move: 0\nnoexcept_move: 1\n",
        },
        {
          name: "移动赋值接管资源",
          stdin: "3\nmove-assign 5\n",
          expected: "ctor: 2\ncopy_ctor: 0\nmove_ctor: 0\ncopy_assign: 0\nmove_assign: 1\ndtor: 2\nlive: 0\nlegacy_ctor: 0\nlegacy_copy: 0\nlegacy_move: 0\nnoexcept_move: 1\n",
        },
        {
          name: "综合：五种操作全走一遍",
          stdin: "2\ncopy\nmove\nassign 4\nmove-assign 6\n",
          expected: "ctor: 3\ncopy_ctor: 1\nmove_ctor: 1\ncopy_assign: 1\nmove_assign: 1\ndtor: 5\nlive: 0\nlegacy_ctor: 0\nlegacy_copy: 0\nlegacy_move: 0\nnoexcept_move: 1\n",
        },
        {
          name: "综合：移动退化为拷贝的 Legacy",
          stdin: "3\nlegacy\ncopy\nlegacy\n",
          expected: "ctor: 1\ncopy_ctor: 1\nmove_ctor: 0\ncopy_assign: 0\nmove_assign: 0\ndtor: 2\nlive: 0\nlegacy_ctor: 2\nlegacy_copy: 2\nlegacy_move: 0\nnoexcept_move: 1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "隐式生成的完整规则",
      },
      {
        type: "p",
        text: "默认构造只在没有任何用户声明的构造函数时生成；析构默认是 noexcept 的；声明移动操作会让拷贝操作被定义为 deleted，而不是「不存在」，所以拷贝请求会在重载决议阶段直接失败；声明拷贝不会删除移动，只是让移动不被声明，于是右值绑定到 const 引用。另外，引用成员与 const 成员会让拷贝赋值被定义为 deleted，因为它们无法被重新绑定或赋值。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "浅拷贝的两种死法",
        text: "默认拷贝构造逐成员复制指针，两个对象指向同一块内存：先析构的释放后，另一个变成悬垂指针；两个都析构就是 double free。默认拷贝赋值更糟，它先覆盖指针，再让旧缓冲区无人释放，一次赋值泄漏一块内存。手写五法则之前，先问自己能不能换成 vector 或 unique_ptr。",
      },
    ],
    quiz: [
      {
        q: "一个类只声明了析构函数，对它执行 std::move 会调用什么？",
        options: [
          "移动构造",
          "编译失败",
          "拷贝构造",
          "两个都调用一次",
        ],
        answer: 2,
        explanation:
          "声明析构函数会抑制移动构造与移动赋值的隐式声明，右值于是绑定到 const 引用，调用拷贝构造。如果拷贝也被删除，这个类将无法移动。",
      },
      {
        q: "移动构造没有标记 noexcept，最直接的后果是什么？",
        options: [
          "vector 扩容时可能改用拷贝",
          "无法通过编译",
          "移动构造会退化成拷贝构造",
          "析构函数不再被调用",
        ],
        answer: 0,
        explanation:
          "vector 用 move_if_noexcept 决策：元素可拷贝且移动不 noexcept 时选择拷贝，以保证强异常安全。移动本身没有退化，是容器放弃了它。",
      },
    ],
    interview: [
      {
        q: "三法则、五法则、零法则分别在说什么？",
        a: "三法则来自 C++98：需要自定义析构、拷贝构造或拷贝赋值中的任何一个，通常三个都要写，因为它们共同定义资源的生命周期。五法则加上移动构造与移动赋值，并把 noexcept 纳入契约；声明其中一个会抑制或删除其余几个的隐式版本。零法则说：把资源交给 vector、string、unique_ptr，五个函数全部让编译器生成，手写特殊成员函数只在管理原始资源或表达特殊语义时才必要。",
      },
      {
        q: "为什么移动构造要标 noexcept？什么时候不该标？",
        a: "vector 扩容用 move_if_noexcept 决策，移动不 noexcept 时宁可拷贝以保证强异常安全，于是容器性能悄悄退化。标记之前要确认移动真的不会抛：如果移动里要做可能失败的操作（分配、加锁、调用未知代码），就不要标，否则异常会直接 terminate。除移动之外，swap 与析构也应保持 noexcept。",
      },
    ],
  },
  {
    id: "copy-elision",
    trackId: "modern",
    module: "对象模型",
    chapter: "M09 / 返回值与省略",
    title: "拷贝消除：让返回值不付拷贝的账",
    subtitle: "有些拷贝不是被优化掉的，而是语言规定根本不发生。",
    difficulty: 2,
    minutes: 20,
    tags: ["拷贝消除", "RVO", "NRVO", "prvalue", "移动语义"],
    objectives: [
      "区分强制拷贝消除与可选的 NRVO",
      "说清哪些写法会产生临时对象、哪些直接初始化目标对象",
      "用计数器验证返回值、按值传参与容器插入的真实拷贝与移动次数",
    ],
    concepts: [
      {
        type: "p",
        text: "一个函数按值返回对象，历史上要经过三步：在函数里构造局部对象，拷贝或移动出返回值，再初始化调用方的对象。编译器一直被允许省略中间的拷贝；C++17 起，其中一部分从「允许省略」升级为「必须省略」，这就是 guaranteed copy elision。",
      },
      {
        type: "code",
        title: "返回值的零拷贝路径",
        code:
          "Probe make() {\n" +
          "    return Probe(7);   // 直接在调用方预留的空间里构造\n" +
          "}\n" +
          "\n" +
          "Probe p = make();      // 没有临时对象，没有拷贝，没有移动\n",
      },
      {
        type: "h",
        text: "强制省略：prvalue 直接初始化目标对象",
      },
      {
        type: "p",
        text: "C++17 把 prvalue 重新定义为「尚未物化的初始化表达式」：它不是一个临时对象，而是用来初始化某个对象的表达式。T t = T();、T t = f();（f 返回 T）、consume(T()) 这三处都直接用 prvalue 初始化最终对象，拷贝构造与移动构造根本不参与重载决议。即使拷贝构造里有计数、有日志、有副作用，也一次都不会发生。",
      },
      {
        type: "code",
        title: "三种写法，同样零拷贝",
        code:
          "T a = T();           // 直接初始化\n" +
          "T b = make();        // 函数返回 prvalue\n" +
          "consume(T());        // 按值传参\n" +
          "\n" +
          "T c = std::move(a);  // 这一行不一样：a 是具名对象，会调用移动构造\n",
      },
      {
        type: "callout",
        tone: "warn",
        title: "return std::move(x) 是负优化",
        text: "具名局部变量只有在 return 语句直接写变量名时才具备 NRVO 资格；写成 return std::move(x) 会把表达式变成右值，编译器于是只能调用移动构造，反而多一次移动。返回成员变量、返回参数时同理。直接写 return x; 就好。",
      },
      {
        type: "p",
        text: "NRVO（具名返回值优化）仍然是「允许但不保证」：标准不要求编译器把局部对象直接构造在返回值位置，不同编译器、不同优化级别、不同函数体复杂度都可能给出不同结果。所以既不要依赖它一定发生（比如省掉移动构造的正确性），也不要依赖它一定不发生（比如靠拷贝构造的副作用计数）。",
      },
      {
        type: "table",
        headers: [
          "场景",
          "是否省略",
          "是否保证",
        ],
        rows: [
          ["return T(...);", "是", "保证"],
          ["T t = T();", "是", "保证"],
          ["consume(T());", "是", "保证"],
          ["return 局部变量;", "通常省略", "不保证，NRVO"],
          ["return std::move(局部);", "否，调用移动构造", "不保证，多一次移动"],
          ["push_back(Probe(1))", "否，一次移动", "reserve 后次数确定"],
        ],
      },
      {
        type: "p",
        text: "省略会改变可观察行为：拷贝消除不要求拷贝构造可访问，也不会调用它，所以「在拷贝构造里打印一行」这种观察手段在强制省略面前完全失效。反过来说，不要用拷贝次数判断程序逻辑，也不要假设拷贝一定会发生。",
      },
      {
        type: "code",
        title: "用计数器看见省略",
        code:
          "struct Probe {\n" +
          "    Probe() { ++ctor; }\n" +
          "    Probe(const Probe&) { ++copy_ctor; }\n" +
          "    Probe(Probe&&) noexcept { ++move_ctor; }\n" +
          "    ~Probe() { ++dtor; }\n" +
          "};\n" +
          "\n" +
          "Probe p = make();          // ctor 加一，copy 与 move 都是 0\n" +
          "Probe q = std::move(p);    // move_ctor 加一\n",
      },
      {
        type: "h",
        text: "传参与容器",
      },
      {
        type: "p",
        text: "按值传参接受 prvalue 时同样零拷贝；需要把参数存进成员时写 std::move(param)，这是「我接管这个值」的标准写法。容器这边：emplace_back 直接在容器内存上构造元素，push_back(Probe(1)) 会先有一个临时对象再移动进去，所以是一次移动。reserve 之后 push_back 不会因为扩容而搬迁元素，观察到的次数才是确定的。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "返回值的三条纪律",
        text: "不要在返回类型上加 const，它会挡住移动；不要在 return 语句里写 std::move，它会挡住 NRVO；不要返回局部对象的引用或指针。剩下的交给语言：该省略的地方一定会省略，不该省略的地方写清楚所有权就够了。",
      },
    ],
    exercise: {
      title: "拷贝消除观察器",
      brief:
        "写一个带计数器的 Probe，实现五种返回与插入场景，用命令逐个触发并打印本次场景的拷贝与移动次数，最后汇总。目标是用数字证明：哪些拷贝真的不存在，哪些只是被优化掉。",
      requirements: [
        "支持 prvalue、copy-init、branch、emplace、push 五种命令，读到文件结束",
        "每条命令打印「命令 copies: 次数 moves: 次数」，只统计本次场景新增的调用",
        "prvalue 场景必须零拷贝零移动；copy-init 场景必须有一次拷贝",
        "emplace 与 push 都要先 reserve，保证观察到的次数不受扩容影响",
        "结束时输出 total copies、total moves 与 live 三行，live 必须为 0",
      ],
      starter:
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "class Probe {\n" +
        "public:\n" +
        "    explicit Probe(int id = 0) : id_(id) {\n" +
        "        ++ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Probe(const Probe& other) : id_(other.id_) {\n" +
        "        ++copy_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Probe(Probe&& other) noexcept : id_(other.id_) {\n" +
        "        other.id_ = -1;\n" +
        "        ++move_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Probe& operator=(const Probe& other) {\n" +
        "        id_ = other.id_;\n" +
        "        ++copy_assign;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    Probe& operator=(Probe&& other) noexcept {\n" +
        "        id_ = other.id_;\n" +
        "        other.id_ = -1;\n" +
        "        ++move_assign;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Probe() {\n" +
        "        ++dtor;\n" +
        "        --live;\n" +
        "    }\n" +
        "\n" +
        "    static void reset() {\n" +
        "        copy_ctor = 0;\n" +
        "        move_ctor = 0;\n" +
        "        copy_assign = 0;\n" +
        "        move_assign = 0;\n" +
        "    }\n" +
        "\n" +
        "    inline static int ctor = 0;\n" +
        "    inline static int copy_ctor = 0;\n" +
        "    inline static int move_ctor = 0;\n" +
        "    inline static int copy_assign = 0;\n" +
        "    inline static int move_assign = 0;\n" +
        "    inline static int dtor = 0;\n" +
        "    inline static int live = 0;\n" +
        "\n" +
        "private:\n" +
        "    int id_ = 0;\n" +
        "};\n" +
        "\n" +
        "Probe make_prvalue() {\n" +
        "    return Probe(7);\n" +
        "}\n" +
        "\n" +
        "Probe pick(bool left) {\n" +
        "    // TODO: 构造两个局部 Probe，用条件表达式返回其中一个，\n" +
        "    //       这种写法拿不到 NRVO，必然发生一次移动\n" +
        "    (void)left;\n" +
        "    return Probe(0);\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int total_copy = 0;\n" +
        "    int total_move = 0;\n" +
        "    std::string command;\n" +
        "    while (std::cin >> command) {\n" +
        "        Probe::reset();\n" +
        "        {\n" +
        "            if (command == \"prvalue\") {\n" +
        "                // TODO: 用 make_prvalue() 的返回值初始化一个 Probe\n" +
        "            } else if (command == \"copy-init\") {\n" +
        "                // TODO: 先构造源对象，再用它拷贝初始化另一个 Probe\n" +
        "            } else if (command == \"branch\") {\n" +
        "                // TODO: 用 pick 的返回值初始化一个 Probe\n" +
        "            } else if (command == \"emplace\") {\n" +
        "                // TODO: reserve 之后用 emplace_back 插入一个元素\n" +
        "            } else if (command == \"push\") {\n" +
        "                // TODO: reserve 之后用 push_back 插入一个临时对象\n" +
        "            }\n" +
        "        }\n" +
        "        const int copies = Probe::copy_ctor;\n" +
        "        const int moves = Probe::move_ctor;\n" +
        "        total_copy += copies;\n" +
        "        total_move += moves;\n" +
        "        std::cout << command << \" copies: \" << copies << \" moves: \" << moves << '\\n';\n" +
        "    }\n" +
        "    std::cout << \"total copies: \" << total_copy << '\\n';\n" +
        "    std::cout << \"total moves: \" << total_move << '\\n';\n" +
        "    std::cout << \"live: \" << Probe::live << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "class Probe {\n" +
        "public:\n" +
        "    explicit Probe(int id = 0) : id_(id) {\n" +
        "        ++ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Probe(const Probe& other) : id_(other.id_) {\n" +
        "        ++copy_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Probe(Probe&& other) noexcept : id_(other.id_) {\n" +
        "        other.id_ = -1;\n" +
        "        ++move_ctor;\n" +
        "        ++live;\n" +
        "    }\n" +
        "\n" +
        "    Probe& operator=(const Probe& other) {\n" +
        "        id_ = other.id_;\n" +
        "        ++copy_assign;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    Probe& operator=(Probe&& other) noexcept {\n" +
        "        id_ = other.id_;\n" +
        "        other.id_ = -1;\n" +
        "        ++move_assign;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Probe() {\n" +
        "        ++dtor;\n" +
        "        --live;\n" +
        "    }\n" +
        "\n" +
        "    static void reset() {\n" +
        "        copy_ctor = 0;\n" +
        "        move_ctor = 0;\n" +
        "        copy_assign = 0;\n" +
        "        move_assign = 0;\n" +
        "    }\n" +
        "\n" +
        "    inline static int ctor = 0;\n" +
        "    inline static int copy_ctor = 0;\n" +
        "    inline static int move_ctor = 0;\n" +
        "    inline static int copy_assign = 0;\n" +
        "    inline static int move_assign = 0;\n" +
        "    inline static int dtor = 0;\n" +
        "    inline static int live = 0;\n" +
        "\n" +
        "private:\n" +
        "    int id_ = 0;\n" +
        "};\n" +
        "\n" +
        "Probe make_prvalue() {\n" +
        "    return Probe(7);\n" +
        "}\n" +
        "\n" +
        "Probe pick(bool left) {\n" +
        "    Probe first(1);\n" +
        "    Probe second(2);\n" +
        "    return left ? std::move(first) : std::move(second);\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int total_copy = 0;\n" +
        "    int total_move = 0;\n" +
        "    std::string command;\n" +
        "    while (std::cin >> command) {\n" +
        "        Probe::reset();\n" +
        "        {\n" +
        "            if (command == \"prvalue\") {\n" +
        "                Probe p = make_prvalue();\n" +
        "                (void)p;\n" +
        "            } else if (command == \"copy-init\") {\n" +
        "                Probe source(1);\n" +
        "                Probe copy = source;\n" +
        "                (void)copy;\n" +
        "            } else if (command == \"branch\") {\n" +
        "                Probe p = pick(true);\n" +
        "                (void)p;\n" +
        "            } else if (command == \"emplace\") {\n" +
        "                std::vector<Probe> items;\n" +
        "                items.reserve(4);\n" +
        "                items.emplace_back(1);\n" +
        "            } else if (command == \"push\") {\n" +
        "                std::vector<Probe> items;\n" +
        "                items.reserve(4);\n" +
        "                items.push_back(Probe(1));\n" +
        "            }\n" +
        "        }\n" +
        "        const int copies = Probe::copy_ctor;\n" +
        "        const int moves = Probe::move_ctor;\n" +
        "        total_copy += copies;\n" +
        "        total_move += moves;\n" +
        "        std::cout << command << \" copies: \" << copies << \" moves: \" << moves << '\\n';\n" +
        "    }\n" +
        "    std::cout << \"total copies: \" << total_copy << '\\n';\n" +
        "    std::cout << \"total moves: \" << total_move << '\\n';\n" +
        "    std::cout << \"live: \" << Probe::live << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      hint: "Probe::reset 会把拷贝与移动计数清零，所以场景结束后直接读计数就是本次的增量。branch 场景用条件表达式返回两个局部对象之一，这种写法拿不到 NRVO，必然发生一次移动。emplace 与 push 都要先 reserve(4)，否则扩容搬迁会污染计数。",
      success: "你能用数字说明哪一次拷贝根本不存在、哪一次只是被优化掉。把这套判断用到接口设计上，返回值就不再是性能负担。",
      tests: [
        {
          name: "prvalue 返回零拷贝",
          stdin: "prvalue\n",
          expected: "prvalue copies: 0 moves: 0\ntotal copies: 0\ntotal moves: 0\nlive: 0\n",
        },
        {
          name: "具名对象初始化仍要拷贝",
          stdin: "copy-init\n",
          expected: "copy-init copies: 1 moves: 0\ntotal copies: 1\ntotal moves: 0\nlive: 0\n",
        },
        {
          name: "就地构造与临时对象",
          stdin: "emplace\npush\n",
          expected: "emplace copies: 0 moves: 0\npush copies: 0 moves: 1\ntotal copies: 0\ntotal moves: 1\nlive: 0\n",
        },
        {
          name: "综合：五种场景连续观察",
          stdin: "prvalue\ncopy-init\nbranch\nemplace\npush\n",
          expected: "prvalue copies: 0 moves: 0\ncopy-init copies: 1 moves: 0\nbranch copies: 0 moves: 1\nemplace copies: 0 moves: 0\npush copies: 0 moves: 1\ntotal copies: 1\ntotal moves: 2\nlive: 0\n",
        },
        {
          name: "综合：重复场景与累计计数",
          stdin: "push\nbranch\npush\nprvalue\nemplace\n",
          expected: "push copies: 0 moves: 1\nbranch copies: 0 moves: 1\npush copies: 0 moves: 1\nprvalue copies: 0 moves: 0\nemplace copies: 0 moves: 0\ntotal copies: 0\ntotal moves: 3\nlive: 0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "prvalue、xvalue 与物化",
      },
      {
        type: "p",
        text: "C++17 起 prvalue 不是对象，而是「可以初始化对象的表达式」；当它被绑定到引用或需要对象身份时，才物化成临时对象。这解释了为什么 T t = T(); 里没有临时对象，而 const T& r = T(); 会物化一个临时对象并延长它的生命周期。移动语义处理的是 xvalue：具名对象被 std::move 转成右值引用后的表达式。理解这三类值类别，才能判断某一行代码到底该不该出现拷贝。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "别把省拷贝当成万能药",
        text: "返回值优化省下的通常只是一次移动，代价常常只是几个指针的赋值。真正的大头是算法复杂度、内存分配次数与缓存未命中。先测量再优化：用计数器确认拷贝次数，用性能工具确认热点，别为了「零拷贝」把接口改成输出参数而牺牲可读性。",
      },
    ],
    quiz: [
      {
        q: "C++17 起，T t = make();（make 按值返回 T）会发生几次移动构造？",
        options: [
          "1 次",
          "0 次",
          "取决于优化级别",
          "2 次",
        ],
        answer: 1,
        explanation:
          "make 的返回值是 prvalue，直接用来初始化 t，属于强制拷贝消除，拷贝与移动构造都不参与，与优化级别无关。",
      },
      {
        q: "为什么 return std::move(local); 常常是负优化？",
        options: [
          "移动构造比拷贝构造慢",
          "它会导致对象被析构两次",
          "它会调用被删除的函数",
          "它让局部对象失去 NRVO 资格，多一次移动",
        ],
        answer: 3,
        explanation:
          "return 语句直接写变量名时编译器可以做 NRVO，把 local 构造在返回值位置；写成 std::move(local) 后表达式变成右值，只能调用移动构造，于是多了一次移动。",
      },
    ],
    interview: [
      {
        q: "C++17 的强制拷贝消除和 NRVO 有什么区别？",
        a: "强制消除针对 prvalue：return T();、T t = T();、按值传参 prvalue 都直接用表达式初始化目标对象，不产生临时对象，也不调用拷贝或移动构造，这是语言规则，与编译器优化级别无关。NRVO 针对具名局部变量：return local; 时允许把 local 直接构造在返回值位置，但标准不保证，编译器可以选择不省。两者都会改变可观察行为，差别在于一个是语义规定，一个是实现自由。",
      },
      {
        q: "函数返回大对象时，你会怎么写？",
        a: "直接按值返回，return 语句里只写变量名或构造表达式，不加 std::move、不加 const；让编译器做省略，最坏情况也有隐式移动。如果调用方需要复用缓冲区，再考虑传入输出参数或使用对象池，但那是接口层面的权衡，不应该为了省一次移动牺牲可读性。返回引用只适用于返回成员或静态对象，返回局部对象的引用是悬垂引用。",
      },
    ],
  },
];
