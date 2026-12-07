// Native Lab · 现代 C++ 扩建 G 卷
// 资源与泛型补完：分配器感知、小缓冲优化与自定义删除器三个主题，全部为纯 C++20 stdin/stdout 实验。
// 每课五组自动测试，其中后两组为综合测试，覆盖多个学习目标。

export const MODERN_LAB_PLUS2_G_LESSONS = [
  {
    id: "allocator-aware",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M16 / 分配器感知",
    title: "分配器感知：容器的内存策略",
    subtitle: "容器把分配器当参数，而不是把来源写死；换一个分配器，就换了一套内存账本。",
    difficulty: 3,
    minutes: 32,
    tags: ["allocator", "allocator_traits", "有状态分配器", "内存池", "传播"],
    objectives: [
      "写出满足 allocator_traits 要求的最小分配器，并说清 value_type、rebind 与相等比较的作用",
      "用 propagate_on_container_* 三个开关解释容器拷贝、移动与交换时分配器的去向",
      "用有状态分配器把 STL 容器接到 Arena 上，并核算分配次数、当前字节与峰值字节",
    ],
    concepts: [
      {
        type: "p",
        text: "分配器不是 malloc 的别名，而是容器暴露出来的内存策略参数。std::vector 的第二个模板参数就是分配器：容器的每一次扩容、每一个节点的申请都要经过它。默认的 std::allocator 只是把请求转发给 operator new，所以大多数人从没注意过它的存在。一旦把它参数化，同一份容器代码就能跑在栈上缓冲、内存池、共享内存或带统计的调试分配器上，而容器本身的逻辑一行都不用改。",
      },
      {
        type: "code",
        title: "一个只做转发的最小分配器",
        code: `#include <cstddef>

class Arena;

template <typename T>
struct BumpAllocator {
    using value_type = T;

    explicit BumpAllocator(Arena& arena) noexcept : arena(&arena) {}

    T* allocate(std::size_t count) {
        void* raw = arena->allocate(count * sizeof(T), alignof(T));
        return static_cast<T*>(raw);
    }

    void deallocate(T*, std::size_t) noexcept {}

    Arena* arena;
};`,
      },
      {
        type: "h",
        text: "allocator_traits：分配器的能力清单",
      },
      {
        type: "p",
        text: "容器并不会直接调用分配器上所有可能的方法，而是统一通过 std::allocator_traits 访问。traits 提供 allocate、deallocate、construct、destroy、max_size，以及拷贝容器时用的 select_on_container_copy_construction，还有三个传播开关。只要写出 value_type、allocate、deallocate，其余成员都有默认实现，这就是所谓的最小分配器。把构造与析构拆出来是有意的：allocate 只给原始内存，construct 才在这块内存上构造对象，容器因此可以在预留但尚未构造的槽位上工作。",
      },
      {
        type: "table",
        headers: ["traits 成员", "默认值", "作用"],
        rows: [
          ["propagate_on_container_copy_assignment", "false_type", "拷贝赋值时是否连分配器一起替换"],
          ["propagate_on_container_move_assignment", "false_type", "移动赋值时是否连分配器一起替换"],
          ["propagate_on_container_swap", "false_type", "swap 时是否交换分配器"],
          ["select_on_container_copy_construction", "返回分配器副本", "拷贝构造新容器时用哪个分配器"],
          ["is_always_equal", "由 operator== 推导", "是否所有实例都相等，影响移动能否直接偷缓冲"],
        ],
      },
      {
        type: "p",
        text: "三个传播开关决定了容器操作的成本模型。移动赋值时，如果 POCMA 为 true，容器直接接管源容器的分配器与缓冲区；如果为 false 但两个分配器相等，缓冲区仍然可以偷过来，因为释放它不需要换分配器；如果 POCMA 为 false 且分配器不相等，就不能偷，只能在自己的内存上逐个元素移动构造，成本接近一次深拷贝。拷贝赋值和 swap 同理。很多性能问题不是出在元素上，而是出在分配器不相等导致的一次隐式深拷贝。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "空分配器不会让容器变大",
        text: "无状态分配器没有数据成员，标准库会把它当作空基类优化掉，std::vector<int> 与 std::vector<int, MyEmptyAlloc<int>> 的大小通常完全一样。只有带状态的分配器才会在容器里留下一个指针或一个索引，这是为可替换内存来源付出的固定开销。",
      },
      {
        type: "h",
        text: "有状态分配器：把内存来源带进容器",
      },
      {
        type: "code",
        title: "让 vector 的所有内存都来自同一个 Arena",
        code: `Arena arena(65536);
using Vec = std::vector<int, ArenaAllocator<int>>;

Vec values{ArenaAllocator<int>(arena)};
values.reserve(4);
values.push_back(1);

Vec copy{values.get_allocator()};
copy.assign(values.begin(), values.end());   // 分配器相等，但仍要再申请一块内存`,
      },
      {
        type: "p",
        text: "有状态分配器把「内存从哪来」变成对象的一部分。好处很直接：同一批临时数据可以全部落在一块 Arena 上，生命周期结束时整块归还，不用逐个释放；每次申请只是指针加法，没有锁，也没有元数据；字节用量、峰值和分配次数都可以精确统计。代价同样明确：每个容器多存一个分配器实例；两个分配器不相等的容器不能随意 swap；拷贝赋值前要比较相等性；Arena 必须先于所有使用它的容器析构，否则容器析构时会写已释放的内存。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "相等性是正确性的一部分",
        text: "标准规定：两个分配器不相等的容器做 swap 是未定义行为。这不是性能建议，而是正确性要求，因为 swap 之后每个容器都要用对方的分配器去释放对方的缓冲区。自己写分配器时，operator== 必须比较真正决定「谁负责释放」的那个状态，不能永远返回 true，也不能只比较类型。",
      },
      {
        type: "p",
        text: "C++17 的 pmr 把这套模式标准化了：std::pmr::polymorphic_allocator 在运行期把分配器类型擦除，std::pmr::memory_resource 提供多态接口，monotonic_buffer_resource 就是标准库版本的 Arena。C++20 起这些设施都可以直接使用。工程上的顺序通常是：先用 pmr 容器与 monotonic_buffer_resource 拿到大部分收益；只有在需要零开销、分配器必须在编译期确定，或者要对接自家内存系统时，才手写分配器。手写时务必让分配器保持简单：只做分配与释放，不掺业务逻辑。",
      },
    ],
    exercise: {
      title: "用 Arena 分配器统计容器的字节用量",
      brief:
        "实现一个只前进的 Arena 与满足 allocator_traits 的分配器，把它接到 std::vector 上。按模式区分拷贝与移动，观察分配次数、当前字节与峰值字节的差别。",
      requirements: [
        "Arena 按对齐要求向上取整后分配，容量不足时抛 std::bad_alloc，并累计请求次数与峰值",
        "deallocate 只在归还的正好是最后一次分配时回退 used_，其余情况直接忽略",
        "ArenaAllocator 提供 value_type、allocate、deallocate、相等比较与跨类型构造",
        "输入第一行 n，第二行 n 个整数，第三行模式字符 m（移动）或 c（拷贝）",
        "输出 sum、alloc_requests、alloc_bytes、peak_bytes、first_size、second_size 六行",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <memory>
#include <new>
#include <vector>

class Arena {
public:
    explicit Arena(std::size_t capacity) : capacity_(capacity) {}

    void* allocate(std::size_t bytes, std::size_t alignment) {
        // TODO: 先按 alignment 把 used_ 向上取整，再检查容量、推进 used_、累计 requests_ 与 peak_
        (void)bytes;
        (void)alignment;
        return storage_;
    }

    void deallocate(void* pointer, std::size_t bytes, std::size_t) noexcept {
        // TODO: 只有当这块内存正好是最后一次分配时，才能把 used_ 退回去
        (void)pointer;
        (void)bytes;
    }

    std::size_t requests() const noexcept { return requests_; }
    std::size_t used() const noexcept { return used_; }
    std::size_t peak() const noexcept { return peak_; }

private:
    alignas(std::max_align_t) unsigned char storage_[65536] = {};
    std::size_t capacity_;
    std::size_t used_ = 0;
    std::size_t peak_ = 0;
    std::size_t requests_ = 0;
};

template <typename T>
class ArenaAllocator {
public:
    using value_type = T;

    explicit ArenaAllocator(Arena& arena) noexcept : arena_(&arena) {}

    template <typename U>
    ArenaAllocator(const ArenaAllocator<U>& other) noexcept : arena_(other.arena()) {}

    T* allocate(std::size_t count) {
        // TODO: 把 count 个 T 的字节数与对齐要求交给 Arena
        void* raw = arena_->allocate(count * sizeof(T), alignof(T));
        return static_cast<T*>(raw);
    }

    void deallocate(T* pointer, std::size_t count) noexcept {
        arena_->deallocate(pointer, count * sizeof(T), alignof(T));
    }

    Arena* arena() const noexcept { return arena_; }

    template <typename U>
    bool operator==(const ArenaAllocator<U>& other) const noexcept {
        return arena_ == other.arena();
    }

    template <typename U>
    bool operator!=(const ArenaAllocator<U>& other) const noexcept {
        return !(*this == other);
    }

private:
    Arena* arena_;
};

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    char mode = 'm';
    std::cin >> mode;

    Arena arena(65536);
    using Vec = std::vector<int, ArenaAllocator<int>>;

    Vec first{ArenaAllocator<int>(arena)};
    first.reserve(n + 1);
    for (const int value : values) first.push_back(value);

    Vec second{first.get_allocator()};
    if (mode == 'c') {
        second.reserve(n + 1);
        // TODO: 两个容器的分配器相等，但拷贝仍然要再申请一块内存
        second.assign(first.begin(), first.end());
    } else {
        second = std::move(first);
    }
    second.push_back(1);

    {
        Vec scratch{first.get_allocator()};
        // TODO: 这块临时内存离开作用域后会被归还，观察 peak 与 used 的差值
        scratch.reserve(n + 1);
        scratch.push_back(-1);
    }

    long long sum = 0;
    for (const int value : second) sum += value;

    std::cout << "sum=" << sum << '\\n';
    std::cout << "alloc_requests=" << arena.requests() << '\\n';
    std::cout << "alloc_bytes=" << arena.used() << '\\n';
    std::cout << "peak_bytes=" << arena.peak() << '\\n';
    std::cout << "first_size=" << first.size() << '\\n';
    std::cout << "second_size=" << second.size() << '\\n';
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <memory>
#include <new>
#include <vector>

class Arena {
public:
    explicit Arena(std::size_t capacity) : capacity_(capacity) {}

    void* allocate(std::size_t bytes, std::size_t alignment) {
        const std::size_t start = (used_ + alignment - 1) / alignment * alignment;
        if (start + bytes > capacity_) {
            throw std::bad_alloc();
        }
        ++requests_;
        used_ = start + bytes;
        if (used_ > peak_) {
            peak_ = used_;
        }
        return storage_ + start;
    }

    void deallocate(void* pointer, std::size_t bytes, std::size_t) noexcept {
        auto* begin = static_cast<unsigned char*>(pointer);
        if (begin + bytes == storage_ + used_) {
            used_ = static_cast<std::size_t>(begin - storage_);
        }
    }

    std::size_t requests() const noexcept { return requests_; }
    std::size_t used() const noexcept { return used_; }
    std::size_t peak() const noexcept { return peak_; }

private:
    alignas(std::max_align_t) unsigned char storage_[65536] = {};
    std::size_t capacity_;
    std::size_t used_ = 0;
    std::size_t peak_ = 0;
    std::size_t requests_ = 0;
};

template <typename T>
class ArenaAllocator {
public:
    using value_type = T;

    explicit ArenaAllocator(Arena& arena) noexcept : arena_(&arena) {}

    template <typename U>
    ArenaAllocator(const ArenaAllocator<U>& other) noexcept : arena_(other.arena()) {}

    T* allocate(std::size_t count) {
        void* raw = arena_->allocate(count * sizeof(T), alignof(T));
        return static_cast<T*>(raw);
    }

    void deallocate(T* pointer, std::size_t count) noexcept {
        arena_->deallocate(pointer, count * sizeof(T), alignof(T));
    }

    Arena* arena() const noexcept { return arena_; }

    template <typename U>
    bool operator==(const ArenaAllocator<U>& other) const noexcept {
        return arena_ == other.arena();
    }

    template <typename U>
    bool operator!=(const ArenaAllocator<U>& other) const noexcept {
        return !(*this == other);
    }

private:
    Arena* arena_;
};

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    char mode = 'm';
    std::cin >> mode;

    Arena arena(65536);
    using Vec = std::vector<int, ArenaAllocator<int>>;

    Vec first{ArenaAllocator<int>(arena)};
    first.reserve(n + 1);
    for (const int value : values) first.push_back(value);

    Vec second{first.get_allocator()};
    if (mode == 'c') {
        second.reserve(n + 1);
        second.assign(first.begin(), first.end());
    } else {
        second = std::move(first);
    }
    second.push_back(1);

    {
        Vec scratch{first.get_allocator()};
        scratch.reserve(n + 1);
        scratch.push_back(-1);
    }

    long long sum = 0;
    for (const int value : second) sum += value;

    std::cout << "sum=" << sum << '\\n';
    std::cout << "alloc_requests=" << arena.requests() << '\\n';
    std::cout << "alloc_bytes=" << arena.used() << '\\n';
    std::cout << "peak_bytes=" << arena.peak() << '\\n';
    std::cout << "first_size=" << first.size() << '\\n';
    std::cout << "second_size=" << second.size() << '\\n';
    return 0;
}`,
      hint:
        "对齐用 (used_ + alignment - 1) / alignment * alignment 算起点，再检查 start + bytes 是否越界。比较两个分配器是否相等，就是比较它们持有的 Arena 指针。拷贝路径必须先 reserve 再 assign，否则 push_back 的扩容会多出一次分配，输出就对不上。临时块离开作用域时归还的是最后一次分配，所以 used_ 会退回去，而 peak_ 不会。",
      success:
        "你让容器的内存来源变成了可替换的策略，并且能说清每一次分配发生在哪一步。分配器感知不是背 API，而是知道容器的每个操作会向分配器要多少内存、什么时候还、还的时候是否真的收得回来。",
      tests: [
        {
          name: "移动接管缓冲区",
          stdin: "4\n1 2 3 4\nm\n",
          expected:
            "sum=11\nalloc_requests=2\nalloc_bytes=20\npeak_bytes=40\nfirst_size=0\nsecond_size=5\n",
        },
        {
          name: "拷贝分配新缓冲区",
          stdin: "4\n1 2 3 4\nc\n",
          expected:
            "sum=11\nalloc_requests=3\nalloc_bytes=40\npeak_bytes=60\nfirst_size=4\nsecond_size=5\n",
        },
        {
          name: "空输入只预留一个槽位",
          stdin: "0\nm\n",
          expected:
            "sum=1\nalloc_requests=2\nalloc_bytes=4\npeak_bytes=8\nfirst_size=0\nsecond_size=1\n",
        },
        {
          name: "综合：拷贝大向量并核对峰值",
          stdin: "7\n1000000000 -1000000000 250000000 -250000000 1 -1 999999999\nc\n",
          expected:
            "sum=1000000000\nalloc_requests=3\nalloc_bytes=64\npeak_bytes=96\nfirst_size=7\nsecond_size=8\n",
        },
        {
          name: "综合：移动后写入与极值求和",
          stdin: "9\n42 -7 0 2147483647 -2147483648 1000000 -1000000 3 -3\nm\n",
          expected:
            "sum=35\nalloc_requests=2\nalloc_bytes=40\npeak_bytes=80\nfirst_size=0\nsecond_size=10\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "为什么容器不直接调用 malloc",
      },
      {
        type: "p",
        text: "因为内存的申请与对象的构造必须分开。allocate 只返回一块足够大、对齐正确的原始内存，construct 才在那块内存上构造对象；销毁时先 destroy 再 deallocate。容器需要这个分离：reserve 之后槽位已经分配但还没有对象，push_back 才在空槽位上构造。直接把 malloc 写进容器，就把内存生命周期和对象生命周期绑死，也无法支持调试填充、共享内存、fancy pointer 这些需求。allocator_traits 把这四个动作拆成协议，容器只依赖协议，不依赖具体实现，于是只要写 value_type 与 allocate/deallocate，traits 就能用 placement new 补上 construct、用显式析构补上 destroy。反过来说，如果你在分配器里重写 construct，就必须保证它对所有 T 都成立。",
      },
      {
        type: "code",
        title: "标准库里的 Arena：monotonic_buffer_resource",
        code: `#include <cstddef>
#include <memory_resource>
#include <vector>

int main() {
    std::byte buffer[1024];
    std::pmr::monotonic_buffer_resource pool{buffer, sizeof(buffer)};
    std::pmr::vector<int> values{&pool};
    values.assign({1, 2, 3, 4});
    return 0;
}`,
      },
    ],
    quiz: [
      {
        q: "propagate_on_container_move_assignment 为 false，且两个容器的分配器不相等时，移动赋值会怎样？",
        options: [
          "直接接管源容器的缓冲区，分配器保持不变",
          "不能接管缓冲区，只能在自己的内存上逐个元素移动构造，成本接近深拷贝",
          "编译失败，因为分配器不相等",
          "先销毁自己的分配器，再接管源容器的分配器",
        ],
        answer: 1,
        explanation:
          "偷缓冲区的前提是将来能用同一套分配器释放它。POCMA 为 false 时容器不会替换自己的分配器，若两者不相等，源缓冲区就不能由目标容器释放，于是只能逐元素移动构造到自己的内存里。这正是分配器相等性会影响性能的地方。",
      },
      {
        q: "有状态分配器为什么可能让容器对象变大，而无状态分配器通常不会？",
        options: [
          "因为每个元素都要额外保存一份分配器副本",
          "因为容器要在内部保存分配器实例，无状态分配器可以被空基类优化掉",
          "因为有状态分配器必须通过虚函数调用",
          "因为分配器会强制容器改用链表作为底层存储",
        ],
        answer: 1,
        explanation:
          "容器需要持有分配器实例才能申请与释放内存。无状态分配器没有数据成员，标准库用空基类优化把它压缩掉，容器大小不变；有状态分配器至少要存一个指针或索引，这份开销是替换内存来源的固定成本。",
      },
    ],
    interview: [
      {
        q: "什么情况下值得给容器写一个有状态分配器？你会怎么评估收益？",
        a: "当内存来源本身就是设计的一部分时才值得：帧级临时数据、需要整块释放的场景、共享内存或显存映射、以及要精确统计分配行为的调试构建。评估时我会看三件事。第一，分配次数是否真的下降了，Arena 把多次 malloc 变成指针加法，收益在大量小对象上最明显。第二，对象体积与缓存行为的变化，有状态分配器让每个容器多一个指针，容器数量多时这部分开销不可忽略。第三，生命周期约束是否可控，Arena 必须比所有容器活得久，跨线程共享还要考虑同步。如果只是想要更快的分配，我会先试 pmr 的 monotonic_buffer_resource，它已经把这套机制标准化，只有在需要零开销或对接自家内存系统时才手写。",
      },
      {
        q: "pmr 与手写分配器怎么选？pmr 的代价是什么？",
        a: "pmr 用 polymorphic_allocator 在运行期擦除分配器类型，容器类型只依赖 memory_resource 接口，因此同一份容器代码可以接不同的内存资源，不需要为每种来源实例化一套模板。代价有三点：每次分配多一次虚调用；容器里保存的是指向 memory_resource 的指针，跨线程或跨生命周期使用要自己保证资源存活；pmr 容器与普通容器是不同类型，接口边界上要做转换。手写分配器的优势是编译期确定、可以内联、没有虚调用，适合热路径与固定来源；劣势是每个分配器类型都会实例化一套容器代码，类型会渗透到接口里。我的默认选择是 pmr，只有在分配器调用出现在采样热点里、并且来源在编译期就固定时，才下沉到手写分配器。",
      },
    ],
  },
  {
    id: "small-buffer",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M17 / 小缓冲优化",
    title: "小缓冲优化：把短数据留在对象里",
    subtitle: "同一段字节，两种解释：内联数组还是堆指针，由一个标签决定。",
    difficulty: 3,
    minutes: 30,
    tags: ["SBO", "SSO", "union", "对象布局", "移动语义"],
    objectives: [
      "用 union 加标签实现小缓冲优化，并说清内联与堆两条路径各自的生命周期",
      "写对拷贝、移动与析构，保证移动后的源对象处于可析构的空状态",
      "评估小缓冲优化的收益与代价：对象变大、移动变慢、地址不稳定",
    ],
    concepts: [
      {
        type: "p",
        text: "小缓冲优化（Small Buffer Optimization，字符串场景常叫短字符串优化）的核心非常朴素：在对象内部预留一块固定大小的存储，数据短的时候直接放进去，长的时候才去堆上申请。std::string 几乎都实现了它。libc++ 的 string 占 24 字节，其中 22 字节可以直接存字符；libstdc++ 的 string 占 32 字节，内联容量是 15。短字符串因此完全不需要堆分配，构造、拷贝、析构都变成几次内存写。",
      },
      {
        type: "code",
        title: "union 加标签：一块存储，两种解释",
        code: `class SmallText {
private:
    union Storage {
        char inline_buffer[16];
        char* heap_pointer;
    };

    Storage storage_{};
    std::size_t size_ = 0;
    bool heap_ = false;
};`,
      },
      {
        type: "p",
        text: "union 的成员共享同一段字节，同一时刻只有一个是活跃的，所以必须用标签记录当前解释方式。写 heap_pointer 之后再读 inline_buffer 属于未定义行为，切换路径前要先按当前成员把内容处理掉。C++20 提供了 std::construct_at 与 std::destroy_at，可以在原始存储上显式构造与析构，比直接赋值更正式；对于 char 数组和指针这种平凡类型，用 memcpy 搬运字节是安全的，但不能借此绕过标签。",
      },
      {
        type: "h",
        text: "三条特殊成员函数都要重写",
      },
      {
        type: "p",
        text: "带内联缓冲的类不能依赖编译器生成的拷贝与移动。编译器生成的拷贝是逐成员拷贝，堆指针会被原样复制，两个对象析构时释放同一块内存；生成的移动也只是把 union 的字节搬过去，源对象仍然带着原来的标签，析构时同样会重复释放。正确做法是让拷贝读源对象的内容、按新长度重新分配；让移动区分两条路径；让析构按标签决定是否 delete[]。",
      },
      {
        type: "code",
        title: "移动构造的两条路径",
        code: `SmallText(SmallText&& other) noexcept {
    if (other.heap_) {
        heap_ = true;
        size_ = other.size_;
        storage_.heap_pointer = other.storage_.heap_pointer;
        other.heap_ = false;
        other.size_ = 0;
        other.storage_.heap_pointer = nullptr;
    } else {
        heap_ = false;
        size_ = other.size_;
        std::memcpy(storage_.inline_buffer, other.storage_.inline_buffer, size_ + 1);
        other.size_ = 0;
    }
}`,
      },
      {
        type: "table",
        headers: ["操作", "内联模式", "堆模式"],
        rows: [
          ["构造", "一次 memcpy，无分配", "一次堆分配加 memcpy"],
          ["拷贝", "一次 memcpy", "一次堆分配加 memcpy"],
          ["移动", "按字节搬走整个缓冲", "只搬指针，常数时间"],
          ["析构", "无操作", "一次 delete[]"],
          ["对象大小", "至少容纳缓冲", "同样要容纳缓冲"],
          ["地址稳定性", "随对象移动而改变", "数据地址在堆上保持不变"],
        ],
      },
      {
        type: "p",
        text: "移动内联数据没有指针可偷，只能按字节搬，所以「移动一定比拷贝便宜」在小对象上并不成立。对 std::string 来说，短串的移动基本等于一次 memcpy 加长度清零；只有当内容在堆上时，移动才是真正的常数时间。这也是为什么把大量短字符串放进 vector 再扩容时，移动并不比拷贝快多少——瓶颈在逐字节搬运，而不在分配。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "地址稳定性变差了",
        text: "堆模式的数据地址在堆上，对象移动时不变；内联模式的数据就在对象内部，对象一移动，数据的地址就变了。因此不能把 c_str() 或 data() 的结果长期保存，也不能把对象放进 vector 之后依赖元素地址不变。任何按地址缓存内部指针的设计，都要先确认对象不会被移动。",
      },
      {
        type: "p",
        text: "对象变大是 SBO 最容易被忽略的代价。每个实例都多占一块内联缓冲，即使内容为空；如果有几百万个短字符串，这部分内存会直接体现在常驻集上，并拉低缓存命中率。libc++ 把内联容量定在 22 字节、总大小 24 字节，是权衡了常见短串长度与对象体积之后的结果，并不是越大越好。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "什么时候值得上 SBO",
        text: "看长度分布，而不是看单个例子。小对象占多数、创建销毁频繁、长度集中在阈值以下时，SBO 能省掉大量分配与释放；如果大部分内容都超过阈值，SBO 只是让每个对象白白变大，还多了一次分支判断。最可靠的做法是先测量长度分布，再决定阈值。",
      },
      {
        type: "p",
        text: "如果缓冲里要放的不是 char 而是某个类型 T，内联存储必须用 alignas(T) 的 std::byte 数组，并且通过 placement new 构造、显式调用析构，不能直接赋值。否则对齐与严格别名规则都可能被破坏。C++20 的 std::construct_at、std::destroy_at 与 std::launder 正是为这类手动生命周期管理准备的。",
      },
    ],
    exercise: {
      title: "实现带内联缓冲的 SmallText",
      brief:
        "用 union 加标签实现 15 字节内联的小字符串：短串不进堆，长串走堆；拷贝与移动各走各的路径，并统计堆分配次数。",
      requirements: [
        "SmallText 用 union 保存 16 字节内联缓冲或堆指针，用布尔标签区分当前解释方式",
        "长度不超过 15 时写入内联缓冲并以 0 结尾，不产生堆分配",
        "长度超过 15 时用 new char[] 申请 size + 1 字节，并累计静态计数器 allocations",
        "拷贝构造复制内容（堆模式再分配一次），移动构造搬走内容并把源对象置为空",
        "输入第一行 k，随后 k 个不含空格的字符串；每个字符串输出 len、storage、moved_from、text 一行，最后输出 allocations 与 inline_capacity",
      ],
      starter: `#include <cstddef>
#include <cstring>
#include <iostream>
#include <string>
#include <string_view>
#include <utility>

class SmallText {
public:
    static constexpr std::size_t inline_capacity = 15;
    static inline std::size_t allocations = 0;

    explicit SmallText(std::string_view text) { assign(text); }

    SmallText(const SmallText& other) { assign(other.view()); }

    SmallText(SmallText&& other) noexcept { take(other); }

    SmallText& operator=(const SmallText& other) {
        SmallText copy(other);
        swap(copy);
        return *this;
    }

    SmallText& operator=(SmallText&& other) noexcept {
        if (this != &other) {
            release();
            take(other);
        }
        return *this;
    }

    ~SmallText() { release(); }

    const char* data() const noexcept {
        return heap_ ? storage_.heap_pointer : storage_.inline_buffer;
    }

    std::size_t size() const noexcept { return size_; }
    bool is_heap() const noexcept { return heap_; }

    void swap(SmallText& other) noexcept {
        std::swap(size_, other.size_);
        std::swap(heap_, other.heap_);
        Storage temporary = storage_;
        storage_ = other.storage_;
        other.storage_ = temporary;
    }

private:
    union Storage {
        char inline_buffer[inline_capacity + 1];
        char* heap_pointer;
    };

    std::string_view view() const noexcept { return std::string_view(data(), size_); }

    void assign(std::string_view text) {
        size_ = text.size();
        // TODO: 长度不超过 inline_capacity 时写进 inline_buffer 并补上结尾的 0
        // TODO: 超过时用 new char[] 申请 size_ + 1 字节，拷贝后累计 allocations
        heap_ = true;
        storage_.heap_pointer = new char[size_ + 1];
        std::memcpy(storage_.heap_pointer, text.data(), size_);
        storage_.heap_pointer[size_] = '\\0';
        ++allocations;
    }

    void take(SmallText& other) noexcept {
        // TODO: 堆模式只搬指针并把源对象清空；内联模式按字节搬走整个缓冲区
        heap_ = other.heap_;
        size_ = other.size_;
        storage_ = other.storage_;
        other.size_ = 0;
    }

    void release() noexcept {
        // TODO: 只有堆模式才 delete[]，并把 size_ 归零
        size_ = 0;
    }

    Storage storage_{};
    std::size_t size_ = 0;
    bool heap_ = false;
};

int main() {
    std::size_t count = 0;
    if (!(std::cin >> count)) return 0;

    SmallText::allocations = 0;
    for (std::size_t index = 0; index < count; ++index) {
        std::string word;
        std::cin >> word;
        SmallText text(word);
        SmallText copy = text;
        SmallText moved = std::move(copy);
        std::cout << "len=" << text.size()
                  << " storage=" << (text.is_heap() ? "heap" : "inline")
                  << " moved_from=" << copy.size()
                  << " text=" << moved.data() << '\\n';
    }
    std::cout << "allocations=" << SmallText::allocations << '\\n';
    std::cout << "inline_capacity=" << SmallText::inline_capacity << '\\n';
    return 0;
}`,
      solution: `#include <cstddef>
#include <cstring>
#include <iostream>
#include <string>
#include <string_view>
#include <utility>

class SmallText {
public:
    static constexpr std::size_t inline_capacity = 15;
    static inline std::size_t allocations = 0;

    explicit SmallText(std::string_view text) { assign(text); }

    SmallText(const SmallText& other) { assign(other.view()); }

    SmallText(SmallText&& other) noexcept { take(other); }

    SmallText& operator=(const SmallText& other) {
        SmallText copy(other);
        swap(copy);
        return *this;
    }

    SmallText& operator=(SmallText&& other) noexcept {
        if (this != &other) {
            release();
            take(other);
        }
        return *this;
    }

    ~SmallText() { release(); }

    const char* data() const noexcept {
        return heap_ ? storage_.heap_pointer : storage_.inline_buffer;
    }

    std::size_t size() const noexcept { return size_; }
    bool is_heap() const noexcept { return heap_; }

    void swap(SmallText& other) noexcept {
        std::swap(size_, other.size_);
        std::swap(heap_, other.heap_);
        Storage temporary = storage_;
        storage_ = other.storage_;
        other.storage_ = temporary;
    }

private:
    union Storage {
        char inline_buffer[inline_capacity + 1];
        char* heap_pointer;
    };

    std::string_view view() const noexcept { return std::string_view(data(), size_); }

    void assign(std::string_view text) {
        size_ = text.size();
        if (size_ <= inline_capacity) {
            heap_ = false;
            std::memcpy(storage_.inline_buffer, text.data(), size_);
            storage_.inline_buffer[size_] = '\\0';
        } else {
            heap_ = true;
            storage_.heap_pointer = new char[size_ + 1];
            std::memcpy(storage_.heap_pointer, text.data(), size_);
            storage_.heap_pointer[size_] = '\\0';
            ++allocations;
        }
    }

    void take(SmallText& other) noexcept {
        if (other.heap_) {
            heap_ = true;
            size_ = other.size_;
            storage_.heap_pointer = other.storage_.heap_pointer;
            other.heap_ = false;
            other.size_ = 0;
            other.storage_.heap_pointer = nullptr;
        } else {
            heap_ = false;
            size_ = other.size_;
            std::memcpy(storage_.inline_buffer, other.storage_.inline_buffer, size_ + 1);
            other.size_ = 0;
        }
    }

    void release() noexcept {
        if (heap_) {
            delete[] storage_.heap_pointer;
            storage_.heap_pointer = nullptr;
            heap_ = false;
        }
        size_ = 0;
    }

    Storage storage_{};
    std::size_t size_ = 0;
    bool heap_ = false;
};

int main() {
    std::size_t count = 0;
    if (!(std::cin >> count)) return 0;

    SmallText::allocations = 0;
    for (std::size_t index = 0; index < count; ++index) {
        std::string word;
        std::cin >> word;
        SmallText text(word);
        SmallText copy = text;
        SmallText moved = std::move(copy);
        std::cout << "len=" << text.size()
                  << " storage=" << (text.is_heap() ? "heap" : "inline")
                  << " moved_from=" << copy.size()
                  << " text=" << moved.data() << '\\n';
    }
    std::cout << "allocations=" << SmallText::allocations << '\\n';
    std::cout << "inline_capacity=" << SmallText::inline_capacity << '\\n';
    return 0;
}`,
      hint:
        "内联移动没有指针可偷，只能 memcpy size + 1 字节；堆移动记得把源对象的 heap_ 置 false 并把指针置空，否则源对象析构时会重复释放。判断长度用 <= inline_capacity，16 字节的字符串必须走堆。拷贝构造直接用 assign 按内容重建，别去复制 union 的字节。",
      success:
        "你亲手实现了标准库字符串里那块藏起来的缓冲。SBO 的收益是少一次分配，代价是对象变大、移动要按字节拷贝、内部地址不再稳定，这三笔账必须一起算。",
      tests: [
        {
          name: "短串留在内联缓冲",
          stdin: "1\nhi\n",
          expected: "len=2 storage=inline moved_from=0 text=hi\nallocations=0\ninline_capacity=15\n",
        },
        {
          name: "超长串走堆并统计两次分配",
          stdin: "1\nabcdefghijklmnopqrstuvwxyz0123456789\n",
          expected:
            "len=36 storage=heap moved_from=0 text=abcdefghijklmnopqrstuvwxyz0123456789\nallocations=2\ninline_capacity=15\n",
        },
        {
          name: "单字符不产生堆分配",
          stdin: "1\nx\n",
          expected: "len=1 storage=inline moved_from=0 text=x\nallocations=0\ninline_capacity=15\n",
        },
        {
          name: "综合：15 与 16 的容量分界",
          stdin: "2\nabcdefghijklmno abcdefghijklmnop\n",
          expected:
            "len=15 storage=inline moved_from=0 text=abcdefghijklmno\nlen=16 storage=heap moved_from=0 text=abcdefghijklmnop\nallocations=2\ninline_capacity=15\n",
        },
        {
          name: "综合：多串分配计数与移动后状态",
          stdin:
            "4\nabcdefghijklmnopqrstuvwxyz0123456789 abc abcdefghijklmno abcdefghijklmnop\n",
          expected:
            "len=36 storage=heap moved_from=0 text=abcdefghijklmnopqrstuvwxyz0123456789\nlen=3 storage=inline moved_from=0 text=abc\nlen=15 storage=inline moved_from=0 text=abcdefghijklmno\nlen=16 storage=heap moved_from=0 text=abcdefghijklmnop\nallocations=4\ninline_capacity=15\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "标准库怎么藏这块缓冲",
      },
      {
        type: "p",
        text: "libc++ 的 std::string 用一个 24 字节的对象同时表达短串与长串：低字节的最低位置 1 表示长串，此时第一个字是指向堆的指针、第二个字是长度或容量；表示短串时，整个对象就是字符数组，最后一字节存长度。libstdc++ 走的是另一套布局，对象 32 字节，内联容量 15。两套实现的阈值不同，原因不是谁更聪明，而是各自要兼容的历史 ABI 不同。标准并没有规定必须用 SBO，也没有规定容量与对象大小，你能依赖的只有语义：c_str() 返回以 0 结尾的缓冲区、移动后源对象处于有效但未指定的状态。任何依赖具体阈值或对象大小的代码，换一个标准库或版本就会失效。",
      },
      {
        type: "code",
        title: "观察对象大小与容量，而不是假设",
        code: `#include <iostream>
#include <string>

int main() {
    std::string text = "short";
    std::cout << sizeof(text) << '\\n';      // libc++ 24，libstdc++ 32
    std::cout << text.capacity() << '\\n';   // 内联容量随实现变化
    text.reserve(64);
    std::cout << text.capacity() << '\\n';   // 越过阈值后转为堆分配
    return 0;
}`,
      },
    ],
    quiz: [
      {
        q: "关于内联缓冲对象的移动语义，哪项描述正确？",
        options: [
          "移动内联数据必须按字节拷贝，不能只搬一个指针",
          "移动内联数据同样只需要复制一个指针",
          "移动后源对象可以不析构，因为内联缓冲在栈上",
          "内联模式下移动构造必须重新分配一块内存",
        ],
        answer: 0,
        explanation:
          "内联数据就存在对象内部，没有堆指针可偷，移动只能把整块缓冲按字节搬过去，再把源对象的长度清零。堆模式才是指针级别的常数时间移动。移动后源对象仍然要能安全析构，所以它的标签必须回到内联空状态。",
      },
      {
        q: "为什么实现 SBO 的类不能依赖编译器生成的拷贝构造函数？",
        options: [
          "编译器会拒绝为含 union 的类生成拷贝构造",
          "逐成员拷贝会复制堆指针，两个对象析构时释放同一块内存",
          "编译器生成的拷贝构造一定更慢",
          "因为 union 成员无法被读取",
        ],
        answer: 1,
        explanation:
          "默认拷贝是按成员复制，堆指针被原样复制，两个对象都认为内存归自己所有，析构时就会 double free。正确实现必须按内容重建：堆模式重新分配并拷贝，内联模式拷贝字节。移动构造同理，必须把源对象置为可析构的空状态。",
      },
    ],
    interview: [
      {
        q: "std::string 的 SSO 阈值是怎么定的？如果让你为自己的类型设计 SBO，你会怎么选容量？",
        a: "标准没规定阈值，各实现按自己的 ABI 与使用分布来定。libc++ 的 string 是 24 字节、内联 22 字符，libstdc++ 是 32 字节、内联 15 字符，两者都在对象体积与命中率之间取平衡。如果我来设计，会先统计目标场景的长度分布：大多数内容落在哪个区间、超过阈值的比例有多高、对象会不会被大量放进容器。容量应与常见长度对齐，同时让对象大小落在几条缓存行的整数分之一以内，避免一个对象跨越缓存行。另一个约束是 ABI：阈值一旦定下就很难改，因为对象大小和布局已经暴露给所有使用者。所以我会把它当成一次不可逆的接口决策，而不是一个可以随时调的常量。",
      },
      {
        q: "启用 SBO 之后有哪些隐蔽的坑？举例说明。",
        a: "第一是地址不稳定：内联数据随对象移动，之前保存的 data() 指针会悬垂；堆模式则不会，两种模式下行为不同，测试很容易漏掉。第二是移动变慢：短串移动是逐字节拷贝，如果代码依赖「移动一定便宜」做了大量移动，性能可能反而不如预期。第三是对象膨胀：每个实例都带一块缓冲，空对象也占那么多字节，容器里元素多时内存与缓存压力都会上升。第四是异常安全：拷贝构造中途分配失败时，不能留下半初始化的对象，必须保证析构能看到一致的状态。第五是二进制兼容：对象大小改变会破坏 ABI，跨库传递这类类型时必须保证两边用同一套实现。最后是调试困难：union 的两种解释让内存查看器里的内容看起来像乱码，排查时需要先看标签。",
      },
    ],
  },
  {
    id: "custom-deleter",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M18 / 自定义删除器",
    title: "自定义删除器：把释放动作也参数化",
    subtitle: "所有权不只包含指针，还包含怎么释放；删除器就是这个答案。",
    difficulty: 3,
    minutes: 28,
    tags: ["unique_ptr", "删除器", "shared_ptr", "RAII", "C 资源"],
    objectives: [
      "为 unique_ptr 写出有状态删除器，正确接管 malloc、new[] 等非默认释放方式",
      "说清删除器类型如何参与 unique_ptr 的类型与对象大小，以及为什么 shared_ptr 不参与",
      "在 reset、release 与引用计数之间判断资源到底何时释放",
    ],
    concepts: [
      {
        type: "p",
        text: "所有权其实包含两件事：指针，以及这块内存该怎么释放。默认的 delete 只对 new 出来的单个对象成立；malloc 出来的内存要 free，new[] 出来的数组要 delete[]，FILE* 要 fclose，mmap 的映射要 munmap。把释放方式写成注释里的约定，编译器帮不上忙；删除器把「怎么释放」变成类型的一部分，让 RAII 覆盖所有资源，而不只是 new 出来的对象。",
      },
      {
        type: "code",
        title: "用函数指针删除器接管 FILE",
        code: `#include <cstdio>
#include <memory>

void close_file(std::FILE* file) {
    if (file) std::fclose(file);
}

int main() {
    std::unique_ptr<std::FILE, decltype(&close_file)> file(
        std::fopen("data.bin", "rb"), &close_file);
    return 0;
}`,
      },
      {
        type: "p",
        text: "删除器是 unique_ptr 的第二个模板参数，属于类型的一部分：unique_ptr<int, MallocDeleter> 与 unique_ptr<int> 是两个完全不同的类型，不能互相赋值，也不能放进同一个容器。删除器实例保存在 unique_ptr 内部，所以 sizeof 至少是指针加删除器。无状态函数对象可以被空基类优化掉，unique_ptr 仍然只有一个指针大小；函数指针删除器则要真的存一个指针，对象直接翻倍。这个差别在大量小对象时会影响内存占用。",
      },
      {
        type: "h",
        text: "删除器必须满足什么",
      },
      {
        type: "p",
        text: "删除器要能用裸指针调用，并且不能抛异常——unique_ptr 的析构函数是 noexcept 的，删除器抛异常会直接 terminate。它应当接受 nullptr 并安全返回，因为空的 unique_ptr 在析构或 reset 时也会调用删除器。删除器可以是函数对象、lambda、函数指针，甚至 std::function，但 std::function 会带来一次间接调用、可能的堆分配以及更大的对象，通常不值得。",
      },
      {
        type: "code",
        title: "有状态删除器：把统计信息带进去",
        code: `struct FreeStats {
    int frees = 0;
    long long bytes = 0;
    int live = 0;
};

struct MallocDeleter {
    FreeStats* stats = nullptr;
    std::size_t count = 0;

    void operator()(int* pointer) const noexcept {
        if (!pointer) return;
        std::free(pointer);
        ++stats->frees;
        stats->bytes += static_cast<long long>(count) * sizeof(int);
        --stats->live;
    }
};`,
      },
      {
        type: "table",
        headers: ["删除器形态", "unique_ptr 大小", "能否拷贝", "典型用途"],
        rows: [
          ["无状态函数对象", "一个指针（空基类优化）", "可以", "free、delete[]、fclose"],
          ["函数指针", "两个指针", "可以", "接口只接受函数指针的 C API"],
          ["有状态 lambda", "指针加捕获内容", "视捕获而定", "带计数、带尺寸、带句柄"],
          ["std::function", "较大，可能堆分配", "可以", "运行期装配的策略，热路径慎用"],
        ],
      },
      {
        type: "p",
        text: "unique_ptr 的删除器不同，类型就不同，所以它无法承载异构的删除策略。需要把不同删除器的对象放进同一个容器，或者跨接口传递而不暴露删除器类型时，应该用 shared_ptr：它把删除器擦除到了堆上的控制块里，shared_ptr<int> 永远是两个指针大小，与删除器无关。代价是控制块的一次分配和一次间接调用。",
      },
      {
        type: "h",
        text: "shared_ptr 与删除器",
      },
      {
        type: "code",
        title: "共享所有权下的自定义释放",
        code: `#include <iostream>
#include <memory>

int main() {
    auto deleter = [](long long* pointer) { delete pointer; };
    std::shared_ptr<long long> shared(new long long(42), deleter);
    std::shared_ptr<long long> copy = shared;
    std::cout << shared.use_count() << '\\n';   // 2
    shared.reset();
    std::cout << copy.use_count() << '\\n';     // 1
    return 0;
}`,
      },
      {
        type: "p",
        text: "shared_ptr 的模板参数只有元素类型，删除器在构造时被类型擦除进控制块，因此所有 shared_ptr<T> 的大小一致，互相赋值也不需要知道对方的删除器。控制块里同时保存强引用计数、弱引用计数、删除器，以及使用 allocate_shared 时的分配器。最后一个强引用消失时，控制块调用删除器销毁对象；弱引用全部消失后，控制块本身才被释放。make_shared 把对象与控制块放在同一次分配里，因此更快，但它不支持自定义删除器，也无法把外部已有的资源交进来。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "reset 与 release 不是一回事",
        text: "reset 会调用删除器释放当前资源，然后把指针置空；release 只交出裸指针并把 unique_ptr 清空，不释放任何东西。release 之后资源的所有权回到了调用方，必须有人负责释放，否则就是泄漏。release 常用来把资源交给只接受裸指针的 C 接口，交出去之后不要再通过原来的智能指针访问它。",
      },
      {
        type: "p",
        text: "工程上更常见的做法不是到处写删除器，而是先把 C 资源包装成一个只做 RAII 的小类型，再让 unique_ptr 管理这个类型。这样删除动作只有一处，类型名本身就能说明资源的含义，也不会出现同一个指针配错删除器的情况。删除器只做一件事：释放；不要在里面做日志、重试或可能抛异常的操作。跨动态库释放时还要保证分配与释放使用同一套堆，否则即使删除器写对了，也会在别人的堆上崩溃。",
      },
      {
        type: "p",
        text: "最后要记住的是所有权语义：unique_ptr 按值传递表示接管，按引用传递表示借用，返回 unique_ptr 表示移交；shared_ptr 按值传递表示共享，引用计数随之增减。删除器只是把释放动作补全，不能替代对所有权流向的设计。一个资源在任何时刻都应该只有一个明确的负责人，或者一组明确的共享者。",
      },
    ],
    exercise: {
      title: "用三种删除器管理 C 资源",
      brief:
        "把 malloc 出来的整数缓冲区、new[] 出来的平方表和一个共享的汇总值，分别交给有状态函数对象、lambda 与 shared_ptr 的自定义删除器，统计释放次数、字节数与存活对象。",
      requirements: [
        "MallocDeleter 用 std::free 释放，并更新 frees、bytes 与 live 三个统计字段",
        "MallocGuard 按值传给 consume，函数返回即释放，用所有权语义表达接管",
        "数组用 lambda 删除器调用 delete[]，按 sizeof(long long) 累计字节",
        "shared_ptr 用自定义删除器保存总和，复制三份后记录引用计数峰值与回落值",
        "输入第一行 n 与 n 个整数，输出 sum、squares、frees、bytes、live、use_count_peak、use_count_now 七行",
      ],
      starter: `#include <cstddef>
#include <cstdlib>
#include <iostream>
#include <memory>
#include <vector>

struct FreeStats {
    int frees = 0;
    long long bytes = 0;
    int live = 0;
};

struct MallocDeleter {
    FreeStats* stats = nullptr;
    std::size_t count = 0;

    void operator()(int* pointer) const noexcept {
        // TODO: 用 std::free 释放，并更新 frees、bytes 与 live
        (void)pointer;
    }
};

using MallocGuard = std::unique_ptr<int, MallocDeleter>;

long long consume(MallocGuard guard, std::size_t count) {
    long long sum = 0;
    for (std::size_t index = 0; index < count; ++index) {
        sum += static_cast<long long>(guard.get()[index]);
    }
    return sum;
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    FreeStats stats;

    int* raw = nullptr;
    if (n > 0) {
        raw = static_cast<int*>(std::malloc(n * sizeof(int)));
        if (!raw) return 1;
        for (std::size_t index = 0; index < n; ++index) {
            raw[index] = values[index];
        }
        ++stats.live;
    }

    MallocGuard first(raw, MallocDeleter{&stats, n});
    const long long sum = consume(std::move(first), n);

    long long squares = 0;
    {
        auto array_deleter = [&stats, n](long long* pointer) {
            // TODO: 数组必须 delete[]，byte 数按 sizeof(long long) 计算
            (void)pointer;
        };
        using ArrayGuard = std::unique_ptr<long long, decltype(array_deleter)>;
        ArrayGuard second(n > 0 ? new long long[n] : nullptr, array_deleter);
        if (n > 0) ++stats.live;
        for (std::size_t index = 0; index < n; ++index) {
            const long long square = static_cast<long long>(values[index]) * values[index];
            second.get()[index] = square;
            squares += square;
        }
    }

    long long use_count_peak = 0;
    long long use_count_now = 0;
    {
        auto single_deleter = [&stats](long long* pointer) {
            // TODO: 单个对象用 delete，并更新统计
            (void)pointer;
        };
        std::shared_ptr<long long> shared(new long long(sum), single_deleter);
        ++stats.live;
        {
            std::vector<std::shared_ptr<long long>> copies(3, shared);
            use_count_peak = static_cast<long long>(shared.use_count());
        }
        use_count_now = static_cast<long long>(shared.use_count());
    }

    std::cout << "sum=" << sum << '\\n';
    std::cout << "squares=" << squares << '\\n';
    std::cout << "frees=" << stats.frees << '\\n';
    std::cout << "bytes=" << stats.bytes << '\\n';
    std::cout << "live=" << stats.live << '\\n';
    std::cout << "use_count_peak=" << use_count_peak << '\\n';
    std::cout << "use_count_now=" << use_count_now << '\\n';
    return 0;
}`,
      solution: `#include <cstddef>
#include <cstdlib>
#include <iostream>
#include <memory>
#include <vector>

struct FreeStats {
    int frees = 0;
    long long bytes = 0;
    int live = 0;
};

struct MallocDeleter {
    FreeStats* stats = nullptr;
    std::size_t count = 0;

    void operator()(int* pointer) const noexcept {
        if (!pointer) return;
        std::free(pointer);
        ++stats->frees;
        stats->bytes += static_cast<long long>(count) * static_cast<long long>(sizeof(int));
        --stats->live;
    }
};

using MallocGuard = std::unique_ptr<int, MallocDeleter>;

long long consume(MallocGuard guard, std::size_t count) {
    long long sum = 0;
    for (std::size_t index = 0; index < count; ++index) {
        sum += static_cast<long long>(guard.get()[index]);
    }
    return sum;
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    FreeStats stats;

    int* raw = nullptr;
    if (n > 0) {
        raw = static_cast<int*>(std::malloc(n * sizeof(int)));
        if (!raw) return 1;
        for (std::size_t index = 0; index < n; ++index) {
            raw[index] = values[index];
        }
        ++stats.live;
    }

    MallocGuard first(raw, MallocDeleter{&stats, n});
    const long long sum = consume(std::move(first), n);

    long long squares = 0;
    {
        auto array_deleter = [&stats, n](long long* pointer) {
            if (!pointer) return;
            delete[] pointer;
            ++stats.frees;
            stats.bytes += static_cast<long long>(n) * static_cast<long long>(sizeof(long long));
            --stats.live;
        };
        using ArrayGuard = std::unique_ptr<long long, decltype(array_deleter)>;
        ArrayGuard second(n > 0 ? new long long[n] : nullptr, array_deleter);
        if (n > 0) ++stats.live;
        for (std::size_t index = 0; index < n; ++index) {
            const long long square = static_cast<long long>(values[index]) * values[index];
            second.get()[index] = square;
            squares += square;
        }
    }

    long long use_count_peak = 0;
    long long use_count_now = 0;
    {
        auto single_deleter = [&stats](long long* pointer) {
            if (!pointer) return;
            delete pointer;
            ++stats.frees;
            stats.bytes += static_cast<long long>(sizeof(long long));
            --stats.live;
        };
        std::shared_ptr<long long> shared(new long long(sum), single_deleter);
        ++stats.live;
        {
            std::vector<std::shared_ptr<long long>> copies(3, shared);
            use_count_peak = static_cast<long long>(shared.use_count());
        }
        use_count_now = static_cast<long long>(shared.use_count());
    }

    std::cout << "sum=" << sum << '\\n';
    std::cout << "squares=" << squares << '\\n';
    std::cout << "frees=" << stats.frees << '\\n';
    std::cout << "bytes=" << stats.bytes << '\\n';
    std::cout << "live=" << stats.live << '\\n';
    std::cout << "use_count_peak=" << use_count_peak << '\\n';
    std::cout << "use_count_now=" << use_count_now << '\\n';
    return 0;
}`,
      hint:
        "删除器要能接受 nullptr：n 为 0 时不要分配，否则 live 会在加一之后再也减不回去。平方先转 long long 再乘，INT_MIN 的平方会溢出 int。shared_ptr 的引用计数在 copies 离开作用域后回落，峰值要在 vector 还活着的时候读，回落值要在 shared 重置之前读。",
      success:
        "你让「怎么释放」跟着所有权一起流动：unique_ptr 把删除器写进类型，shared_ptr 把它藏进控制块。真正的资源安全来自那条不变式——每个资源恰好有一个明确的释放动作，并且在正确的堆上执行。",
      tests: [
        {
          name: "整数缓冲区的自定义释放",
          stdin: "4\n1 2 3 4\n",
          expected:
            "sum=10\nsquares=30\nfrees=3\nbytes=56\nlive=0\nuse_count_peak=4\nuse_count_now=1\n",
        },
        {
          name: "空输入只释放共享值",
          stdin: "0\n",
          expected:
            "sum=0\nsquares=0\nfrees=1\nbytes=8\nlive=0\nuse_count_peak=4\nuse_count_now=1\n",
        },
        {
          name: "单元素负数",
          stdin: "1\n-7\n",
          expected:
            "sum=-7\nsquares=49\nfrees=3\nbytes=20\nlive=0\nuse_count_peak=4\nuse_count_now=1\n",
        },
        {
          name: "综合：千元素平方表与字节核算",
          stdin: "1000\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 51 52 53 54 55 56 57 58 59 60 61 62 63 64 65 66 67 68 69 70 71 72 73 74 75 76 77 78 79 80 81 82 83 84 85 86 87 88 89 90 91 92 93 94 95 96 97 98 99 100 101 102 103 104 105 106 107 108 109 110 111 112 113 114 115 116 117 118 119 120 121 122 123 124 125 126 127 128 129 130 131 132 133 134 135 136 137 138 139 140 141 142 143 144 145 146 147 148 149 150 151 152 153 154 155 156 157 158 159 160 161 162 163 164 165 166 167 168 169 170 171 172 173 174 175 176 177 178 179 180 181 182 183 184 185 186 187 188 189 190 191 192 193 194 195 196 197 198 199 200 201 202 203 204 205 206 207 208 209 210 211 212 213 214 215 216 217 218 219 220 221 222 223 224 225 226 227 228 229 230 231 232 233 234 235 236 237 238 239 240 241 242 243 244 245 246 247 248 249 250 251 252 253 254 255 256 257 258 259 260 261 262 263 264 265 266 267 268 269 270 271 272 273 274 275 276 277 278 279 280 281 282 283 284 285 286 287 288 289 290 291 292 293 294 295 296 297 298 299 300 301 302 303 304 305 306 307 308 309 310 311 312 313 314 315 316 317 318 319 320 321 322 323 324 325 326 327 328 329 330 331 332 333 334 335 336 337 338 339 340 341 342 343 344 345 346 347 348 349 350 351 352 353 354 355 356 357 358 359 360 361 362 363 364 365 366 367 368 369 370 371 372 373 374 375 376 377 378 379 380 381 382 383 384 385 386 387 388 389 390 391 392 393 394 395 396 397 398 399 400 401 402 403 404 405 406 407 408 409 410 411 412 413 414 415 416 417 418 419 420 421 422 423 424 425 426 427 428 429 430 431 432 433 434 435 436 437 438 439 440 441 442 443 444 445 446 447 448 449 450 451 452 453 454 455 456 457 458 459 460 461 462 463 464 465 466 467 468 469 470 471 472 473 474 475 476 477 478 479 480 481 482 483 484 485 486 487 488 489 490 491 492 493 494 495 496 497 498 499 500 501 502 503 504 505 506 507 508 509 510 511 512 513 514 515 516 517 518 519 520 521 522 523 524 525 526 527 528 529 530 531 532 533 534 535 536 537 538 539 540 541 542 543 544 545 546 547 548 549 550 551 552 553 554 555 556 557 558 559 560 561 562 563 564 565 566 567 568 569 570 571 572 573 574 575 576 577 578 579 580 581 582 583 584 585 586 587 588 589 590 591 592 593 594 595 596 597 598 599 600 601 602 603 604 605 606 607 608 609 610 611 612 613 614 615 616 617 618 619 620 621 622 623 624 625 626 627 628 629 630 631 632 633 634 635 636 637 638 639 640 641 642 643 644 645 646 647 648 649 650 651 652 653 654 655 656 657 658 659 660 661 662 663 664 665 666 667 668 669 670 671 672 673 674 675 676 677 678 679 680 681 682 683 684 685 686 687 688 689 690 691 692 693 694 695 696 697 698 699 700 701 702 703 704 705 706 707 708 709 710 711 712 713 714 715 716 717 718 719 720 721 722 723 724 725 726 727 728 729 730 731 732 733 734 735 736 737 738 739 740 741 742 743 744 745 746 747 748 749 750 751 752 753 754 755 756 757 758 759 760 761 762 763 764 765 766 767 768 769 770 771 772 773 774 775 776 777 778 779 780 781 782 783 784 785 786 787 788 789 790 791 792 793 794 795 796 797 798 799 800 801 802 803 804 805 806 807 808 809 810 811 812 813 814 815 816 817 818 819 820 821 822 823 824 825 826 827 828 829 830 831 832 833 834 835 836 837 838 839 840 841 842 843 844 845 846 847 848 849 850 851 852 853 854 855 856 857 858 859 860 861 862 863 864 865 866 867 868 869 870 871 872 873 874 875 876 877 878 879 880 881 882 883 884 885 886 887 888 889 890 891 892 893 894 895 896 897 898 899 900 901 902 903 904 905 906 907 908 909 910 911 912 913 914 915 916 917 918 919 920 921 922 923 924 925 926 927 928 929 930 931 932 933 934 935 936 937 938 939 940 941 942 943 944 945 946 947 948 949 950 951 952 953 954 955 956 957 958 959 960 961 962 963 964 965 966 967 968 969 970 971 972 973 974 975 976 977 978 979 980 981 982 983 984 985 986 987 988 989 990 991 992 993 994 995 996 997 998 999 1000\n",
          expected:
            "sum=500500\nsquares=333833500\nfrees=3\nbytes=12008\nlive=0\nuse_count_peak=4\nuse_count_now=1\n",
        },
        {
          name: "综合：极值平方不溢出",
          stdin: "4\n2147483647 -2147483648 3 -3\n",
          expected:
            "sum=-1\nsquares=9223372032559808531\nfrees=3\nbytes=56\nlive=0\nuse_count_peak=4\nuse_count_now=1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "控制块里到底存了什么",
      },
      {
        type: "p",
        text: "shared_ptr 只有两个指针：一个指向对象，一个指向控制块。控制块里有强引用计数、弱引用计数、删除器、分配器（如果用了 allocate_shared），以及一组在计数归零时被调用的虚函数。删除器被类型擦除在这里，所以 shared_ptr 的类型不携带删除器信息，sizeof 恒定。最后一个强引用消失时，对象被销毁、强计数归零；最后一个弱引用消失时，控制块才被释放。这也是为什么 weak_ptr 能安全判断对象是否还活着：它看的是控制块，而不是对象指针。从二进制兼容的角度看，unique_ptr 把删除器编进类型，接口一旦暴露 unique_ptr<T, D>，调用方就必须知道 D 的完整定义，D 改变就意味着重新编译；shared_ptr 则把删除策略藏在实现文件里，可以自由更换，代价是控制块分配与一次间接调用。",
      },
      {
        type: "code",
        title: "删除器不影响 shared_ptr 的大小",
        code: `#include <iostream>
#include <memory>

int main() {
    auto deleter = [](int* pointer) { delete pointer; };
    std::shared_ptr<int> custom(new int(1), deleter);
    std::shared_ptr<int> plain = std::make_shared<int>(2);
    std::cout << sizeof(custom) << ' ' << sizeof(plain) << '\\n';   // 两个值相同
    return 0;
}`,
      },
    ],
    quiz: [
      {
        q: "关于 unique_ptr 的删除器，哪项描述正确？",
        options: [
          "删除器类型是 unique_ptr 类型的一部分，删除器不同的对象不能互相赋值",
          "删除器被类型擦除，不影响 unique_ptr 的大小",
          "unique_ptr 允许在运行期更换删除器类型",
          "无状态删除器一定会让 unique_ptr 变大",
        ],
        answer: 0,
        explanation:
          "unique_ptr<T, D> 的 D 是模板参数，类型不同就不能赋值，也不能混在同一个容器里。删除器实例存在对象内部：无状态函数对象可被空基类优化掉，函数指针则要额外占一个指针。类型擦除是 shared_ptr 的做法。",
      },
      {
        q: "shared_ptr 的自定义删除器存在哪里？",
        options: [
          "存在每个 shared_ptr 对象内部，所以每个共享者各存一份",
          "存在堆上的控制块里，与引用计数一起，被所有共享者共用",
          "存在元素对象旁边的隐藏字段里",
          "存在全局注册表里，按对象地址索引",
        ],
        answer: 1,
        explanation:
          "shared_ptr 构造时把删除器拷贝进控制块，之后所有副本共享同一个控制块，最后一个强引用消失时由控制块调用删除器。正因如此，shared_ptr 的大小与删除器无关，始终是两个指针。",
      },
    ],
    interview: [
      {
        q: "给 unique_ptr 写删除器时，函数指针、无状态函数对象、有状态 lambda、std::function 怎么选？",
        a: "先看删除动作需不需要状态。不需要状态时优先用无状态函数对象：它是空类型，可以被空基类优化掉，unique_ptr 仍然只有一个指针大小，调用还能内联。只有在必须对接只接受函数指针的 C 接口时，才退回函数指针删除器，代价是对象多一个指针、调用不能内联。删除动作需要携带信息时，比如块大小、统计计数器、句柄或分配器，就用有状态 lambda 或自定义函数对象；lambda 写起来最省事，但每个 lambda 都是独立类型，跨接口传递时要显式命名或包一层。std::function 只在需要运行期装配删除策略时使用，它引入间接调用和可能的堆分配，热路径上不要用。最后，删除器必须 noexcept，并且能安全接受 nullptr。",
      },
      {
        q: "shared_ptr 与 unique_ptr 在自定义删除器上的差异，如何影响接口设计与二进制兼容？",
        a: "unique_ptr 的删除器在类型里，接口一旦写成 unique_ptr<T, D>，D 就成为契约的一部分：调用方需要看到 D 的定义，D 改变意味着调用方重新编译，不同 D 的对象也不能互相赋值或放进同一容器。好处是零开销，删除器实例直接存在对象里，调用可以内联。shared_ptr 的删除器在控制块里，类型只有 shared_ptr<T>，删除策略对调用方完全不可见，因此可以自由更换、可以把不同删除器的对象放进同一容器、可以跨动态库边界传递而不破坏 ABI；代价是控制块分配、引用计数的原子操作，以及删除器调用的一次间接跳转。设计接口时，如果所有权独占且性能敏感，用 unique_ptr 并把删除器定义在头文件里；如果所有权共享、需要隐藏实现细节或跨库，用 shared_ptr。跨库场景还要额外保证分配与释放使用同一套堆，否则再正确的删除器也会在错误的堆上释放。",
      },
    ],
  },
];
