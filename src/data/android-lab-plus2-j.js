// Native Lab · Android 扩容 J 组：内存映射、jemalloc 与堆采样。
// 三课都只用标准库：stdin/stdout、确定性输出，可在无 Android runtime 的环境编译运行。
// 文件映射、分配器账本与采样器都用纯 C++ 模拟，真实 API 的语义写在讲解与代码片段里。
// 字符串统一使用普通双引号，不使用模板字面量。

export const ANDROID_LAB_PLUS2_J_LESSONS = [
  {
    id: "native-memory-map",
    trackId: "android",
    module: "Native 工程化",
    title: "内存映射：VMA、缺页与共享页",
    subtitle: "mmap 只登记地址范围，第一次触碰才真正花掉物理页。",
    difficulty: 3,
    minutes: 36,
    tags: ["mmap", "VMA", "缺页", "COW", "msync"],
    objectives: [
      "解释 VMA、匿名映射与文件映射在进程地址空间里的区别",
      "用共享与私有映射的语义预测一次写入是否会影响文件",
      "按缺页与驻留页算清一段映射的真实内存成本",
    ],
    concepts: [
      {
        type: "p",
        text: "进程启动时拿到的是一整片虚拟地址空间，内核只在 VMA 里登记「这段地址归谁、可读可写、背后是文件还是匿名页」。mmap 做的就是新增一条 VMA 记录：它返回地址，却不承诺物理页已经就位。第一次读或写某个页时才触发缺页，内核才分配零页或从文件读入。理解这一点，才能把 VMA 数量、RSS 与真实占用分开看。",
      },
      {
        type: "code",
        title: "匿名映射的建立与释放",
        code: "void* memory = mmap(nullptr, length, PROT_READ | PROT_WRITE,\n                    MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);\nif (memory == MAP_FAILED) {\n    // errno 里是 ENOMEM 或 EINVAL，此时不能解引用\n    return;\n}\n\n// 使用 memory[0] 到 memory[length - 1]\n\nif (munmap(memory, length) != 0) {\n    // 长度按页向上取整，传错会留下半段映射\n}",
      },
      {
        type: "h",
        text: "VMA 在 /proc/self/maps 里长什么样",
      },
      {
        type: "p",
        text: "maps 的每一行是一个 VMA：起始与结束地址、权限、偏移、设备、inode 和名字。so 的代码段通常是 r-xp 且带路径，匿名映射显示为空白或 [anon]，线程栈标成 [stack]，堆区标成 [heap]。连续几行同属一个文件，往往对应不同的段权限。排查地址空间异常时，先数一数匿名 VMA 的数量与大小，往往就能看出是线程栈暴涨、分配器 arena 增多，还是图形缓冲区没有释放。",
      },
      {
        type: "table",
        headers: ["映射", "典型 flags", "写入后谁看得见", "释放责任"],
        rows: [
          ["匿名私有", "MAP_PRIVATE | MAP_ANONYMOUS", "仅本进程", "munmap"],
          ["匿名共享", "MAP_SHARED | MAP_ANONYMOUS 或 memfd", "共享同一块的进程", "munmap，最后一个使用者负责"],
          ["文件私有", "MAP_PRIVATE 加 fd", "仅本进程，走 COW", "munmap，不写回文件"],
          ["文件共享", "MAP_SHARED 加 fd", "其它映射者与 read 立刻可见", "munmap，脏页由 msync 落盘"],
        ],
      },
      {
        type: "p",
        text: "VSZ 是地址空间大小，包含尚未落页的映射；RSS 是当前驻留的物理页。一个 1 GB 的匿名映射刚建立时 VSZ 涨 1 GB，RSS 几乎不动；逐页写入后 RSS 才跟着涨。缺页分两类：minor fault 只需零页或已在页缓存里的页，major fault 要等磁盘 IO。移动端冷启动读 so 的 major fault 是启动时间的重要部分，这也是预读与 MAP_POPULATE 存在的原因。",
      },
      {
        type: "code",
        title: "读一行 maps，拆出地址与权限",
        code: "// 一行示例：7f2c4a0000-7f2c4a2000 rw-p 00000000 00:00 0\nstd::ifstream maps(\"/proc/self/maps\");\nstd::string line;\nwhile (std::getline(maps, line)) {\n    unsigned long begin = 0;\n    unsigned long end = 0;\n    char perms[5] = {};\n    if (std::sscanf(line.c_str(), \"%lx-%lx %4s\", &begin, &end, perms) == 3) {\n        // begin 与 end 都是页对齐的，长度等于 end - begin\n    }\n}",
      },
      {
        type: "h",
        text: "共享映射与私有映射：msync 到底保证什么",
      },
      {
        type: "p",
        text: "MAP_SHARED 的写直接落在 page cache 的文件页上，别的映射者和 read 立刻就能看到；msync 的作用是把脏页回写存储并保证持久化，不是让写入变得可见。反过来，MAP_PRIVATE 的文件页在第一次写时触发写时复制：内核复制一份匿名页给本进程，文件本身不变，msync 对它没有任何意义。很多「配置改了没生效」的 bug，就是把私有映射当成了共享映射。",
      },
      {
        type: "p",
        text: "Android 上到处是映射。linker 用 mmap 把 so 的代码段映射成可执行、可共享，多个进程共用同一份物理页；SurfaceFlinger 与图形栈通过共享内存传递缓冲区，避免整帧拷贝；大文件随机读用 mmap 省掉一次 read 拷贝；ashmem 与 memfd 提供匿名共享内存。反例同样存在：小文件顺序读用 mmap 会多付缺页与页表开销，老老实实 read 往往更快。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三个常见的 mmap 事故",
        text: "第一，映射长度与 munmap 长度不一致，留下半段映射，进程退出前一直占着地址空间。第二，munmap 之后继续用返回的指针，页表已经撤掉，通常直接 SIGSEGV；如果这段地址又被别的 mmap 复用，就变成更难查的数据错乱。第三，用 MAP_FIXED 强行覆盖已有映射，会静默拆掉别人的 VMA，包括分配器或 linker 的映射。",
      },
      {
        type: "p",
        text: "对齐规则不是可选项。文件映射的 offset 必须是页大小的整数倍，length 会向上取整到页；跨页的映射末尾那段填充字节不属于文件内容。页大小也不要硬编码 4096：arm64 上已经有 16 KB 页的设备，写死常量会在别的设备上算错长度。用 sysconf(_SC_PAGESIZE) 取运行时页大小，是唯一稳妥的写法。",
      },
      {
        type: "p",
        text: "成本与调优都围绕缺页展开。MAP_POPULATE 在建立映射时就把页填好，适合启动后立刻要用的大块，代价是启动阶段更长的阻塞。madvise 可以按访问模式提示内核：MADV_SEQUENTIAL 提高预读，MADV_WILLNEED 提前触发读入，MADV_DONTNEED 主动丢弃。预取不是越多越好，移动端页缓存有限，抢来的页可能把别的进程挤出去。",
      },
      {
        type: "p",
        text: "观测入口是 /proc/self/status 与 /proc/self/smaps。前者给出 VmSize 与 VmRSS 的总量，后者按 VMA 列出 Rss、Pss、Shared_Clean、Private_Dirty。PSS 把共享页按映射进程数分摊，比 RSS 更接近「这个进程真正占用了多少」。看到 native 内存高，先分清是 so、线程栈、图形缓冲区还是匿名堆，再决定去查分配器还是查泄漏。",
      },
    ],
    exercise: {
      title: "文件映射与缺页账本",
      brief:
        "浏览器沙箱里没有 mmap，这里用纯 C++ 模拟一段文件与它的映射：map 登记区间并按页分配基址，read 与 write 触发缺页、区分共享与私有，msync 只回写共享脏页，unmap 结算驻留页。真实 mmap 的 flags 语义与此一致，只是内核替你完成了页表操作。",
      requirements: [
        "读取操作数 q，随后 q 条操作：file 页数 值列表、map 名称 起始页 页数 shared 或 private、read 名称 下标、write 名称 下标 值、msync 名称、unmap 名称、cat",
        "映射基址从 0x10000 开始，用十六进制输出；每段占用页数乘 4096 字节，再留一页保护间隔",
        "首次访问某个映射页记一次缺页，行尾追加 (fault)；私有映射首次写该页追加 (cow)，共享映射直接修改文件内容",
        "msync 只对共享映射统计并清除脏页；私有映射输出 private, no flush；cat 输出当前文件内容",
        "未知映射输出 unknown，下标越界输出 out-of-range；结束时输出 summary 行，包含存活映射数、总页数与累计缺页",
      ],
      starter: "#include <iomanip>\n#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n#include <vector>\n\nnamespace {\n\nconstexpr long long kPageSize = 4096;\n\nstruct Mapping {\n    long long firstPage = 0;\n    long long pages = 0;\n    bool shared = false;\n    long long base = 0;\n    long long faults = 0;\n    long long cowCount = 0;\n    std::vector<int> value;          // 私有页副本；小于 0 表示尚未写时复制\n    std::vector<char> resident;\n    std::vector<char> dirty;\n};\n\nclass Mapper {\npublic:\n    void createFile(long long pages, const std::vector<int>& values) {\n        // TODO: 已存在输出 duplicate；页数非法输出 invalid；否则保存内容并输出页数\n        (void)pages;\n        (void)values;\n    }\n\n    void map(const std::string& name, long long firstPage, long long pages,\n             const std::string& mode) {\n        // TODO: 依次检查重名、文件未建立、区间越界、mode 取值\n        // TODO: 从 0x10000 起分配基址，每段加页数乘 4096 再加一页保护间隔\n        (void)name;\n        (void)firstPage;\n        (void)pages;\n        (void)mode;\n    }\n\n    void read(const std::string& name, long long index) {\n        // TODO: 未知映射与下标越界分别输出；首次访问记一次缺页并追加 (fault)\n        (void)name;\n        (void)index;\n    }\n\n    void write(const std::string& name, long long index, int value) {\n        // TODO: 共享映射写回文件；私有映射首次写复制该页并追加 (cow)，之后覆盖副本\n        (void)name;\n        (void)index;\n        (void)value;\n    }\n\n    void msync(const std::string& name) {\n        // TODO: 私有映射输出 private, no flush；共享映射统计并清除脏页\n        (void)name;\n    }\n\n    void unmap(const std::string& name) {\n        // TODO: 输出驻留页数、cow 次数与该映射的缺页次数，然后删除\n        (void)name;\n    }\n\n    void cat() const {\n        // TODO: 输出当前文件内容；没有文件时输出 none\n    }\n\n    void summary() const {\n        // TODO: 输出存活映射数、总页数与累计缺页\n    }\n\nprivate:\n    std::vector<int> file_;\n    std::map<std::string, Mapping> maps_;\n    long long nextBase_ = 0x10000;\n    long long totalFaults_ = 0;\n};\n\n}  // namespace\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    Mapper mapper;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        if (!(std::cin >> op)) break;\n        if (op == \"file\") {\n            long long pages = 0;\n            std::cin >> pages;\n            std::vector<int> values;\n            if (pages > 0 && pages <= 4096) {\n                values.resize(static_cast<std::size_t>(pages));\n                for (int& value : values) std::cin >> value;\n            }\n            mapper.createFile(pages, values);\n        } else if (op == \"map\") {\n            std::string name;\n            long long firstPage = 0;\n            long long pages = 0;\n            std::string mode;\n            std::cin >> name >> firstPage >> pages >> mode;\n            mapper.map(name, firstPage, pages, mode);\n        } else if (op == \"read\") {\n            std::string name;\n            long long index = 0;\n            std::cin >> name >> index;\n            mapper.read(name, index);\n        } else if (op == \"write\") {\n            std::string name;\n            long long index = 0;\n            int value = 0;\n            std::cin >> name >> index >> value;\n            mapper.write(name, index, value);\n        } else if (op == \"msync\") {\n            std::string name;\n            std::cin >> name;\n            mapper.msync(name);\n        } else if (op == \"unmap\") {\n            std::string name;\n            std::cin >> name;\n            mapper.unmap(name);\n        } else if (op == \"cat\") {\n            mapper.cat();\n        }\n    }\n    mapper.summary();\n    return 0;\n}\n",
      solution: "#include <iomanip>\n#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n#include <vector>\n\nnamespace {\n\nconstexpr long long kPageSize = 4096;\n\nstruct Mapping {\n    long long firstPage = 0;\n    long long pages = 0;\n    bool shared = false;\n    long long base = 0;\n    long long faults = 0;\n    long long cowCount = 0;\n    std::vector<int> value;          // 私有页副本；小于 0 表示尚未写时复制\n    std::vector<char> resident;\n    std::vector<char> dirty;\n};\n\nclass Mapper {\npublic:\n    void createFile(long long pages, const std::vector<int>& values) {\n        if (!file_.empty()) {\n            std::cout << \"file: duplicate\\n\";\n            return;\n        }\n        if (pages <= 0 || static_cast<long long>(values.size()) != pages) {\n            std::cout << \"file: invalid\\n\";\n            return;\n        }\n        file_ = values;\n        std::cout << \"file: \" << pages << \" pages\\n\";\n    }\n\n    void map(const std::string& name, long long firstPage, long long pages,\n             const std::string& mode) {\n        if (maps_.count(name) != 0) {\n            std::cout << \"map \" << name << \": duplicate\\n\";\n            return;\n        }\n        if (file_.empty()) {\n            std::cout << \"map \" << name << \": no-file\\n\";\n            return;\n        }\n        if (firstPage < 0 || pages <= 0 ||\n            firstPage + pages > static_cast<long long>(file_.size())) {\n            std::cout << \"map \" << name << \": out-of-range\\n\";\n            return;\n        }\n        if (mode != \"shared\" && mode != \"private\") {\n            std::cout << \"map \" << name << \": bad-mode\\n\";\n            return;\n        }\n\n        Mapping mapping;\n        mapping.firstPage = firstPage;\n        mapping.pages = pages;\n        mapping.shared = (mode == \"shared\");\n        mapping.base = nextBase_;\n        mapping.value.assign(static_cast<std::size_t>(pages), -1);\n        mapping.resident.assign(static_cast<std::size_t>(pages), 0);\n        mapping.dirty.assign(static_cast<std::size_t>(pages), 0);\n\n        const long long base = mapping.base;\n        nextBase_ = base + pages * kPageSize + kPageSize;\n        maps_.emplace(name, std::move(mapping));\n\n        std::cout << \"map \" << name << \": base 0x\" << std::hex << base\n                  << std::dec << \", \" << pages << \" pages, \" << mode << \"\\n\";\n    }\n\n    void read(const std::string& name, long long index) {\n        auto it = maps_.find(name);\n        if (it == maps_.end()) {\n            std::cout << \"read \" << name << \": unknown\\n\";\n            return;\n        }\n        Mapping& mapping = it->second;\n        if (index < 0 || index >= mapping.pages) {\n            std::cout << \"read \" << name << \"[\" << index << \"]: out-of-range\\n\";\n            return;\n        }\n\n        const std::size_t slot = static_cast<std::size_t>(index);\n        const bool fault = mapping.resident[slot] == 0;\n        if (fault) {\n            mapping.resident[slot] = 1;\n            ++mapping.faults;\n            ++totalFaults_;\n        }\n\n        const int value = mapping.value[slot] >= 0\n                              ? mapping.value[slot]\n                              : file_[static_cast<std::size_t>(mapping.firstPage + index)];\n        std::cout << \"read \" << name << \"[\" << index << \"] = \" << value;\n        if (fault) std::cout << \" (fault)\";\n        std::cout << \"\\n\";\n    }\n\n    void write(const std::string& name, long long index, int value) {\n        auto it = maps_.find(name);\n        if (it == maps_.end()) {\n            std::cout << \"write \" << name << \": unknown\\n\";\n            return;\n        }\n        Mapping& mapping = it->second;\n        if (index < 0 || index >= mapping.pages) {\n            std::cout << \"write \" << name << \"[\" << index << \"]: out-of-range\\n\";\n            return;\n        }\n\n        const std::size_t slot = static_cast<std::size_t>(index);\n        const bool fault = mapping.resident[slot] == 0;\n        if (fault) {\n            mapping.resident[slot] = 1;\n            ++mapping.faults;\n            ++totalFaults_;\n        }\n\n        bool cow = false;\n        if (mapping.shared) {\n            file_[static_cast<std::size_t>(mapping.firstPage + index)] = value;\n        } else if (mapping.value[slot] < 0) {\n            mapping.value[slot] = value;\n            cow = true;\n            ++mapping.cowCount;\n        } else {\n            mapping.value[slot] = value;\n        }\n        mapping.dirty[slot] = 1;\n\n        std::cout << \"write \" << name << \"[\" << index << \"] = \" << value;\n        if (fault || cow) {\n            std::cout << \" (\";\n            if (fault) std::cout << \"fault\";\n            if (fault && cow) std::cout << \", \";\n            if (cow) std::cout << \"cow\";\n            std::cout << \")\";\n        }\n        std::cout << \"\\n\";\n    }\n\n    void msync(const std::string& name) {\n        auto it = maps_.find(name);\n        if (it == maps_.end()) {\n            std::cout << \"msync \" << name << \": unknown\\n\";\n            return;\n        }\n        Mapping& mapping = it->second;\n        if (!mapping.shared) {\n            std::cout << \"msync \" << name << \": private, no flush\\n\";\n            return;\n        }\n\n        long long flushed = 0;\n        for (std::size_t i = 0; i < mapping.dirty.size(); ++i) {\n            if (mapping.dirty[i] != 0) {\n                ++flushed;\n                mapping.dirty[i] = 0;\n            }\n        }\n        std::cout << \"msync \" << name << \": flushed \" << flushed << \" pages\\n\";\n    }\n\n    void unmap(const std::string& name) {\n        auto it = maps_.find(name);\n        if (it == maps_.end()) {\n            std::cout << \"unmap \" << name << \": unknown\\n\";\n            return;\n        }\n        const Mapping& mapping = it->second;\n        long long resident = 0;\n        for (char flag : mapping.resident) {\n            if (flag != 0) ++resident;\n        }\n        std::cout << \"unmap \" << name << \": resident \" << resident\n                  << \", cow \" << mapping.cowCount\n                  << \", faults \" << mapping.faults << \"\\n\";\n        maps_.erase(it);\n    }\n\n    void cat() const {\n        if (file_.empty()) {\n            std::cout << \"file: none\\n\";\n            return;\n        }\n        std::cout << \"file:\";\n        for (int value : file_) std::cout << ' ' << value;\n        std::cout << \"\\n\";\n    }\n\n    void summary() const {\n        long long pages = 0;\n        for (const auto& entry : maps_) pages += entry.second.pages;\n        std::cout << \"summary: maps \" << maps_.size() << \", pages \" << pages\n                  << \", faults \" << totalFaults_ << \"\\n\";\n    }\n\nprivate:\n    std::vector<int> file_;\n    std::map<std::string, Mapping> maps_;\n    long long nextBase_ = 0x10000;\n    long long totalFaults_ = 0;\n};\n\n}  // namespace\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    Mapper mapper;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        if (!(std::cin >> op)) break;\n        if (op == \"file\") {\n            long long pages = 0;\n            std::cin >> pages;\n            std::vector<int> values;\n            if (pages > 0 && pages <= 4096) {\n                values.resize(static_cast<std::size_t>(pages));\n                for (int& value : values) std::cin >> value;\n            }\n            mapper.createFile(pages, values);\n        } else if (op == \"map\") {\n            std::string name;\n            long long firstPage = 0;\n            long long pages = 0;\n            std::string mode;\n            std::cin >> name >> firstPage >> pages >> mode;\n            mapper.map(name, firstPage, pages, mode);\n        } else if (op == \"read\") {\n            std::string name;\n            long long index = 0;\n            std::cin >> name >> index;\n            mapper.read(name, index);\n        } else if (op == \"write\") {\n            std::string name;\n            long long index = 0;\n            int value = 0;\n            std::cin >> name >> index >> value;\n            mapper.write(name, index, value);\n        } else if (op == \"msync\") {\n            std::string name;\n            std::cin >> name;\n            mapper.msync(name);\n        } else if (op == \"unmap\") {\n            std::string name;\n            std::cin >> name;\n            mapper.unmap(name);\n        } else if (op == \"cat\") {\n            mapper.cat();\n        }\n    }\n    mapper.summary();\n    return 0;\n}\n",
      hint: "file_ 保存 vector。map 时用 nextBase_ 维护基址，分配后加上页数乘 4096 再加一页。read 与 write 都先判 unknown 再判越界，首次访问把 resident 置 1、faults 加一。共享写直接改 file_，私有写先看 value 是否小于 0。msync 只遍历共享映射的 dirty，unmap 统计 resident 后 erase。",
      success:
        "你现在能把 VMA、缺页与共享页分开计价了。下一步把这些映射放回分配器，看看 jemalloc 如何在一段地址空间里切出成千上万个 region。",
      tests: [
        {
          name: "共享映射写穿与缺页",
          stdin: "5\nfile 4 10 20 30 40\nmap a 0 2 shared\nwrite a 0 99\ncat\nread a 1\n",
          expected: "file: 4 pages\nmap a: base 0x10000, 2 pages, shared\nwrite a[0] = 99 (fault)\nfile: 99 20 30 40\nread a[1] = 20 (fault)\nsummary: maps 1, pages 2, faults 2\n",
        },
        {
          name: "私有映射的写时复制",
          stdin: "6\nfile 2 5 6\nmap b 0 2 private\nread b 0\nwrite b 0 7\nwrite b 0 8\ncat\n",
          expected: "file: 2 pages\nmap b: base 0x10000, 2 pages, private\nread b[0] = 5 (fault)\nwrite b[0] = 7 (cow)\nwrite b[0] = 8\nfile: 5 6\nsummary: maps 1, pages 2, faults 1\n",
        },
        {
          name: "msync 与越界检查",
          stdin: "8\nfile 1 1\nmap c 0 1 shared\nmsync c\nwrite c 0 4\nmsync c\nmsync c\nread c 1\nunmap c\n",
          expected: "file: 1 pages\nmap c: base 0x10000, 1 pages, shared\nmsync c: flushed 0 pages\nwrite c[0] = 4 (fault)\nmsync c: flushed 1 pages\nmsync c: flushed 0 pages\nread c[1]: out-of-range\nunmap c: resident 1, cow 0, faults 1\nsummary: maps 0, pages 0, faults 1\n",
        },
        {
          name: "综合：共享与私有映射混用",
          stdin: "11\nfile 4 1 2 3 4\nmap x 0 2 shared\nmap y 2 2 private\nwrite x 1 20\nmsync x\nread y 0\nwrite y 0 9\nmsync y\ncat\nunmap x\nread x 0\n",
          expected: "file: 4 pages\nmap x: base 0x10000, 2 pages, shared\nmap y: base 0x13000, 2 pages, private\nwrite x[1] = 20 (fault)\nmsync x: flushed 1 pages\nread y[0] = 3 (fault)\nwrite y[0] = 9 (cow)\nmsync y: private, no flush\nfile: 1 20 3 4\nunmap x: resident 1, cow 0, faults 1\nread x: unknown\nsummary: maps 1, pages 2, faults 2\n",
        },
        {
          name: "综合：偏移映射、越界与清理",
          stdin: "9\nfile 3 7 8 9\nmap a 1 2 shared\nwrite a 0 70\nread a 1\nmsync a\nunmap a\ncat\nmap b 0 4 private\nmsync b\n",
          expected: "file: 3 pages\nmap a: base 0x10000, 2 pages, shared\nwrite a[0] = 70 (fault)\nread a[1] = 9 (fault)\nmsync a: flushed 1 pages\nunmap a: resident 2, cow 0, faults 2\nfile: 7 70 9\nmap b: out-of-range\nmsync b: unknown\nsummary: maps 0, pages 0, faults 2\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：共享映射为什么还需要 msync",
      },
      {
        type: "p",
        text: "共享文件映射的写入进入 page cache，read 与其它映射立刻看到，所以 msync 不是可见性的前提，而是持久化的保证。机器掉电或内核回收脏页之前没有回写，数据就丢了；msync(MS_SYNC) 会阻塞到写完，MS_ASYNC 只是把回写排进队列。私有映射的脏页属于本进程的匿名页，永远不会回写文件，对它调用 msync 没有意义。把这两件事混在一起，就会出现「写完立刻 read 能看到，重启后文件却是旧的」这种看似矛盾的现象。",
      },
      {
        type: "p",
        text: "另一个常被追问的是 PSS。共享页被多个进程映射，RSS 会在每个进程里各算一次，加起来远超物理内存；PSS 按映射数分摊，更接近真实占用。smaps 里的 Private_Dirty 是进程独占且未回写的页，Shared_Clean 是可以被回收的共享页。排查内存时只看 RSS，会把 so 与图形缓冲区算成本进程独占，得出完全错误的结论。",
      },
    ],
    quiz: [
      {
        q: "对一个文件做 MAP_PRIVATE 映射后第一次写入某一页，发生的是什么？",
        options: [
          "直接修改磁盘上的文件",
          "复制该页到进程私有的匿名页，文件保持不变",
          "整个文件被复制一份",
          "写入失败并返回 EACCES",
        ],
        answer: 1,
        explanation:
          "私有文件映射的写触发写时复制：内核给本进程一份匿名页副本，后续写入只影响副本，文件内容与其它映射者都不变。",
      },
      {
        q: "msync 在 MAP_SHARED 映射上的主要作用是什么？",
        options: [
          "让其它进程立刻看到本次写入",
          "把脏页回写到文件并保证持久化",
          "释放这段映射",
          "触发一次 major fault",
        ],
        answer: 1,
        explanation:
          "共享写入本来就已经在 page cache 里可见；msync 负责把脏页回写存储，MS_SYNC 会等待写完，决定的是掉电后数据是否还在。",
      },
    ],
    interview: [
      {
        q: "mmap 与 read 各自的适用场景是什么？",
        a: "read 把数据从内核页缓存复制到用户缓冲区，多一次拷贝，但语义简单、没有缺页与映射管理成本，适合小文件、顺序读、一次性读取。mmap 把文件页直接映射进地址空间，省掉拷贝，适合大文件随机访问、多进程共享同一份只读数据、以及需要长期驻留的代码段。代价是缺页开销、页表占用、映射生命周期管理，以及 SIGBUS 风险：文件被截断后访问已映射的页会直接收到总线错误。选择时看访问模式与共享需求，不要只看「零拷贝」三个字。",
      },
      {
        q: "线上发现 native 内存持续上涨，你会怎么用 maps 和 smaps 定位？",
        a: "先确认涨的是哪一类 VMA：匿名映射多，往分配器、线程栈、JNI 缓冲区查；带路径的映射多，查 so 是否重复加载；图形相关名字多，查缓冲区是否泄漏。再用 smaps 看 Pss 与 Private_Dirty 的增长，区分共享页与独占页。接着按线程数、arena 数量、栈大小做交叉验证，必要时用 malloc_debug 或 heapprofd 拿到调用栈。最后用重启对照与两次快照差分确认结论，避免把分配器保留的空闲页当成泄漏。",
      },
    ],
  },
  {
    id: "native-jemalloc",
    trackId: "android",
    module: "Native 工程化",
    title: "jemalloc：size class、arena 与 tcache",
    subtitle: "分配器的账本里，碎片不是浪费，而是为速度预付的押金。",
    difficulty: 3,
    minutes: 34,
    tags: ["jemalloc", "size class", "arena", "tcache", "碎片"],
    objectives: [
      "按 size class 把请求向上取整，并算出内部碎片",
      "说明 arena 与线程缓存如何把分配变成低竞争路径",
      "用 allocated、resident 与碎片指标解释 RSS 偏高的原因",
    ],
    concepts: [
      {
        type: "p",
        text: "malloc 在 native 层不是一次系统调用那么简单。它要维护空闲结构、选择合适尺寸、兼顾多线程与碎片。Android 默认使用 Scudo，很多自带分配器的库会链入 jemalloc。jemalloc 的设计目标很明确：用 size class 把请求归类，用 arena 分摊锁竞争，用线程缓存把大部分分配变成无锁操作，再用 decay 把闲置页还给系统。",
      },
      {
        type: "table",
        headers: ["层级", "粒度", "作用"],
        rows: [
          ["chunk 与 extent", "数 MB", "向内核 mmap 的大块，按页管理"],
          ["run", "同一 size class 的一组 region", "同尺寸对象集中放置，便于位图管理"],
          ["region", "单个对象", "实际返回给调用者的内存"],
          ["size class", "16 到 2048 字节的若干档", "把请求向上取整，决定 run 的尺寸"],
        ],
      },
      {
        type: "p",
        text: "jemalloc 的 small class 不是纯 2 的幂。常见的默认档位是 8、16、32、48、64、80、96、112、128，之后进入 160、192、224、256，再往后每档更大。纯 2 的幂会让 33 字节的请求浪费 31 字节，接近 50%；四档间距把最坏浪费压到约 25%。代价是 class 更多，run 的元数据与缓存条目也更多。理解间距，才能解释为什么 100 字节的请求实际占 128 字节。",
      },
      {
        type: "code",
        title: "请求大小与实际可用大小",
        code: "#include <malloc.h>\n\nvoid* block = std::malloc(33);\nif (block != nullptr) {\n    // glibc 与 Android 都提供 malloc_usable_size\n    const std::size_t usable = malloc_usable_size(block);\n    // 33 通常落在 48 的 class 上，usable 可能是 48\n    std::free(block);\n}",
      },
      {
        type: "h",
        text: "arena、tcache 与锁",
      },
      {
        type: "p",
        text: "每个线程第一次分配时会绑定一个 arena，并拥有自己的线程缓存。缓存命中时只改线程本地结构，不需要原子操作或锁；缓存空了才向 arena 批量 refill，缓存满了或线程退出时批量 drain。arena 之间靠绑定策略分摊竞争，narenas 与 percpu_arena 控制数量。缓存不是越大越好：留在缓存里的 region 别的线程用不到，RSS 会一直高着。",
      },
      {
        type: "code",
        title: "用 mallctl 读分配器统计",
        code: "#include <jemalloc/jemalloc.h>\n\nstd::size_t allocated = 0;\nstd::size_t resident = 0;\nstd::size_t length = sizeof(allocated);\nmallctl(\"stats.allocated\", &allocated, &length, nullptr, 0);\nlength = sizeof(resident);\nmallctl(\"stats.resident\", &resident, &length, nullptr, 0);\n// allocated 是存活对象的可用字节，resident 是映射到进程的页",
      },
      {
        type: "p",
        text: "释放的 region 先回到 run，run 全空后变成 dirty page；dirty 页不会立刻还给内核，而是等 dirty_decay_ms 到期，或者由后台线程回收。这一层缓存让「释放再分配」很快，也让 RSS 下降滞后。muzzy 页是已经 madvise(MADV_FREE) 但尚未真正回收的页，clean 页则是已经归还的。调小 decay 能更快降 RSS，代价是下次分配要重新缺页。",
      },
      {
        type: "h",
        text: "碎片的三个账本",
      },
      {
        type: "p",
        text: "内部碎片是向上取整浪费的部分，等于 usable 减 requested；外部碎片是空闲 region 分散在不同 run 里，拼不出满足大请求的连续空间；驻留碎片是已经回到 arena 但还没还给内核的页。三者都会让 RSS 高于业务以为的用量，但只有前两者影响分配成功率，第三者影响的是系统压力。看统计时把它们分开，否则很容易把缓存当成泄漏。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三个常见误判",
        text: "RSS 上涨不等于泄漏：分配器保留空闲页是设计行为。malloc_usable_size 只能用于诊断与统计，不能当成稳定的容量契约，不同分配器与版本返回值不同。替换分配器要看 ABI 与版本：把 jemalloc 静态链进 so 通常没问题，但全局替换系统分配器在 Android 上会与 Scudo、GWP-Asan、malloc_debug 冲突。",
      },
      {
        type: "p",
        text: "Android 从 11 起默认 Scudo，强调安全加固：chunk 头校验、隔离区、可选内存标记。jemalloc 更多出现在自带分配器的库、Chromium 系组件，或需要精细统计的服务端。GWP-Asan 用极小概率采样抓 use-after-free，malloc_debug 用 guard page 与填充模式抓越界。选择工具前先确认进程实际用的是哪个分配器，否则读到的统计根本不是你以为的那一套。",
      },
      {
        type: "p",
        text: "调优的顺序是先量后调。用 allocated 与 resident 的差值判断驻留是否异常，用堆分析确认增长来自哪个调用栈，再考虑 narenas、dirty_decay_ms、tcache_max 这些参数。每次只改一个，跑同一份负载对比吞吐与 RSS。分配器调优很少能把泄漏变成不泄漏，它改变的是驻留曲线，不是业务的所有权。",
      },
    ],
    exercise: {
      title: "size class 与 arena 账本",
      brief:
        "这里用固定 size class、4 个 region 的 run 与容量 4 的线程缓存模拟 jemalloc 的分配路径。alloc 依次尝试线程缓存、arena 空闲链表、新 run；free 在缓存满时整批回收；purge 把空闲 region 还给系统。真实 jemalloc 还有 extent、decay 与后台线程，但账本结构是同一套。",
      requirements: [
        "读取操作数 q，随后 q 条操作：alloc 线程 字节数、free 编号、flush 线程、purge",
        "size class 固定为 16、32、64、128、256、512、1024、2048，请求向上取整；大于 2048 输出 too-large，小于等于 0 输出 invalid-size",
        "每个线程每个 class 的缓存容量为 4；新 run 含 4 个 region，分配 1 个，其余 3 个进入缓存",
        "alloc 按缓存命中、arena 命中、新 run 的顺序输出；free 时缓存已满则先整批回收并输出 flushed 4, cached",
        "flush 把指定线程的缓存全部还给 arena；purge 把 arena 空闲 region 归还并输出字节数",
        "结束时输出 live、requested、usable、internal、cached、free、runs、mapped 八项统计",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n\nnamespace {\n\nconstexpr int kClasses[] = {16, 32, 64, 128, 256, 512, 1024, 2048};\nconstexpr int kClassCount = 8;\nconstexpr int kRunRegions = 4;\nconstexpr int kCacheCapacity = 4;\n\nint classFor(int size) {\n    for (int i = 0; i < kClassCount; ++i) {\n        if (size <= kClasses[i]) return kClasses[i];\n    }\n    return 0;\n}\n\nint indexOf(int cls) {\n    for (int i = 0; i < kClassCount; ++i) {\n        if (kClasses[i] == cls) return i;\n    }\n    return -1;\n}\n\nstruct Allocation {\n    int thread = 0;\n    int cls = 0;\n    int size = 0;\n    bool live = false;\n};\n\nclass Allocator {\npublic:\n    void alloc(int thread, int size) {\n        // TODO: 非法大小与超大请求分别输出；选 class 后按缓存、arena、新 run 三条路径取 region\n        (void)thread;\n        (void)size;\n    }\n\n    void free(int id) {\n        // TODO: 未知编号与重复释放分别输出；归还时缓存已满先整批回收再放入本次 region\n        (void)id;\n    }\n\n    void flush(int thread) {\n        // TODO: 把该线程所有 class 的缓存 region 还给 arena，并输出总数\n        (void)thread;\n    }\n\n    void purge() {\n        // TODO: 把 arena 的空闲 region 归还，输出释放字节数\n    }\n\n    void summary() const {\n        // TODO: 输出 live、requested、usable、internal、cached、free、runs、mapped\n    }\n\nprivate:\n    std::map<int, Allocation> allocations_;\n    std::map<std::pair<int, int>, int> cache_;\n    int free_[kClassCount] = {};\n    long long requested_ = 0;\n    long long usable_ = 0;\n    long long mapped_ = 0;\n    long long runs_ = 0;\n    long long live_ = 0;\n    int nextId_ = 1;\n};\n\n}  // namespace\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    Allocator allocator;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        if (!(std::cin >> op)) break;\n        if (op == \"alloc\") {\n            int thread = 0;\n            int size = 0;\n            std::cin >> thread >> size;\n            allocator.alloc(thread, size);\n        } else if (op == \"free\") {\n            int id = 0;\n            std::cin >> id;\n            allocator.free(id);\n        } else if (op == \"flush\") {\n            int thread = 0;\n            std::cin >> thread;\n            allocator.flush(thread);\n        } else if (op == \"purge\") {\n            allocator.purge();\n        }\n    }\n    allocator.summary();\n    return 0;\n}\n",
      solution: "#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n\nnamespace {\n\nconstexpr int kClasses[] = {16, 32, 64, 128, 256, 512, 1024, 2048};\nconstexpr int kClassCount = 8;\nconstexpr int kRunRegions = 4;\nconstexpr int kCacheCapacity = 4;\n\nint classFor(int size) {\n    for (int i = 0; i < kClassCount; ++i) {\n        if (size <= kClasses[i]) return kClasses[i];\n    }\n    return 0;\n}\n\nint indexOf(int cls) {\n    for (int i = 0; i < kClassCount; ++i) {\n        if (kClasses[i] == cls) return i;\n    }\n    return -1;\n}\n\nstruct Allocation {\n    int thread = 0;\n    int cls = 0;\n    int size = 0;\n    bool live = false;\n};\n\nclass Allocator {\npublic:\n    void alloc(int thread, int size) {\n        if (size <= 0) {\n            std::cout << \"alloc: invalid-size\\n\";\n            return;\n        }\n        const int cls = classFor(size);\n        if (cls == 0) {\n            std::cout << \"alloc: too-large\\n\";\n            return;\n        }\n\n        const int index = indexOf(cls);\n        const std::pair<int, int> key{thread, index};\n        int& cached = cache_[key];\n        int& freeRegions = free_[index];\n\n        const char* kind = nullptr;\n        if (cached > 0) {\n            --cached;\n            kind = \"cache hit\";\n        } else if (freeRegions > 0) {\n            --freeRegions;\n            kind = \"arena hit\";\n        } else {\n            ++runs_;\n            mapped_ += static_cast<long long>(kRunRegions) * cls;\n            cached += kRunRegions - 1;\n            kind = \"new run\";\n        }\n\n        const int id = nextId_++;\n        allocations_[id] = Allocation{thread, cls, size, true};\n        ++live_;\n        requested_ += size;\n        usable_ += cls;\n\n        std::cout << \"alloc #\" << id << \": \" << size << \" -> class \" << cls\n                  << \" (\" << kind << \")\\n\";\n    }\n\n    void free(int id) {\n        auto it = allocations_.find(id);\n        if (it == allocations_.end()) {\n            std::cout << \"free #\" << id << \": unknown\\n\";\n            return;\n        }\n        Allocation& allocation = it->second;\n        if (!allocation.live) {\n            std::cout << \"free #\" << id << \": double free\\n\";\n            return;\n        }\n\n        allocation.live = false;\n        --live_;\n        requested_ -= allocation.size;\n        usable_ -= allocation.cls;\n\n        const int index = indexOf(allocation.cls);\n        const std::pair<int, int> key{allocation.thread, index};\n        int& cached = cache_[key];\n        if (cached >= kCacheCapacity) {\n            free_[index] += cached;\n            cached = 0;\n            std::cout << \"free #\" << id << \": flushed \" << kCacheCapacity\n                      << \", cached\\n\";\n        } else {\n            std::cout << \"free #\" << id << \": cached\\n\";\n        }\n        ++cached;\n    }\n\n    void flush(int thread) {\n        int moved = 0;\n        for (int i = 0; i < kClassCount; ++i) {\n            auto it = cache_.find({thread, i});\n            if (it == cache_.end()) continue;\n            free_[i] += it->second;\n            moved += it->second;\n            it->second = 0;\n        }\n        std::cout << \"flush \" << thread << \": moved \" << moved << \" regions\\n\";\n    }\n\n    void purge() {\n        long long released = 0;\n        for (int i = 0; i < kClassCount; ++i) {\n            released += static_cast<long long>(free_[i]) * kClasses[i];\n            free_[i] = 0;\n        }\n        mapped_ -= released;\n        std::cout << \"purge: released \" << released << \" bytes\\n\";\n    }\n\n    void summary() const {\n        long long cached = 0;\n        long long freeRegions = 0;\n        for (const auto& entry : cache_) cached += entry.second;\n        for (int i = 0; i < kClassCount; ++i) freeRegions += free_[i];\n\n        std::cout << \"summary: live \" << live_ << \", requested \" << requested_\n                  << \", usable \" << usable_ << \", internal \" << (usable_ - requested_)\n                  << \", cached \" << cached << \", free \" << freeRegions\n                  << \", runs \" << runs_ << \", mapped \" << mapped_ << \"\\n\";\n    }\n\nprivate:\n    std::map<int, Allocation> allocations_;\n    std::map<std::pair<int, int>, int> cache_;\n    int free_[kClassCount] = {};\n    long long requested_ = 0;\n    long long usable_ = 0;\n    long long mapped_ = 0;\n    long long runs_ = 0;\n    long long live_ = 0;\n    int nextId_ = 1;\n};\n\n}  // namespace\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    Allocator allocator;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        if (!(std::cin >> op)) break;\n        if (op == \"alloc\") {\n            int thread = 0;\n            int size = 0;\n            std::cin >> thread >> size;\n            allocator.alloc(thread, size);\n        } else if (op == \"free\") {\n            int id = 0;\n            std::cin >> id;\n            allocator.free(id);\n        } else if (op == \"flush\") {\n            int thread = 0;\n            std::cin >> thread;\n            allocator.flush(thread);\n        } else if (op == \"purge\") {\n            allocator.purge();\n        }\n    }\n    allocator.summary();\n    return 0;\n}\n",
      hint: "选 class 用第一个大于等于请求的档位。缓存 key 用线程与 class 下标的 pair。alloc 按缓存、空闲链表、新 run 的顺序判断，新 run 只把 3 个 region 放进缓存。free 先判 live，缓存满 4 就把整批加进 free_ 再放本次。purge 遍历 free_ 乘 class 求和。",
      success:
        "你已经能解释 RSS 为什么高于 allocated。下一节换个视角：不去猜分配器，而是让采样器告诉你，究竟是哪条调用栈在长大。",
      tests: [
        {
          name: "size class 取整与缓存命中",
          stdin: "7\nalloc 0 20\nalloc 0 16\nalloc 0 1\nalloc 0 2048\nalloc 0 2049\nalloc 0 0\nfree 1\n",
          expected: "alloc #1: 20 -> class 32 (new run)\nalloc #2: 16 -> class 16 (new run)\nalloc #3: 1 -> class 16 (cache hit)\nalloc #4: 2048 -> class 2048 (new run)\nalloc: too-large\nalloc: invalid-size\nfree #1: cached\nsummary: live 3, requested 2065, usable 2080, internal 15, cached 9, free 0, runs 3, mapped 8384\n",
        },
        {
          name: "线程缓存满时回收到 arena",
          stdin: "9\nalloc 0 100\nalloc 0 100\nalloc 0 100\nalloc 0 100\nalloc 0 100\nfree 1\nfree 2\nfree 3\nfree 4\n",
          expected: "alloc #1: 100 -> class 128 (new run)\nalloc #2: 100 -> class 128 (cache hit)\nalloc #3: 100 -> class 128 (cache hit)\nalloc #4: 100 -> class 128 (cache hit)\nalloc #5: 100 -> class 128 (new run)\nfree #1: cached\nfree #2: flushed 4, cached\nfree #3: cached\nfree #4: cached\nsummary: live 1, requested 100, usable 128, internal 28, cached 3, free 4, runs 2, mapped 1024\n",
        },
        {
          name: "跨线程复用与 purge",
          stdin: "6\nalloc 0 20\nfree 1\nflush 0\nalloc 1 20\nflush 1\npurge\n",
          expected: "alloc #1: 20 -> class 32 (new run)\nfree #1: cached\nflush 0: moved 4 regions\nalloc #2: 20 -> class 32 (arena hit)\nflush 1: moved 0 regions\npurge: released 96 bytes\nsummary: live 1, requested 20, usable 32, internal 12, cached 0, free 0, runs 1, mapped 32\n",
        },
        {
          name: "综合：重复释放、未知编号与回收",
          stdin: "10\nalloc 0 24\nalloc 0 200\nfree 1\nfree 1\nfree 9\npurge\nalloc 0 24\nflush 0\npurge\nalloc 0 4096\n",
          expected: "alloc #1: 24 -> class 32 (new run)\nalloc #2: 200 -> class 256 (new run)\nfree #1: cached\nfree #1: double free\nfree #9: unknown\npurge: released 0 bytes\nalloc #3: 24 -> class 32 (cache hit)\nflush 0: moved 6 regions\npurge: released 864 bytes\nalloc: too-large\nsummary: live 2, requested 224, usable 288, internal 64, cached 0, free 0, runs 2, mapped 288\n",
        },
        {
          name: "综合：混合大小、批量释放与驻留",
          stdin: "12\nalloc 0 100\nalloc 0 100\nalloc 0 100\nalloc 0 100\nalloc 0 100\nfree 1\nfree 2\nfree 3\nfree 4\nfree 5\nalloc 1 100\nflush 1\n",
          expected: "alloc #1: 100 -> class 128 (new run)\nalloc #2: 100 -> class 128 (cache hit)\nalloc #3: 100 -> class 128 (cache hit)\nalloc #4: 100 -> class 128 (cache hit)\nalloc #5: 100 -> class 128 (new run)\nfree #1: cached\nfree #2: flushed 4, cached\nfree #3: cached\nfree #4: cached\nfree #5: cached\nalloc #6: 100 -> class 128 (arena hit)\nflush 1: moved 0 regions\nsummary: live 1, requested 100, usable 128, internal 28, cached 4, free 3, runs 2, mapped 1024\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：tcache 为什么不是越大越好",
      },
      {
        type: "p",
        text: "线程缓存把 free 的 region 留在本线程，避免加锁，但内存也留在本线程：线程退出或长时间空闲时如果不 drain，别的线程无法复用，RSS 居高不下。jemalloc 用 decay 与后台线程把 dirty page 归还，代价是下次分配要重新 mmap 或清零。缓存大小与回收延迟是吞吐和驻留之间的旋钮，默认值面向通用负载，特定场景需要按分配模式调整。",
      },
      {
        type: "p",
        text: "另一个追问是 size class 间距。间距太密，run 多、元数据多、缓存条目多；太疏，内部碎片大。四档间距是一种折中，让大多数请求的浪费落在 25% 以内。移动端还要考虑内存紧张时的回收压力：同样的缓存策略，在 4 GB 设备上可能毫无问题，在低端机上就是 OOM 的最后一根稻草。",
      },
    ],
    quiz: [
      {
        q: "在 16 字节的 size class 上分配 9 字节，内部碎片是多少？",
        options: ["0 字节", "7 字节", "9 字节", "16 字节"],
        answer: 1,
        explanation:
          "内部碎片等于分配到的 class 大小减去请求大小：16 减 9 等于 7。开销来自向上取整，不是分配失败。",
      },
      {
        q: "线程缓存（tcache）的主要收益是什么？",
        options: [
          "减少内部碎片",
          "把常见分配变成无锁操作，降低跨线程竞争",
          "让 RSS 立刻下降",
          "避免调用 munmap",
        ],
        answer: 1,
        explanation:
          "线程缓存把 region 留在本线程，命中时不需要加锁或原子操作；它减少的是竞争与延迟，不是碎片，也不会让驻留立刻下降。",
      },
    ],
    interview: [
      {
        q: "jemalloc 与 Scudo 应该怎么取舍？",
        a: "Scudo 是 Android 的默认分配器，重点在安全：chunk 头校验、隔离区、可选的内存标记，能显著提高越界与 use-after-free 的发现概率，代价是元数据与性能开销。jemalloc 重点在吞吐与可观测性：size class、arena、线程缓存让多线程分配更平滑，mallctl 能读出细粒度统计，适合需要长期分析的服务或自带分配器的库。安全敏感的用户态组件优先 Scudo，性能敏感且能自带分配器的模块可以评估 jemalloc，但不要在一个进程里混用两套全局分配器。",
      },
      {
        q: "stats.allocated 远低于 stats.resident，可能是什么原因？怎么验证？",
        a: "常见原因有四类：线程缓存与 arena 保留了空闲 region；dirty 与 muzzy 页尚未 decay；size class 造成内部碎片；外部碎片让空闲 region 无法复用。验证时先看 free 与 cached 的量级，再调小 dirty_decay_ms 观察 resident 是否下降，然后用堆分析确认存活对象的真实分布。如果 allocated 稳定而 resident 持续上涨，更像是映射泄漏或外部碎片；如果两者同步上涨，才更接近真泄漏。",
      },
    ],
  },
  {
    id: "native-heap-profile",
    trackId: "android",
    module: "Native 工程化",
    title: "Heap Profile：采样、火焰图与增长归因",
    subtitle: "火焰图回答谁在分配，差分快照回答为什么现在才炸。",
    difficulty: 3,
    minutes: 35,
    tags: ["heapprofd", "采样", "火焰图", "泄漏", "RSS"],
    objectives: [
      "按字节预算实现一次确定性采样，并解释采样率与误差的关系",
      "用标记与差分把内存增长归因到具体调用栈",
      "区分真泄漏、缓存增长与分配器驻留三种曲线",
    ],
    concepts: [
      {
        type: "p",
        text: "堆采样的核心矛盾是开销。每次 malloc 都抓栈、符号化、写文件，成本可能是分配本身的几十倍，热点路径直接被拖慢。所以生产上的工具都做采样：只记录一部分分配，再用统计方法放大。heapprofd 通过插桩分配函数并按字节间隔采样，把调用栈与分配量写进 Perfetto 的 profile；malloc_debug 走另一条路，用填充与 guard page 抓越界。",
      },
      {
        type: "code",
        title: "malloc hook 的三个必备细节",
        code: "extern \"C\" void* malloc(std::size_t size) {\n    static auto real = reinterpret_cast<void* (*)(std::size_t)>(\n        dlsym(RTLD_NEXT, \"malloc\"));\n    static thread_local bool inside = false;\n    if (inside) return real(size);      // 防止递归\n    inside = true;\n    void* block = real(size);\n    record(block, size);                // 抓栈与记账都要快\n    inside = false;\n    return block;\n}",
      },
      {
        type: "h",
        text: "heapprofd 怎么把分配变成火焰图",
      },
      {
        type: "p",
        text: "heapprofd 在目标进程里插桩分配路径，按采样间隔决定这次分配是否记录。每次采样抓一段调用栈，连同分配字节数写进共享缓冲区，由 traced 进程落盘。默认采样间隔约 4096 字节：小于这个规模的分配只有按比例被抽中，大块几乎必然被记录。分析时看到的是采样到的分配量，不是精确计数；把它当成趋势与热点排序，而不是账本。",
      },
      {
        type: "table",
        headers: ["手段", "精度", "开销", "适合"],
        rows: [
          ["RSS 与 smaps 曲线", "进程级总量", "极低", "发现上涨，判断大概区间"],
          ["malloc_debug", "逐次分配，可配置", "高", "复现越界、填充模式、泄漏追踪"],
          ["heapprofd 加 Perfetto", "采样估计，带调用栈", "中", "定位热点调用栈与增长归因"],
          ["ASan 与 HWASan", "逐次，带红区", "很高", "CI 与灰度环境抓越界、悬垂"],
          ["GWP-Asan", "极小概率采样", "很低", "线上抓 use-after-free"],
        ],
      },
      {
        type: "p",
        text: "堆火焰图的横轴不是时间，而是按调用栈聚合后的分配量或分配次数，宽度代表占比。同一个函数出现在不同栈上会分开计费，这正是它比按函数统计更有用的地方：你能看到是哪个调用者把内存撑大的。符号化不完整时会出现大量 unknown，通常意味着缺少符号表、内联展开失真或栈被截断，这时先修符号，再看结论。",
      },
      {
        type: "h",
        text: "内存上涨的三种来源",
      },
      {
        type: "p",
        text: "第一种是真泄漏：分配后没有任何路径释放，存活量随请求单调增长，重启后归零。第二种是缓存：用内存换命中率，增长到上限后走平，呈现锯齿而不是直线。第三种是分配器驻留与碎片：业务存活量稳定，RSS 却因为 dirty page、size class 空隙或线程缓存偏高。三者的曲线形状不同，判断时必须看足够长的时间窗，并把业务量画在同一张图上。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三个常见误判",
        text: "只看总 RSS 就断言泄漏，忽略了分配器保留的空闲页。采样率调得太低，小对象泄漏被稀释成噪声，报告里一条都不显眼。把 release 版里被内联的栈当成唯一真相，归因到错误的函数。正确做法是至少两次快照做差分，配合复现路径与代码审查，再用 ASan 或 LeakSanitizer 确认。",
      },
      {
        type: "p",
        text: "拿到 profile 后先按 so 分组，确认增长来自自己的库、图形栈还是系统组件；再按线程分组，区分主线程、渲染线程与后台任务；最后按调用栈排序，找增量最大的栈，而不是总量最大的栈。总量最大的往往是长期缓存，增量最大的才是这次问题的嫌疑人。差分时把基线设在稳定态，避免把启动阶段的一次性分配算进增长。",
      },
      {
        type: "code",
        title: "两次快照按栈做差",
        code: "struct SiteDelta {\n    std::string stack;\n    long long delta = 0;\n};\n\nstd::vector<SiteDelta> diff(const std::map<std::string, long long>& before,\n                            const std::map<std::string, long long>& after) {\n    std::vector<SiteDelta> rows;\n    for (const auto& entry : after) {\n        const long long previous =\n            before.count(entry.first) != 0 ? before.at(entry.first) : 0;\n        if (entry.second != previous) {\n            rows.push_back({entry.first, entry.second - previous});\n        }\n    }\n    std::sort(rows.begin(), rows.end(), [](const SiteDelta& lhs, const SiteDelta& rhs) {\n        return lhs.delta > rhs.delta;\n    });\n    return rows;\n}",
      },
      {
        type: "p",
        text: "线上开启要考虑 attach 时机与时长：启动阶段抓会混入大量一次性分配，最好等进入稳定态再开；持续时间要覆盖一次可疑操作，通常几十秒到几分钟。采样率与栈深度直接决定开销，抓栈过深会把符号化成本推高。profile 文件可能很大，注意磁盘与上传带宽；分析完及时关闭，别让观测本身变成常驻成本。",
      },
      {
        type: "p",
        text: "改完必须验证三件事：同一负载下增量归零或显著下降；峰值 RSS 没有转移成另一种形态，比如从泄漏变成缓存膨胀；性能没有因为加锁或延迟释放而退化。把 profile 的对比图留进工单，比一句「已优化」有用得多。CI 里可以用 ASan 与固定阈值的基准测试兜底，真机上再用 heapprofd 复核。",
      },
    ],
    exercise: {
      title: "采样器与增长归因",
      brief:
        "这里用纯 C++ 模拟一个按字节预算采样的堆分析器：每个线程累计分配量，达到间隔才记录这次分配与调用栈，free 只扣减被采样过的块。mark 记录基线，report 按存活字节排序并给出相对基线的增量。真实 heapprofd 用几何采样与权重估计，报告的是趋势而不是精确账本。",
      requirements: [
        "读取操作数 q，随后 q 条操作：interval 字节数、stack 名称 帧数 帧列表、alloc 线程 站点 字节数、free 编号、mark、report",
        "采样预算按线程累加，达到间隔时这次分配被采样并保留余数；未达到输出 skip",
        "非法间隔、重名栈、空栈、未知站点、非法大小都要有明确输出，且不消耗分配编号",
        "释放只扣减采样过的分配；未采样输出 unsampled，重复释放输出 double-free，未知编号输出 unknown",
        "mark 记录各站点当前存活字节作为基线；report 按 live 降序、同值按站点名升序，输出 live、delta、blocks",
        "结束时输出 sampled、freed、skipped、retained 四项统计",
      ],
      starter: "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n#include <vector>\n\nnamespace {\n\nstruct Allocation {\n    std::string site;\n    long long size = 0;\n    bool sampled = false;\n    bool live = false;\n};\n\nclass Profiler {\npublic:\n    void setInterval(long long interval) {\n        // TODO: 非正数输出 invalid，否则保存并输出\n        (void)interval;\n    }\n\n    void defineStack(const std::string& name, const std::vector<std::string>& frames) {\n        // TODO: 重名与空栈分别输出\n        (void)name;\n        (void)frames;\n    }\n\n    void alloc(int thread, const std::string& site, long long size) {\n        // TODO: 未知站点与非法大小输出时不能消耗分配编号\n        // TODO: 按线程累加字节预算，达到间隔才采样并保留余数\n        (void)thread;\n        (void)site;\n        (void)size;\n    }\n\n    void free(int id) {\n        // TODO: 未知、重复释放、未采样三种情况分别输出；采样过的才扣减存活字节\n        (void)id;\n    }\n\n    void mark() {\n        // TODO: 记录当前各站点存活字节作为基线，并输出基线总量\n    }\n\n    void report() const {\n        // TODO: 按 live 降序、同值按站点名升序输出，每行带 live、delta、blocks\n    }\n\n    void finish() const {\n        // TODO: 输出 sampled、freed、skipped、retained\n    }\n\nprivate:\n    std::map<std::string, std::vector<std::string>> stacks_;\n    std::map<int, Allocation> allocations_;\n    std::map<int, long long> budget_;\n    std::map<std::string, long long> live_;\n    std::map<std::string, int> blocks_;\n    std::map<std::string, long long> baseline_;\n    long long interval_ = 4096;\n    long long sampledTotal_ = 0;\n    long long freedTotal_ = 0;\n    long long skipped_ = 0;\n    int nextId_ = 1;\n};\n\n}  // namespace\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    Profiler profiler;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        if (!(std::cin >> op)) break;\n        if (op == \"interval\") {\n            long long interval = 0;\n            std::cin >> interval;\n            profiler.setInterval(interval);\n        } else if (op == \"stack\") {\n            std::string name;\n            int count = 0;\n            std::cin >> name >> count;\n            std::vector<std::string> frames;\n            if (count > 0 && count <= 64) {\n                frames.resize(static_cast<std::size_t>(count));\n                for (std::string& frame : frames) std::cin >> frame;\n            }\n            profiler.defineStack(name, frames);\n        } else if (op == \"alloc\") {\n            int thread = 0;\n            std::string site;\n            long long size = 0;\n            std::cin >> thread >> site >> size;\n            profiler.alloc(thread, site, size);\n        } else if (op == \"free\") {\n            int id = 0;\n            std::cin >> id;\n            profiler.free(id);\n        } else if (op == \"mark\") {\n            profiler.mark();\n        } else if (op == \"report\") {\n            profiler.report();\n        }\n    }\n    profiler.finish();\n    return 0;\n}\n",
      solution: "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n#include <vector>\n\nnamespace {\n\nstruct Allocation {\n    std::string site;\n    long long size = 0;\n    bool sampled = false;\n    bool live = false;\n};\n\nclass Profiler {\npublic:\n    void setInterval(long long interval) {\n        if (interval <= 0) {\n            std::cout << \"interval: invalid\\n\";\n            return;\n        }\n        interval_ = interval;\n        std::cout << \"interval: \" << interval_ << \"\\n\";\n    }\n\n    void defineStack(const std::string& name, const std::vector<std::string>& frames) {\n        if (stacks_.count(name) != 0) {\n            std::cout << \"stack \" << name << \": duplicate\\n\";\n            return;\n        }\n        if (frames.empty()) {\n            std::cout << \"stack \" << name << \": invalid\\n\";\n            return;\n        }\n        stacks_[name] = frames;\n        std::cout << \"stack \" << name << \": \" << frames.size() << \" frames\\n\";\n    }\n\n    void alloc(int thread, const std::string& site, long long size) {\n        if (stacks_.count(site) == 0) {\n            std::cout << \"alloc #\" << nextId_ << \": unknown-site\\n\";\n            return;\n        }\n        if (size <= 0) {\n            std::cout << \"alloc #\" << nextId_ << \": invalid-size\\n\";\n            return;\n        }\n\n        long long& budget = budget_[thread];\n        budget += size;\n        const bool sampled = budget >= interval_;\n        if (sampled) budget %= interval_;\n\n        const int id = nextId_++;\n        allocations_[id] = Allocation{site, size, sampled, true};\n\n        if (sampled) {\n            live_[site] += size;\n            ++blocks_[site];\n            ++sampledTotal_;\n            std::cout << \"alloc #\" << id << \": sampled \" << site << ' ' << size << \"\\n\";\n        } else {\n            ++skipped_;\n            std::cout << \"alloc #\" << id << \": skip\\n\";\n        }\n    }\n\n    void free(int id) {\n        auto it = allocations_.find(id);\n        if (it == allocations_.end()) {\n            std::cout << \"free #\" << id << \": unknown\\n\";\n            return;\n        }\n        Allocation& allocation = it->second;\n        if (!allocation.live) {\n            std::cout << \"free #\" << id << \": double-free\\n\";\n            return;\n        }\n\n        allocation.live = false;\n        if (!allocation.sampled) {\n            std::cout << \"free #\" << id << \": unsampled\\n\";\n            return;\n        }\n\n        live_[allocation.site] -= allocation.size;\n        --blocks_[allocation.site];\n        ++freedTotal_;\n        std::cout << \"free #\" << id << \": released \" << allocation.site << ' '\n                  << allocation.size << \"\\n\";\n    }\n\n    void mark() {\n        baseline_ = live_;\n        std::cout << \"mark: baseline \" << totalLive() << \" bytes\\n\";\n    }\n\n    void report() const {\n        struct Row {\n            std::string site;\n            long long live = 0;\n            long long delta = 0;\n            int blocks = 0;\n        };\n\n        std::vector<Row> rows;\n        long long totalLive = 0;\n        long long totalDelta = 0;\n\n        for (const auto& entry : live_) {\n            const long long live = entry.second;\n            long long base = 0;\n            auto baseline = baseline_.find(entry.first);\n            if (baseline != baseline_.end()) base = baseline->second;\n            const long long delta = live - base;\n            if (live == 0 && delta == 0) continue;\n\n            int blocks = 0;\n            auto blockIt = blocks_.find(entry.first);\n            if (blockIt != blocks_.end()) blocks = blockIt->second;\n\n            rows.push_back(Row{entry.first, live, delta, blocks});\n            totalLive += live;\n            totalDelta += delta;\n        }\n\n        std::sort(rows.begin(), rows.end(), [](const Row& lhs, const Row& rhs) {\n            if (lhs.live != rhs.live) return lhs.live > rhs.live;\n            return lhs.site < rhs.site;\n        });\n\n        for (const Row& row : rows) {\n            std::cout << \"site \" << row.site << \": live \" << row.live\n                      << \", delta \" << row.delta << \", blocks \" << row.blocks << \"\\n\";\n        }\n        std::cout << \"report: total live \" << totalLive << \", delta \" << totalDelta\n                  << \"\\n\";\n    }\n\n    void finish() const {\n        std::cout << \"finish: sampled \" << sampledTotal_ << \", freed \" << freedTotal_\n                  << \", skipped \" << skipped_ << \", retained \" << totalLive() << \"\\n\";\n    }\n\nprivate:\n    long long totalLive() const {\n        long long total = 0;\n        for (const auto& entry : live_) total += entry.second;\n        return total;\n    }\n\n    std::map<std::string, std::vector<std::string>> stacks_;\n    std::map<int, Allocation> allocations_;\n    std::map<int, long long> budget_;\n    std::map<std::string, long long> live_;\n    std::map<std::string, int> blocks_;\n    std::map<std::string, long long> baseline_;\n    long long interval_ = 4096;\n    long long sampledTotal_ = 0;\n    long long freedTotal_ = 0;\n    long long skipped_ = 0;\n    int nextId_ = 1;\n};\n\n}  // namespace\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    Profiler profiler;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        if (!(std::cin >> op)) break;\n        if (op == \"interval\") {\n            long long interval = 0;\n            std::cin >> interval;\n            profiler.setInterval(interval);\n        } else if (op == \"stack\") {\n            std::string name;\n            int count = 0;\n            std::cin >> name >> count;\n            std::vector<std::string> frames;\n            if (count > 0 && count <= 64) {\n                frames.resize(static_cast<std::size_t>(count));\n                for (std::string& frame : frames) std::cin >> frame;\n            }\n            profiler.defineStack(name, frames);\n        } else if (op == \"alloc\") {\n            int thread = 0;\n            std::string site;\n            long long size = 0;\n            std::cin >> thread >> site >> size;\n            profiler.alloc(thread, site, size);\n        } else if (op == \"free\") {\n            int id = 0;\n            std::cin >> id;\n            profiler.free(id);\n        } else if (op == \"mark\") {\n            profiler.mark();\n        } else if (op == \"report\") {\n            profiler.report();\n        }\n    }\n    profiler.finish();\n    return 0;\n}\n",
      hint: "budget_ 按线程累加，达到 interval_ 时 sampled 为真，预算取余。allocations_ 保存 site、size、sampled、live。free 先查 unknown，再查 double-free，未采样直接返回。mark 把 live_ 复制到 baseline_。report 合并 live_ 与 baseline_ 求增量，过滤全零，按 live 降序、站点名升序排序。",
      success:
        "你现在能区分泄漏、缓存与驻留，也能把增长归因到具体调用栈。把三课连起来：先看映射，再看分配器，最后用采样定位。",
      tests: [
        {
          name: "按字节预算采样",
          stdin: "8\ninterval 1000\nstack cache 2 putImage getBitmap\nstack decode 2 decodeFrame getBitmap\nalloc 0 cache 400\nalloc 0 cache 700\nalloc 1 decode 900\nalloc 1 decode 300\nreport\n",
          expected: "interval: 1000\nstack cache: 2 frames\nstack decode: 2 frames\nalloc #1: skip\nalloc #2: sampled cache 700\nalloc #3: skip\nalloc #4: sampled decode 300\nsite cache: live 700, delta 700, blocks 1\nsite decode: live 300, delta 300, blocks 1\nreport: total live 1000, delta 1000\nfinish: sampled 2, freed 0, skipped 2, retained 1000\n",
        },
        {
          name: "mark 之后看净增长",
          stdin: "10\ninterval 512\nstack a 1 f\nstack b 1 g\nalloc 0 a 512\nalloc 0 a 100\nalloc 0 b 512\nmark\nfree 1\nfree 2\nreport\n",
          expected: "interval: 512\nstack a: 1 frames\nstack b: 1 frames\nalloc #1: sampled a 512\nalloc #2: skip\nalloc #3: sampled b 512\nmark: baseline 1024 bytes\nfree #1: released a 512\nfree #2: unsampled\nsite b: live 512, delta 0, blocks 1\nsite a: live 0, delta -512, blocks 0\nreport: total live 512, delta -512\nfinish: sampled 2, freed 1, skipped 1, retained 512\n",
        },
        {
          name: "非法栈、非法大小与重复释放",
          stdin: "11\ninterval 1024\nstack a 1 f\nstack a 2 g h\nstack e 0\nalloc 0 z 100\nalloc 0 a 0\nalloc 0 a 600\nfree 1\nfree 1\nfree 9\nreport\n",
          expected: "interval: 1024\nstack a: 1 frames\nstack a: duplicate\nstack e: invalid\nalloc #1: unknown-site\nalloc #1: invalid-size\nalloc #1: skip\nfree #1: unsampled\nfree #1: double-free\nfree #9: unknown\nreport: total live 0, delta 0\nfinish: sampled 0, freed 0, skipped 1, retained 0\n",
        },
        {
          name: "综合：跨线程增长归因",
          stdin: "11\ninterval 2048\nstack img 2 decode draw\nstack net 2 parse io\nalloc 0 img 2048\nalloc 0 net 1024\nmark\nalloc 0 net 1200\nalloc 1 img 3000\nreport\nfree 1\nreport\n",
          expected: "interval: 2048\nstack img: 2 frames\nstack net: 2 frames\nalloc #1: sampled img 2048\nalloc #2: skip\nmark: baseline 2048 bytes\nalloc #3: sampled net 1200\nalloc #4: sampled img 3000\nsite img: live 5048, delta 3000, blocks 2\nsite net: live 1200, delta 1200, blocks 1\nreport: total live 6248, delta 4200\nfree #1: released img 2048\nsite img: live 3000, delta 952, blocks 1\nsite net: live 1200, delta 1200, blocks 1\nreport: total live 4200, delta 2152\nfinish: sampled 3, freed 1, skipped 1, retained 4200\n",
        },
        {
          name: "综合：采样率、归零与非法间隔",
          stdin: "12\ninterval 4096\nstack a 3 f1 f2 f3\nstack b 1 root\nalloc 0 a 4096\nalloc 0 a 4096\nalloc 0 b 4096\nfree 3\nmark\nreport\nfree 1\nreport\ninterval 0\n",
          expected: "interval: 4096\nstack a: 3 frames\nstack b: 1 frames\nalloc #1: sampled a 4096\nalloc #2: sampled a 4096\nalloc #3: sampled b 4096\nfree #3: released b 4096\nmark: baseline 8192 bytes\nsite a: live 8192, delta 0, blocks 2\nreport: total live 8192, delta 0\nfree #1: released a 4096\nsite a: live 4096, delta -4096, blocks 1\nreport: total live 4096, delta -4096\ninterval: invalid\nfinish: sampled 3, freed 2, skipped 0, retained 4096\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：采样能不能证明泄漏",
      },
      {
        type: "p",
        text: "采样给的是估计，不是证明。小对象与小泄漏可能被稀释，调用栈可能因为内联而失真，采样权重也可能低估大块的分摊。它擅长回答「哪个调用栈在长大」，不擅长回答「一共泄漏了多少字节」。要证明泄漏，需要多次快照的单调增长、可复现的操作路径、释放配对检查，最后用 ASan 或 LeakSanitizer 在可复现环境里确认。采样是望远镜，不是判决书。",
      },
      {
        type: "p",
        text: "另一个追问是开销。抓栈、符号化、写 profile 都要花钱；生产上限制采样率、只对目标进程 attach 一段时间、避免在启动关键路径开启。观测手段必须能一键关闭，并且默认关闭，否则一次线上故障可能来自观测本身。把开销写进接入文档，比事后解释为什么变慢更有说服力。",
      },
    ],
    quiz: [
      {
        q: "堆火焰图的横轴宽度代表什么？",
        options: [
          "函数占用 CPU 的时间",
          "该调用栈上采样到的分配量占比",
          "调用次数",
          "线程数量",
        ],
        answer: 1,
        explanation:
          "堆火焰图按调用栈聚合分配量或分配次数，宽度是占比；时间轴属于 CPU 火焰图，两者不能混读。",
      },
      {
        q: "RSS 随请求增长，重启后归零，且曲线呈锯齿，最可能是什么？",
        options: [
          "真泄漏",
          "缓存或分配器驻留，达到上限后回收",
          "栈溢出",
          "页表配置错误",
        ],
        answer: 1,
        explanation:
          "锯齿说明有回收动作，达到上限后走平更像缓存；真泄漏通常单调增长且不回落，需要快照差分与工具确认。",
      },
    ],
    interview: [
      {
        q: "线上 native 内存上涨，如何从现象走到结论？",
        a: "先把现象量化：是 RSS、PSS 还是 allocated 在涨，涨的斜率与业务量是否相关，重启后是否归零。再用 maps 与 smaps 分清映射类型，排除 so、图形缓冲区与线程栈。接着在稳定态抓两次 heapprofd 快照做差分，按 so、线程、调用栈三层排序，找增量最大的栈。最后用 ASan 或 LeakSanitizer 在可复现环境确认所有权问题，并用同一负载复测修复效果。每一步都保留数据，避免用单一指标下结论。",
      },
      {
        q: "heapprofd 的采样结果为什么不能当成精确分配量？如何降低误差？",
        a: "它按字节间隔采样，只记录被抽中的分配，再用统计方法估计总体；小对象被抽中的概率低，长尾与瞬时峰值容易被抹平。另外抓栈会被内联、尾调用与缺失符号影响，栈帧归因可能偏移。降低误差的办法是提高采样率、延长观测窗口、多次快照取稳定区间、用总分配量做交叉校验，并尽量在带符号的构建上分析。需要精确数字时，改用 malloc_debug 或 ASan 在可复现环境逐次统计。",
      },
    ],
  },
];
