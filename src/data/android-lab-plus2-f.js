// Native Lab · Android 扩容 F 组：JNI 临界区、DirectByteBuffer 与数组 Region 拷贝
// 三节均为纯 C++20、stdin/stdout、确定性输入输出，不依赖 Android runtime。
// 与 performance.js 共用同一套 lesson schema；字符串使用普通双引号，避免模板字面量。

export const ANDROID_LAB_PLUS2_F_LESSONS = [
  {
    id: "jni-critical", trackId: "android", module: "构建与 JNI 边界",
    title: "JNI 临界区：零拷贝的代价是暂停世界",
    subtitle: "GetPrimitiveArrayCritical 给你的不是免费的指针，而是一段不能阻塞的时间。",
    difficulty: 3, minutes: 36,
    tags: ["JNI", "Critical", "GetPrimitiveArrayCritical", "GC", "零拷贝"],
    objectives: [
      "说清 Critical 区域为什么能免拷贝，以及它对 GC 与线程的约束",
      "在临界区内只做纯读写，把长度、分配与回调全部移到进入之前",
      "用 RAII 与短临界区保证每条路径都能 release",
    ],
    concepts: [
      { type: "p", text: "JNI 访问 Java 数组有三条路径：Get/SetArrayRegion 做区间拷贝，Get/ReleaseArrayElements 拿整块指针，GetPrimitiveArrayCritical 进临界区直接拿原始地址。前两条路径要么复制，要么让 JVM 决定是否复制；Critical 则明确要求 JVM 在释放前不许移动、不许回收这个数组，因此返回的指针就是堆内地址。零拷贝的收益真实存在，但它换来的是一段全局受限的时间。" },
      { type: "code", title: "进入前取长度，临界区内只做纯计算", code:
        "extern \"C\" JNIEXPORT jint JNICALL\n" +
        "Java_com_example_Scan_sumCritical(JNIEnv* env, jclass, jintArray data) {\n" +
        "    const jsize n = env->GetArrayLength(data);   // 长度必须在进入前取好\n" +
        "    jint* raw = static_cast<jint*>(\n" +
        "        env->GetPrimitiveArrayCritical(data, nullptr));\n" +
        "    if (raw == nullptr) return 0;                // 可能已挂起 OOM\n" +
        "    std::int64_t sum = 0;\n" +
        "    for (jsize i = 0; i < n; ++i) sum += raw[i]; // 只读内存，不调 JNI\n" +
        "    env->ReleasePrimitiveArrayCritical(data, raw, JNI_ABORT);\n" +
        "    return static_cast<jint>(sum);\n" +
        "}\n" },
      { type: "p", text: "为什么 Critical 能免拷贝？JVM 在进入临界区时会挂起 GC 并阻止对象移动，数组地址因此稳定。代价也在这里：整个 VM 的 GC 被推迟，其他线程的分配可能被拖慢，长时间占用会让所有线程一起等。临界区的长度应该以微秒计，而不是以毫秒计；一旦里面出现 IO、锁或日志，收益立刻被停顿吃掉。" },
      { type: "h", text: "临界区里的禁令" },
      { type: "p", text: "JNI 规范要求临界区内不调用其他 JNI 函数、不分配 Java 对象、不阻塞（锁、IO、sleep）、不让 C++ 异常穿过。这些操作都可能触发 GC 或线程挂起，而当前线程正持有禁止 GC 的锁；CheckJNI 会把违规报成 JNI critical lock held。准备工作必须全部前移：长度、指针、native 缓冲区都在进入前准备好，临界区里只剩循环与算术。" },
      { type: "callout", tone: "warn", title: "长临界区不是优化，是全局暂停", text: "日志、文件写入、回调 Java、大块 malloc 都要移到外面；如果算法离不开这些，就退回 Region 拷贝，用一次 memcpy 换掉整段停顿。把 GC 暂停当成一种全局锁来评估，很多看似省时间的写法就站不住了。" },
      { type: "p", text: "嵌套与异常安全同样致命。规范没有为嵌套 Critical 定义清晰的语义，释放顺序一乱就可能让数组长期钉住，GC 状态也更难推理；不要在临界区内再次获取同一数组的 critical 指针。更常见的事故是 return 或抛异常时忘记 Release。用 RAII 把释放绑在析构上，析构里不再抛异常，临界区就能在每条路径上闭合。" },
      { type: "code", title: "用 RAII 保证释放", code:
        "class CriticalInts {\n" +
        "public:\n" +
        "    CriticalInts(JNIEnv* env, jintArray array)\n" +
        "        : env_(env), array_(array),\n" +
        "          data_(static_cast<jint*>(\n" +
        "              env->GetPrimitiveArrayCritical(array, nullptr))) {}\n" +
        "\n" +
        "    ~CriticalInts() {\n" +
        "        if (data_ != nullptr) {\n" +
        "            env_->ReleasePrimitiveArrayCritical(array_, data_, JNI_ABORT);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    jint* data() const { return data_; }\n" +
        "    explicit operator bool() const { return data_ != nullptr; }\n" +
        "\n" +
        "private:\n" +
        "    JNIEnv* env_;\n" +
        "    jintArray array_;\n" +
        "    jint* data_;\n" +
        "};\n" },
      { type: "p", text: "ReleasePrimitiveArrayCritical 的 mode 决定是否写回：0 表示写回并释放，JNI_ABORT 表示丢弃修改只释放。只读遍历一律用 JNI_ABORT，既省一次写回也表明意图；如果只改了一小段却触发整个数组写回，成本可能超过一开始就用 SetIntArrayRegion。写回范围与修改范围要一起设计，别让临界区替你做无谓的全量提交。" },
      { type: "table", headers: ["操作", "临界区内", "原因"],
        rows: [["读写 raw[i]", "允许", "纯内存访问，不触发 GC"], ["GetArrayLength / FindClass", "禁止", "JNI 调用可能触发 GC"], ["malloc 大块内存 / 文件 IO", "禁止", "可能阻塞当前线程"], ["回调 Java / 加锁", "禁止", "可能死锁或等待其他线程"]] },
      { type: "p", text: "怎么选？几百个 int 的数组，Region 的一次 memcpy 远小于进入临界区的固定开销与全局风险；数据到几 MB、循环是纯算术时，Critical 才开始有意义。无论选哪条路，都先用 simpleperf 或微基准测出拷贝占总时间的比例，再决定。凭「零拷贝」三个字做选择，通常只是把成本从 memcpy 转移到了 GC 停顿上。" },
      { type: "p", text: "Android 上的排障线索：CheckJNI 打开后，临界区里误调 JNI 会直接 abort 并打印 JNI critical lock held；release 包则可能表现为 GC 长时间不回收、其他线程分配抖动，或崩溃在看似无关的位置。tombstone 里看到 GC 线程卡在等待时，先回看 native 侧有没有漏掉 Release 或嵌套，而不是先怀疑 ART。" },
    ],
    exercise: {
      title: "临界区守卫",
      brief: "浏览器沙箱里没有 JVM，这里用纯 C++ 模拟一个数组的临界区：进入后数组被钉住，只有纯读写合法；任何 JNI 调用或阻塞都记一次违规；忘了 release 就是泄漏。真实代码里这些判断对应 GetPrimitiveArrayCritical、临界区禁令与 ReleasePrimitiveArrayCritical。",
      requirements: [
        "读取 q，随后 q 条操作：enter read|write、read idx、write idx value、jni name、block ms、release",
        "缓冲区固定 8 个 int，初始为 0、10、20、30、40、50、60、70",
        "未进入临界区时，read 与 write 输出 no-critical；进入后越界输出 out-of-range",
        "临界区内 jni 与 block 输出 forbidden 并计一次违规；重复 enter 输出 nested-rejected 并计一次违规",
        "未进入时 release 输出 no-critical；结束时先输出 violations，再输出 final: clean 或 final: critical-leak",
      ],
      starter:
        "#include <iostream>\n" +
        "#include <string>\n" +
        "\n" +
        "class CriticalGuard {\n" +
        "public:\n" +
        "    void enter(const std::string& mode) {\n" +
        "        // 补全：已在临界区时输出 nested-rejected 并记一次违规\n" +
        "        (void)mode;\n" +
        "    }\n" +
        "\n" +
        "    void readAt(int index) {\n" +
        "        // 补全：未进入、越界、正常读取三种分支\n" +
        "        (void)index;\n" +
        "        (void)buffer_;\n" +
        "    }\n" +
        "\n" +
        "    void writeAt(int index, int value) {\n" +
        "        // 补全：成功时写回 buffer_ 并输出新值\n" +
        "        (void)index;\n" +
        "        (void)value;\n" +
        "    }\n" +
        "\n" +
        "    void jniCall(const std::string& name) {\n" +
        "        // 补全：临界区内计违规并输出 forbidden\n" +
        "        (void)name;\n" +
        "    }\n" +
        "\n" +
        "    void blockFor(int millis) {\n" +
        "        // 补全：临界区内计违规并输出 forbidden\n" +
        "        (void)millis;\n" +
        "    }\n" +
        "\n" +
        "    void release() {\n" +
        "        // 补全：未进入时输出 no-critical\n" +
        "    }\n" +
        "\n" +
        "    void finish() const {\n" +
        "        std::cout << \"violations: \" << violations_ << \"\\n\";\n" +
        "        std::cout << \"final: \" << (inside_ ? \"critical-leak\" : \"clean\") << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    bool inside_ = false;\n" +
        "    int violations_ = 0;\n" +
        "    int buffer_[8] = {0, 10, 20, 30, 40, 50, 60, 70};\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int q = 0;\n" +
        "    if (!(std::cin >> q)) return 0;\n" +
        "    CriticalGuard guard;\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        std::string op;\n" +
        "        std::cin >> op;\n" +
        "        if (op == \"enter\") {\n" +
        "            std::string mode;\n" +
        "            std::cin >> mode;\n" +
        "            guard.enter(mode);\n" +
        "        } else if (op == \"read\") {\n" +
        "            int index = 0;\n" +
        "            std::cin >> index;\n" +
        "            guard.readAt(index);\n" +
        "        } else if (op == \"write\") {\n" +
        "            int index = 0;\n" +
        "            int value = 0;\n" +
        "            std::cin >> index >> value;\n" +
        "            guard.writeAt(index, value);\n" +
        "        } else if (op == \"jni\") {\n" +
        "            std::string name;\n" +
        "            std::cin >> name;\n" +
        "            guard.jniCall(name);\n" +
        "        } else if (op == \"block\") {\n" +
        "            int millis = 0;\n" +
        "            std::cin >> millis;\n" +
        "            guard.blockFor(millis);\n" +
        "        } else if (op == \"release\") {\n" +
        "            guard.release();\n" +
        "        }\n" +
        "    }\n" +
        "    guard.finish();\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <iostream>\n" +
        "#include <string>\n" +
        "\n" +
        "class CriticalGuard {\n" +
        "public:\n" +
        "    void enter(const std::string& mode) {\n" +
        "        if (inside_) {\n" +
        "            ++violations_;\n" +
        "            std::cout << \"enter: nested-rejected\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        inside_ = true;\n" +
        "        mode_ = mode;\n" +
        "        std::cout << \"enter: pinned \" << mode_ << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void readAt(int index) {\n" +
        "        if (!inside_) {\n" +
        "            std::cout << \"read \" << index << \": no-critical\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        if (index < 0 || index >= 8) {\n" +
        "            std::cout << \"read \" << index << \": out-of-range\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        std::cout << \"read \" << index << \": \" << buffer_[index] << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void writeAt(int index, int value) {\n" +
        "        if (!inside_) {\n" +
        "            std::cout << \"write \" << index << \": no-critical\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        if (index < 0 || index >= 8) {\n" +
        "            std::cout << \"write \" << index << \": out-of-range\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        buffer_[index] = value;\n" +
        "        std::cout << \"write \" << index << \": \" << value << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void jniCall(const std::string& name) {\n" +
        "        if (inside_) {\n" +
        "            ++violations_;\n" +
        "            std::cout << \"jni \" << name << \": forbidden\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        std::cout << \"jni \" << name << \": ok\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void blockFor(int millis) {\n" +
        "        if (inside_) {\n" +
        "            ++violations_;\n" +
        "            std::cout << \"block \" << millis << \": forbidden\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        std::cout << \"block \" << millis << \": ok\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void release() {\n" +
        "        if (!inside_) {\n" +
        "            std::cout << \"release: no-critical\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        inside_ = false;\n" +
        "        mode_.clear();\n" +
        "        std::cout << \"release: unpinned\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void finish() const {\n" +
        "        std::cout << \"violations: \" << violations_ << \"\\n\";\n" +
        "        std::cout << \"final: \" << (inside_ ? \"critical-leak\" : \"clean\") << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    bool inside_ = false;\n" +
        "    std::string mode_;\n" +
        "    int violations_ = 0;\n" +
        "    int buffer_[8] = {0, 10, 20, 30, 40, 50, 60, 70};\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int q = 0;\n" +
        "    if (!(std::cin >> q)) return 0;\n" +
        "    CriticalGuard guard;\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        std::string op;\n" +
        "        std::cin >> op;\n" +
        "        if (op == \"enter\") {\n" +
        "            std::string mode;\n" +
        "            std::cin >> mode;\n" +
        "            guard.enter(mode);\n" +
        "        } else if (op == \"read\") {\n" +
        "            int index = 0;\n" +
        "            std::cin >> index;\n" +
        "            guard.readAt(index);\n" +
        "        } else if (op == \"write\") {\n" +
        "            int index = 0;\n" +
        "            int value = 0;\n" +
        "            std::cin >> index >> value;\n" +
        "            guard.writeAt(index, value);\n" +
        "        } else if (op == \"jni\") {\n" +
        "            std::string name;\n" +
        "            std::cin >> name;\n" +
        "            guard.jniCall(name);\n" +
        "        } else if (op == \"block\") {\n" +
        "            int millis = 0;\n" +
        "            std::cin >> millis;\n" +
        "            guard.blockFor(millis);\n" +
        "        } else if (op == \"release\") {\n" +
        "            guard.release();\n" +
        "        }\n" +
        "    }\n" +
        "    guard.finish();\n" +
        "    return 0;\n" +
        "}\n",
      hint: "用 inside_ 与 mode_ 记录状态，每个输出函数先判断状态再判断下标。enter 的嵌套分支要计违规；finish 只做汇总，不改变状态。",
      success: "你已经能说清零拷贝的真实代价。下一节把同样的边界搬到 DirectByteBuffer 上，看地址是怎么从 Java 对象里借出来的。",
      tests: [
        {
          name: "短临界区读写",
          stdin: "5\nenter write\nwrite 3 99\nread 3\nrelease\nread 0\n",
          expected: "enter: pinned write\nwrite 3: 99\nread 3: 99\nrelease: unpinned\nread 0: no-critical\nviolations: 0\nfinal: clean\n",
        },
        {
          name: "临界区内调用与阻塞",
          stdin: "5\nenter read\njni FindClass\nblock 50\nread 1\nrelease\n",
          expected: "enter: pinned read\njni FindClass: forbidden\nblock 50: forbidden\nread 1: 10\nrelease: unpinned\nviolations: 2\nfinal: clean\n",
        },
        {
          name: "嵌套进入与重复释放",
          stdin: "4\nenter read\nenter write\nrelease\nrelease\n",
          expected: "enter: pinned read\nenter: nested-rejected\nrelease: unpinned\nrelease: no-critical\nviolations: 1\nfinal: clean\n",
        },
        {
          name: "综合：写入、越界、违规与临界区泄漏",
          stdin: "9\nenter write\nwrite 0 5\nwrite 8 1\nread 0\njni NewStringUTF\nrelease\njni DeleteLocalRef\nenter read\nread 7\n",
          expected: "enter: pinned write\nwrite 0: 5\nwrite 8: out-of-range\nread 0: 5\njni NewStringUTF: forbidden\nrelease: unpinned\njni DeleteLocalRef: ok\nenter: pinned read\nread 7: 70\nviolations: 1\nfinal: critical-leak\n",
        },
        {
          name: "综合：负下标、越界与释放后的调用",
          stdin: "8\nenter read\nread -1\nread 8\njni GetArrayLength\nrelease\nread 2\nblock 0\njni ExceptionCheck\n",
          expected: "enter: pinned read\nread -1: out-of-range\nread 8: out-of-range\njni GetArrayLength: forbidden\nrelease: unpinned\nread 2: no-critical\nblock 0: ok\njni ExceptionCheck: ok\nviolations: 1\nfinal: clean\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "面试追问：Critical 一定比 Region 快吗" },
      { type: "p", text: "不一定。Critical 省掉的是 memcpy，付出的是全局 GC 暂停和更严格的编码约束。小数组上，进入与退出临界区的固定开销、禁止 GC 带来的调度抖动，可能超过一次拷贝。判断方法是把数据量、临界区长度、GC 压力三个变量分开测：固定数据量改临界区长度，固定临界区改数据量，同时观察帧时间与 GC 日志。只有「拷贝成本占总时间的大头，且临界区能压到微秒级」时，Critical 才是净收益。也别忘了编译器的优化：一次 memcpy 是高度可向量化的，而临界区里的循环未必更快。" },
      { type: "p", text: "另一条常被忽略的路径是先把数据复制到 native 自己的缓冲区，再在锁外慢慢算。它比 Critical 多一次拷贝，但把 GC 风险与计算时长解耦，适合图像、音频这类需要跨线程处理的数据。工程上更常见的选择是 Region 拷贝加对象池，而不是把大数组长期钉住；池化能复用内存，也让每次调用的临界区长度可预测。" },
    ],
    quiz: [
      {
        q: "GetPrimitiveArrayCritical 返回的指针在使用期间，JVM 保证什么？",
        options: [
          "数组可以被 GC 移动，指针自动更新",
          "数组不会被移动或回收，但 GC 可能被推迟",
          "指针指向一份会自动写回的副本",
          "可以随意调用其他 JNI 函数",
        ],
        answer: 1,
        explanation: "临界区的本质是钉住数组：地址稳定，代价是 GC 被推迟。它不承诺调用自由度，也不会自动写回修改。",
      },
      {
        q: "只读遍历完临界区后，ReleasePrimitiveArrayCritical 应该用哪个 mode？",
        options: [
          "0",
          "JNI_ABORT",
          "JNI_COMMIT",
          "任意 mode，行为完全相同",
        ],
        answer: 1,
        explanation: "只读时没有修改需要写回，JNI_ABORT 丢弃修改并释放，避免一次无谓的全量拷贝；0 会写回并释放。",
      },
    ],
    interview: [
      { q: "临界区里为什么连 GetArrayLength 都不能调？", a: "因为它也是 JNI 函数，可能触发 GC 或线程挂起，而当前线程正持有禁止 GC 的锁。规范只允许极少数不触碰 VM 状态的操作。正确顺序是进入前取长度、取指针、准备好 native 缓冲区，临界区内只保留纯内存读写。CheckJNI 会把这类调用报成 JNI critical lock held，release 版则可能直接死锁。" },
      { q: "临界区漏掉 Release 会发生什么？", a: "数组一直被钉住，GC 无法移动或回收它，随后分配逐步退化，最终 OOM 或 ANR；进程结束前可能整体卡死。嵌套获取会让释放顺序更难保证。用 RAII 把 Release 绑在析构上，并保证析构不抛异常，可以覆盖 return 与异常路径。若确实需要在临界区里失败，先记下错误，离开临界区后再处理。" },
    ],
  },
  {
    id: "jni-direct-buffer", trackId: "android", module: "构建与 JNI 边界",
    title: "DirectByteBuffer：地址、容量与生命周期",
    subtitle: "GetDirectBufferAddress 给你一个裸指针，也把生命周期责任交给了你。",
    difficulty: 3, minutes: 38,
    tags: ["JNI", "DirectByteBuffer", "GetDirectBufferAddress", "capacity", "生命周期"],
    objectives: [
      "区分 direct buffer 与 heap buffer 在 JNI 侧的访问差异",
      "用 capacity、offset 与对齐检查避免越界和未对齐访问",
      "解释 native 地址为何只在 Java 对象可达时有效",
    ],
    concepts: [
      { type: "p", text: "ByteBuffer.allocateDirect 在 Java 堆外分配一块内存，JNI 侧用 GetDirectBufferAddress 取地址、GetDirectBufferCapacity 取字节容量；allocate 出来的堆内 buffer 调这两个函数，地址返回 nullptr。这是零拷贝链路的第一道分叉：拿得到地址才有零拷贝，拿不到就只能复制。很多 UnsatisfiedLinkError 之外的诡异问题，起点都是没检查这个空指针。" },
      { type: "code", title: "native 侧读取 direct buffer", code:
        "extern \"C\" JNIEXPORT jboolean JNICALL\n" +
        "Java_com_example_Image_fillDirect(JNIEnv* env, jclass, jobject buffer) {\n" +
        "    auto* base = static_cast<std::uint8_t*>(\n" +
        "        env->GetDirectBufferAddress(buffer));\n" +
        "    const jlong capacity = env->GetDirectBufferCapacity(buffer);\n" +
        "    if (base == nullptr || capacity <= 0) return JNI_FALSE;\n" +
        "    for (jlong i = 0; i < capacity; ++i) {\n" +
        "        base[i] = static_cast<std::uint8_t>(i & 0xFF);\n" +
        "    }\n" +
        "    return JNI_TRUE;\n" +
        "}\n" },
      { type: "p", text: "capacity 是字节数，不是元素个数。要把地址当 int32_t* 用，先确认 capacity 是 4 的倍数、起始偏移满足对齐。JNI 不承诺超过 malloc 基本对齐的保证；buffer 内部的 position、slice 偏移都可能破坏对齐，reinterpret_cast 之前必须自己检查。未对齐的 32 位访问在 arm64 上通常能跑，但在开启对齐检查或使用 SIMD 时会直接崩，这类问题最难在桌面复现。" },
      { type: "h", text: "Java 侧的位置与 limit 不会传过来" },
      { type: "p", text: "GetDirectBufferAddress 返回整块内存的起点，GetDirectBufferCapacity 返回整块容量；Java 侧的 position、limit、slice 都不会反映到这两个值上。以为 Java 已经把 position 移到 16、native 就从 16 开始写，是最常见的差一错误。正确做法是把偏移作为参数显式传入，并在 native 侧重新做一次区间检查；接口里写清楚偏移的单位是字节而不是元素。" },
      { type: "callout", tone: "danger", title: "地址有效期不由你决定", text: "把 GetDirectBufferAddress 的结果存进全局变量、下一帧继续用，而 Java 侧已经换了 buffer 或对象被 GC 回收，就是 use-after-free。症状是偶发花屏、随机崩溃，堆栈完全指不到根因。要长期使用，必须持有全局引用并在释放时确认没有其他线程还在读写。" },
      { type: "p", text: "生命周期规则只有一条：native 还要用这块地址，就必须持有全局引用保证 Java 对象可达；用完后 DeleteGlobalRef，并确认没有其他线程还在访问。release 之后地址立即失效，不能靠「刚才还能读」判断。池化 buffer 时，谁负责 reset position、谁负责释放、失败时由谁归还，必须写成明确的所有权协议。" },
      { type: "code", title: "用全局引用保活", code:
        "class DirectRef {\n" +
        "public:\n" +
        "    DirectRef(JNIEnv* env, jobject buffer)\n" +
        "        : env_(env), ref_(env->NewGlobalRef(buffer)),\n" +
        "          base_(static_cast<std::uint8_t*>(\n" +
        "              env->GetDirectBufferAddress(buffer))),\n" +
        "          capacity_(env->GetDirectBufferCapacity(buffer)) {}\n" +
        "\n" +
        "    ~DirectRef() {\n" +
        "        if (ref_ != nullptr) env_->DeleteGlobalRef(ref_);\n" +
        "    }\n" +
        "\n" +
        "    std::uint8_t* base() const { return base_; }\n" +
        "    jlong capacity() const { return capacity_; }\n" +
        "\n" +
        "private:\n" +
        "    JNIEnv* env_;\n" +
        "    jobject ref_;\n" +
        "    std::uint8_t* base_;\n" +
        "    jlong capacity_;\n" +
        "};\n" },
      { type: "p", text: "字节序是第二个陷阱。ByteBuffer 默认 BIG_ENDIAN，而 arm64 与 x86_64 都是小端；把地址转成 int32_t* 直接读，得到的是字节反转的值。约定要么在 Java 侧 order(ByteOrder.nativeOrder())，要么 native 侧逐字节组装并显式指定端序；跨设备传输的数据还应固定为网络序，不能依赖本机序。把端序写进协议，比在两端各自猜要可靠得多。" },
      { type: "table", headers: ["场景", "API", "关键检查"],
        rows: [["只读小数据", "GetByteArrayRegion", "一次拷贝，边界检查"], ["大块图像或音频", "DirectByteBuffer 加地址", "capacity、stride、全局引用"], ["临时原地修改", "GetPrimitiveArrayCritical", "临界区规则与释放路径"]] },
      { type: "p", text: "allocateDirect 的成本不低：每次分配都要向系统要内存、注册 Cleaner，回收还依赖 GC，时机不确定。高频分配大 buffer 会把 native 内存推高，而 Java 堆看起来完全正常，最后在系统层面 OOM。工程做法是固定池化几个 buffer 按帧复用，并显式重置 position 与 limit；池子的容量上限要按最坏分辨率算，而不是按平均值算。" },
      { type: "p", text: "调试 direct buffer 问题时先确认三件事：地址是否为空（是不是 heap buffer）、capacity 与 Java 侧以为的是否一致、Java 对象在 native 使用期间是否可达。CheckJNI 能抓住一部分越界与悬空引用，但抓不到跨线程竞态；Perfetto 的 native memory 曲线可以判断池子到底有没有复用。若曲线持续上涨，通常不是 GC 慢，而是某条失败路径没有把 buffer 归还。" },
    ],
    exercise: {
      title: "DirectByteBuffer 访问守卫",
      brief: "浏览器沙箱里没有 JVM，这里用纯 C++ 模拟一张 direct buffer 登记表：创建时分配字节并生成确定性初始值，attach 模拟 GetDirectBufferAddress，release 模拟删除全局引用。所有读写都要先过存在性、存活、容量三层检查。",
      requirements: [
        "读取 q，随后 q 条操作：create name capacity、attach name、release name、read name offset count、write name offset value",
        "create 的初始字节为 (i * 11 + 5) % 256；重名输出 exists，容量非正输出 bad-capacity",
        "未创建输出 missing；已释放输出 dangling；越界输出 out-of-range；write 的值不在 0 到 255 输出 bad-value",
        "read 按两位小写十六进制输出，字节之间用空格分隔；write 成功输出 ok",
        "结束时输出 live 数量与 live 容量总和",
      ],
      starter:
        "#include <cstdint>\n" +
        "#include <cstdio>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "class DirectBufferTable {\n" +
        "public:\n" +
        "    void create(const std::string& name, int capacity) {\n" +
        "        // 补全：重名、非法容量、初始字节填充与输出\n" +
        "        (void)name;\n" +
        "        (void)capacity;\n" +
        "    }\n" +
        "\n" +
        "    void attach(const std::string& name) {\n" +
        "        // 补全：missing、dangling、address-ok\n" +
        "        (void)name;\n" +
        "    }\n" +
        "\n" +
        "    void release(const std::string& name) {\n" +
        "        // 补全：missing、already-released、released\n" +
        "        (void)name;\n" +
        "    }\n" +
        "\n" +
        "    void read(const std::string& name, int offset, int count) {\n" +
        "        // 补全：missing、dangling、out-of-range，成功时输出十六进制\n" +
        "        (void)name;\n" +
        "        (void)offset;\n" +
        "        (void)count;\n" +
        "    }\n" +
        "\n" +
        "    void write(const std::string& name, int offset, int value) {\n" +
        "        // 补全：先校验 live、值域与下标，再写入\n" +
        "        (void)name;\n" +
        "        (void)offset;\n" +
        "        (void)value;\n" +
        "    }\n" +
        "\n" +
        "    void finish() const {\n" +
        "        int live = 0;\n" +
        "        long long bytes = 0;\n" +
        "        for (const auto& entry : buffers_) {\n" +
        "            if (entry.second.live) {\n" +
        "                ++live;\n" +
        "                bytes += entry.second.capacity;\n" +
        "            }\n" +
        "        }\n" +
        "        std::cout << \"live: \" << live << \"\\n\";\n" +
        "        std::cout << \"bytes: \" << bytes << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    struct Buffer {\n" +
        "        int capacity = 0;\n" +
        "        bool live = false;\n" +
        "        std::vector<std::uint8_t> bytes;\n" +
        "    };\n" +
        "\n" +
        "    std::map<std::string, Buffer> buffers_;\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int q = 0;\n" +
        "    if (!(std::cin >> q)) return 0;\n" +
        "    DirectBufferTable table;\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        std::string op;\n" +
        "        std::cin >> op;\n" +
        "        if (op == \"create\") {\n" +
        "            std::string name;\n" +
        "            int capacity = 0;\n" +
        "            std::cin >> name >> capacity;\n" +
        "            table.create(name, capacity);\n" +
        "        } else if (op == \"attach\") {\n" +
        "            std::string name;\n" +
        "            std::cin >> name;\n" +
        "            table.attach(name);\n" +
        "        } else if (op == \"release\") {\n" +
        "            std::string name;\n" +
        "            std::cin >> name;\n" +
        "            table.release(name);\n" +
        "        } else if (op == \"read\") {\n" +
        "            std::string name;\n" +
        "            int offset = 0;\n" +
        "            int count = 0;\n" +
        "            std::cin >> name >> offset >> count;\n" +
        "            table.read(name, offset, count);\n" +
        "        } else if (op == \"write\") {\n" +
        "            std::string name;\n" +
        "            int offset = 0;\n" +
        "            int value = 0;\n" +
        "            std::cin >> name >> offset >> value;\n" +
        "            table.write(name, offset, value);\n" +
        "        }\n" +
        "    }\n" +
        "    table.finish();\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <cstdint>\n" +
        "#include <cstdio>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "class DirectBufferTable {\n" +
        "public:\n" +
        "    void create(const std::string& name, int capacity) {\n" +
        "        if (buffers_.count(name) != 0) {\n" +
        "            std::cout << \"create \" << name << \": exists\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        if (capacity <= 0) {\n" +
        "            std::cout << \"create \" << name << \": bad-capacity\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        Buffer buffer;\n" +
        "        buffer.capacity = capacity;\n" +
        "        buffer.live = true;\n" +
        "        buffer.bytes.resize(static_cast<std::size_t>(capacity));\n" +
        "        for (int i = 0; i < capacity; ++i) {\n" +
        "            buffer.bytes[static_cast<std::size_t>(i)] =\n" +
        "                static_cast<std::uint8_t>((i * 11 + 5) % 256);\n" +
        "        }\n" +
        "        buffers_[name] = buffer;\n" +
        "        std::cout << \"create \" << name << \": capacity \" << capacity << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void attach(const std::string& name) {\n" +
        "        Buffer* buffer = find(name, \"attach\");\n" +
        "        if (buffer == nullptr) return;\n" +
        "        if (!buffer->live) {\n" +
        "            std::cout << \"attach \" << name << \": dangling\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        std::cout << \"attach \" << name << \": address-ok\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void release(const std::string& name) {\n" +
        "        Buffer* buffer = find(name, \"release\");\n" +
        "        if (buffer == nullptr) return;\n" +
        "        if (!buffer->live) {\n" +
        "            std::cout << \"release \" << name << \": already-released\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        buffer->live = false;\n" +
        "        std::cout << \"release \" << name << \": released\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void read(const std::string& name, int offset, int count) {\n" +
        "        Buffer* buffer = find(name, \"read\");\n" +
        "        if (buffer == nullptr) return;\n" +
        "        if (!buffer->live) {\n" +
        "            std::cout << \"read \" << name << \": dangling\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        if (offset < 0 || count <= 0 || !inRange(*buffer, offset, count)) {\n" +
        "            std::cout << \"read \" << name << \": out-of-range\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        std::cout << \"read \" << name << \":\";\n" +
        "        for (int i = 0; i < count; ++i) {\n" +
        "            char text[4];\n" +
        "            std::snprintf(text, sizeof text, \"%02x\",\n" +
        "                          static_cast<unsigned>(buffer->bytes[static_cast<std::size_t>(offset + i)]));\n" +
        "            std::cout << ' ' << text;\n" +
        "        }\n" +
        "        std::cout << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void write(const std::string& name, int offset, int value) {\n" +
        "        Buffer* buffer = find(name, \"write\");\n" +
        "        if (buffer == nullptr) return;\n" +
        "        if (!buffer->live) {\n" +
        "            std::cout << \"write \" << name << \": dangling\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        if (value < 0 || value > 255) {\n" +
        "            std::cout << \"write \" << name << \": bad-value\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        if (offset < 0 || offset >= buffer->capacity) {\n" +
        "            std::cout << \"write \" << name << \": out-of-range\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        buffer->bytes[static_cast<std::size_t>(offset)] = static_cast<std::uint8_t>(value);\n" +
        "        std::cout << \"write \" << name << \": ok\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void finish() const {\n" +
        "        int live = 0;\n" +
        "        long long bytes = 0;\n" +
        "        for (const auto& entry : buffers_) {\n" +
        "            if (entry.second.live) {\n" +
        "                ++live;\n" +
        "                bytes += entry.second.capacity;\n" +
        "            }\n" +
        "        }\n" +
        "        std::cout << \"live: \" << live << \"\\n\";\n" +
        "        std::cout << \"bytes: \" << bytes << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    struct Buffer {\n" +
        "        int capacity = 0;\n" +
        "        bool live = false;\n" +
        "        std::vector<std::uint8_t> bytes;\n" +
        "    };\n" +
        "\n" +
        "    Buffer* find(const std::string& name, const char* action) {\n" +
        "        auto it = buffers_.find(name);\n" +
        "        if (it == buffers_.end()) {\n" +
        "            std::cout << action << ' ' << name << \": missing\\n\";\n" +
        "            return nullptr;\n" +
        "        }\n" +
        "        return &it->second;\n" +
        "    }\n" +
        "\n" +
        "    static bool inRange(const Buffer& buffer, int offset, int count) {\n" +
        "        return static_cast<long long>(offset) + count <= buffer.capacity;\n" +
        "    }\n" +
        "\n" +
        "    std::map<std::string, Buffer> buffers_;\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int q = 0;\n" +
        "    if (!(std::cin >> q)) return 0;\n" +
        "    DirectBufferTable table;\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        std::string op;\n" +
        "        std::cin >> op;\n" +
        "        if (op == \"create\") {\n" +
        "            std::string name;\n" +
        "            int capacity = 0;\n" +
        "            std::cin >> name >> capacity;\n" +
        "            table.create(name, capacity);\n" +
        "        } else if (op == \"attach\") {\n" +
        "            std::string name;\n" +
        "            std::cin >> name;\n" +
        "            table.attach(name);\n" +
        "        } else if (op == \"release\") {\n" +
        "            std::string name;\n" +
        "            std::cin >> name;\n" +
        "            table.release(name);\n" +
        "        } else if (op == \"read\") {\n" +
        "            std::string name;\n" +
        "            int offset = 0;\n" +
        "            int count = 0;\n" +
        "            std::cin >> name >> offset >> count;\n" +
        "            table.read(name, offset, count);\n" +
        "        } else if (op == \"write\") {\n" +
        "            std::string name;\n" +
        "            int offset = 0;\n" +
        "            int value = 0;\n" +
        "            std::cin >> name >> offset >> value;\n" +
        "            table.write(name, offset, value);\n" +
        "        }\n" +
        "    }\n" +
        "    table.finish();\n" +
        "    return 0;\n" +
        "}\n",
      hint: "用 std::map 保存 buffer，读之前先做 missing、dangling、range 三层检查；十六进制用 snprintf 逐字节格式化，避免 std::hex 污染后续的十进制输出。汇总时只统计 live 的容量。",
      success: "你现在能解释地址、容量、生命周期三件事为什么必须一起检查。下一节回到数组，看一次拷贝如何保证事务性。",
      tests: [
        {
          name: "基本读写",
          stdin: "6\ncreate frame 8\nattach frame\nread frame 0 4\nwrite frame 2 255\nread frame 0 4\nrelease frame\n",
          expected: "create frame: capacity 8\nattach frame: address-ok\nread frame: 05 10 1b 26\nwrite frame: ok\nread frame: 05 10 ff 26\nrelease frame: released\nlive: 0\nbytes: 0\n",
        },
        {
          name: "越界与非法值",
          stdin: "7\ncreate a 4\nread a 3 2\nread a 0 0\nwrite a 4 1\nwrite a 0 256\nwrite a 1 200\nread a 0 4\n",
          expected: "create a: capacity 4\nread a: out-of-range\nread a: out-of-range\nwrite a: out-of-range\nwrite a: bad-value\nwrite a: ok\nread a: 05 c8 1b 26\nlive: 1\nbytes: 4\n",
        },
        {
          name: "释放后的悬空访问",
          stdin: "6\ncreate b 2\nrelease b\nrelease b\nattach b\nread b 0 1\nwrite b 0 7\n",
          expected: "create b: capacity 2\nrelease b: released\nrelease b: already-released\nattach b: dangling\nread b: dangling\nwrite b: dangling\nlive: 0\nbytes: 0\n",
        },
        {
          name: "综合：多缓冲区、重名与汇总",
          stdin: "10\ncreate img 16\ncreate mask 4\nattach img\nwrite img 15 9\nread img 14 2\nrelease img\nattach img\nread mask 1 3\ncreate mask 8\ncreate tmp 0\n",
          expected: "create img: capacity 16\ncreate mask: capacity 4\nattach img: address-ok\nwrite img: ok\nread img: 9f 09\nrelease img: released\nattach img: dangling\nread mask: 10 1b 26\ncreate mask: exists\ncreate tmp: bad-capacity\nlive: 1\nbytes: 4\n",
        },
        {
          name: "综合：缺失、重名与增删汇总",
          stdin: "8\nread ghost 0 1\nrelease ghost\nattach ghost\ncreate buf 3\ncreate buf 4\nwrite buf 0 1\nwrite buf 2 128\nread buf 0 3\n",
          expected: "read ghost: missing\nrelease ghost: missing\nattach ghost: missing\ncreate buf: capacity 3\ncreate buf: exists\nwrite buf: ok\nwrite buf: ok\nread buf: 01 10 80\nlive: 1\nbytes: 3\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "面试追问：DirectByteBuffer 一定比 byte[] 快吗" },
      { type: "p", text: "不一定。小数据上，direct buffer 的分配与 Cleaner 开销、跨语言调用开销会盖过省下的拷贝；堆内数组配合 GetByteArrayRegion 往往更简单也更快。数据大到 memcpy 成为瓶颈、又要交给 native 长期处理时，direct buffer 才显出价值。判断依旧靠测量：分别测拷贝耗时、分配耗时、GC 次数，而不是凭「零拷贝」三个字。另一个变量是访问模式：native 侧顺序扫描大 buffer 时，省下的拷贝很值；只读写几十个字节时，池化与生命周期管理反而更贵。" },
      { type: "p", text: "真正的零拷贝链路要求生产者和消费者看到同一块内存，并且对 stride、像素格式、端序、生命周期有完全一致的约定。任何一环多一次复制，收益就打折；任何一环提前释放，就是花屏或崩溃。上线前用 Perfetto 看内存带宽与 native 内存曲线，比在代码里数 memcpy 更可靠。" },
    ],
    quiz: [
      {
        q: "对一个用 allocate 创建的普通 ByteBuffer 调 GetDirectBufferAddress，返回什么？",
        options: [
          "Java 堆内数组的地址",
          "一份自动同步的副本",
          "nullptr",
          "直接抛出异常",
        ],
        answer: 2,
        explanation: "只有 direct buffer 才有稳定的堆外地址；堆内 buffer 没有可交给 native 的地址，函数返回空指针，调用方必须判空后改用数组接口。",
      },
      {
        q: "Java 侧执行 buffer.position(16) 后调用 native，GetDirectBufferAddress 指向哪里？",
        options: [
          "整块内存偏移 16 字节处",
          "整块内存的起点，position 不会传过来",
          "buffer 的末尾",
          "由 JNI 自动按 position 换算",
        ],
        answer: 1,
        explanation: "JNI 只给整块内存的起点与总容量，position、limit、slice 都属于 Java 侧状态，必须作为参数显式传入并在 native 侧重做边界检查。",
      },
    ],
    interview: [
      { q: "为什么不能缓存 GetDirectBufferAddress 的返回值？", a: "地址属于 Java 对象，对象被 GC 回收后地址立即失效；即使没回收，Java 侧换 buffer 或 slice 也会让旧地址指向错误数据。要长期使用必须 NewGlobalRef 保活，并约定释放时机；更稳妥的是把偏移和长度作为参数传入，每次调用重新取地址并做边界检查。缓存地址最常见的后果是偶发花屏，且崩溃点与真正的错误点相隔很远。" },
      { q: "如何安全地把 direct buffer 地址当 int32_t* 使用？", a: "先确认 capacity 足够且是 4 的倍数，再检查起始地址的对齐；不确定时用 memcpy 组装出整数，或用 std::align 找对齐位置。端序不能假设：要么 Java 侧设为 nativeOrder，要么 native 侧显式按小端或大端组装。跨线程还要保证 Java 对象在使用期间可达，并把访问范围限制在 capacity 内。" },
    ],
  },
  {
    id: "jni-array-copy", trackId: "android", module: "构建与 JNI 边界",
    title: "数组拷贝：Get/SetArrayRegion 的事务语义",
    subtitle: "拷贝不是同步；一次失败的 Region 调用不应该留下半份数据。",
    difficulty: 3, minutes: 36,
    tags: ["JNI", "GetIntArrayRegion", "SetIntArrayRegion", "拷贝", "事务"],
    objectives: [
      "说清 GetArrayRegion 与 SetArrayRegion 之间数据并不自动同步",
      "用一次 get、本地修改、显式 commit 的流程保证可见性",
      "解释越界失败为何必须保持数组原样",
    ],
    concepts: [
      { type: "p", text: "Java 数组在 native 侧是 jintArray 句柄，不能直接下标访问。最稳妥的方式是 GetIntArrayRegion 与 SetIntArrayRegion：前者把一段区间拷贝到 native 缓冲区，后者把缓冲区写回数组。拷贝发生在调用的那一刻，之后两边各自独立；理解这一点，才能解释为什么改了本地缓冲区数组却没变。" },
      { type: "code", title: "一次读取、一次写回", code:
        "extern \"C\" JNIEXPORT jint JNICALL\n" +
        "Java_com_example_Stats_sumWindow(JNIEnv* env, jclass, jintArray data,\n" +
        "                                 jint offset, jint count) {\n" +
        "    if (offset < 0 || count <= 0) return 0;\n" +
        "    std::vector<jint> buffer(static_cast<std::size_t>(count));\n" +
        "    env->GetIntArrayRegion(data, offset, count, buffer.data());\n" +
        "    if (env->ExceptionCheck()) return 0;   // 越界会挂起 AIOOBE\n" +
        "    std::int64_t sum = 0;\n" +
        "    for (jint value : buffer) sum += value;\n" +
        "    return static_cast<jint>(sum);\n" +
        "}\n" },
      { type: "p", text: "拷贝回来之后，修改只发生在 native 缓冲区里；不调用 SetIntArrayRegion，Java 侧永远看不到。反过来，Set 会立刻覆盖目标区间，Java 侧下一行代码就能读到。这个显式提交的语义既是安全边界，也是最容易忘的一步：函数返回前少一次 Set，所有计算都白做，而且没有任何报错。" },
      { type: "h", text: "越界必须整体失败" },
      { type: "p", text: "SetIntArrayRegion 在区间越界时会挂起 ArrayIndexOutOfBoundsException，并且不写入任何元素。自己实现批量写回时也要保持同样的原子性：先把 offset、count、length 转成 64 位统一验证，再开始写；不要边写边检查，否则数组会留下半份新数据，调用方拿到的状态无法解释。越界检查在所有平台都要做，不能依赖 JVM 帮你兜底。" },
      { type: "code", title: "先验证，再提交", code:
        "const jsize length = env->GetArrayLength(data);\n" +
        "const long long end = static_cast<long long>(offset) + count;\n" +
        "if (offset < 0 || count < 0 || end > length) {\n" +
        "    jclass error = env->FindClass(\"java/lang/ArrayIndexOutOfBoundsException\");\n" +
        "    if (error != nullptr) {\n" +
        "        env->ThrowNew(error, \"region out of range\");\n" +
        "    }\n" +
        "    return;\n" +
        "}\n" +
        "env->SetIntArrayRegion(data, offset, count, buffer.data());\n" },
      { type: "p", text: "另一条路是 GetIntArrayElements：返回整块数组的指针，可能钉住也可能拷贝，isCopy 告诉你属于哪种；修改后必须 ReleaseIntArrayElements，mode 为 0 时写回并释放，JNI_ABORT 丢弃修改，JNI_COMMIT 写回但保留。忘记 Release 会泄漏，CheckJNI 下直接报错。Elements 适合整块原地修改，不适合只需要一小段区间的场景。" },
      { type: "code", title: "Elements 与 release mode", code:
        "jboolean is_copy = JNI_FALSE;\n" +
        "jint* values = env->GetIntArrayElements(array, &is_copy);\n" +
        "if (values == nullptr) return;\n" +
        "const jsize n = env->GetArrayLength(array);\n" +
        "for (jsize i = 0; i < n; ++i) values[i] *= 2;\n" +
        "env->ReleaseIntArrayElements(array, values, 0);  // 写回并释放\n" +
        "// 只读遍历可改用 JNI_ABORT，避免无谓写回\n" },
      { type: "callout", tone: "warn", title: "三种最常见的拷贝错误", text: "改了缓冲区忘了 Set；Set 的长度用了 capacity 而不是实际读取的 count；jsize 与 std::size_t 混用导致负数变成巨大值。每一项都能让越界检查失效，而且都不会在编译期报错。" },
      { type: "table", headers: ["API", "拷贝范围", "写回时机", "适用场景"],
        rows: [["Get/SetArrayRegion", "指定区间", "显式 Set", "小数据、局部区间"], ["Get/ReleaseArrayElements", "整个数组", "Release 时", "原地修改、短时间"], ["GetPrimitiveArrayCritical", "零拷贝", "Release 时", "纯计算、极短临界区"]] },
      { type: "p", text: "成本模型：Region 是一次 memcpy，随字节数线性增长；JNI 调用本身有固定开销，所以逐元素调用 GetIntArrayRegion 是最差的写法，应该一次取一段。数据大到 memcpy 显著时，再考虑 Elements 或 Critical，但要同时接受 GC 与生命周期的约束。批量大小可以按缓存行与调用开销一起估，通常几 KB 一段就能摊薄固定成本。" },
      { type: "p", text: "类型要对齐：int 数组用 GetIntArrayRegion，byte 数组用 GetByteArrayRegion，不要拿 int 的接口去读 byte 数组再 reinterpret_cast。jsize 是有符号 32 位，offset + count 先转 64 位再比较，避免溢出绕过检查。混合类型的数据最好先统一成字节缓冲区，再按协议解析，而不是让 JNI 接口替你猜布局。" },
    ],
    exercise: {
      title: "数组 Region 事务",
      brief: "浏览器沙箱里没有 JVM，这里用纯 C++ 模拟一次 get、本地修改、显式提交的流程：get 从数组拷贝一段到 staging，poke 只改 staging，commit 才写回，discard 等于 JNI_ABORT。取值与输出全部确定。",
      requirements: [
        "先读 n 与 n 个整数作为 Java 数组，再读 q 与 q 条操作",
        "支持 get offset count、poke index value、commit、discard、dump",
        "get 越界输出 out-of-range 并保留上一次 staging；poke 无 staging 输出 no-staging，越界输出 out-of-range",
        "commit 把 staging 写回 get 时的区间并输出 ok；discard 丢弃 staging 并输出 ok",
        "结束时输出最终数组与 staging 状态（none 或当前值）",
      ],
      starter:
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "class ArrayRegionTx {\n" +
        "public:\n" +
        "    explicit ArrayRegionTx(std::vector<int> data) : array_(std::move(data)) {}\n" +
        "\n" +
        "    void get(int offset, int count) {\n" +
        "        // 补全：越界时保留旧 staging，成功时拷贝区间并输出\n" +
        "        (void)offset;\n" +
        "        (void)count;\n" +
        "    }\n" +
        "\n" +
        "    void poke(int index, int value) {\n" +
        "        // 补全：无 staging、越界、正常修改\n" +
        "        (void)index;\n" +
        "        (void)value;\n" +
        "    }\n" +
        "\n" +
        "    void commit() {\n" +
        "        // 补全：把 staging 写回 get 时的区间\n" +
        "        (void)stagingOffset_;\n" +
        "    }\n" +
        "\n" +
        "    void discard() {\n" +
        "        // 补全：丢弃 staging\n" +
        "        (void)staging_;\n" +
        "    }\n" +
        "\n" +
        "    void dump() const { printArray(); }\n" +
        "\n" +
        "    void finish() const {\n" +
        "        printArray();\n" +
        "        std::cout << \"staging:\";\n" +
        "        if (!hasStaging_) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        for (int value : staging_) std::cout << ' ' << value;\n" +
        "        std::cout << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    void printArray() const {\n" +
        "        std::cout << \"array:\";\n" +
        "        for (int value : array_) std::cout << ' ' << value;\n" +
        "        std::cout << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    std::vector<int> array_;\n" +
        "    std::vector<int> staging_;\n" +
        "    int stagingOffset_ = 0;\n" +
        "    bool hasStaging_ = false;\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int n = 0;\n" +
        "    if (!(std::cin >> n)) return 0;\n" +
        "    std::vector<int> data(static_cast<std::size_t>(n));\n" +
        "    for (int& value : data) std::cin >> value;\n" +
        "    int q = 0;\n" +
        "    std::cin >> q;\n" +
        "    ArrayRegionTx tx(std::move(data));\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        std::string op;\n" +
        "        std::cin >> op;\n" +
        "        if (op == \"get\") {\n" +
        "            int offset = 0;\n" +
        "            int count = 0;\n" +
        "            std::cin >> offset >> count;\n" +
        "            tx.get(offset, count);\n" +
        "        } else if (op == \"poke\") {\n" +
        "            int index = 0;\n" +
        "            int value = 0;\n" +
        "            std::cin >> index >> value;\n" +
        "            tx.poke(index, value);\n" +
        "        } else if (op == \"commit\") {\n" +
        "            tx.commit();\n" +
        "        } else if (op == \"discard\") {\n" +
        "            tx.discard();\n" +
        "        } else if (op == \"dump\") {\n" +
        "            tx.dump();\n" +
        "        }\n" +
        "    }\n" +
        "    tx.finish();\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "class ArrayRegionTx {\n" +
        "public:\n" +
        "    explicit ArrayRegionTx(std::vector<int> data) : array_(std::move(data)) {}\n" +
        "\n" +
        "    void get(int offset, int count) {\n" +
        "        const long long end = static_cast<long long>(offset) + count;\n" +
        "        if (offset < 0 || count <= 0 ||\n" +
        "            end > static_cast<long long>(array_.size())) {\n" +
        "            std::cout << \"get: out-of-range\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        staging_.assign(array_.begin() + offset, array_.begin() + offset + count);\n" +
        "        stagingOffset_ = offset;\n" +
        "        hasStaging_ = true;\n" +
        "        std::cout << \"get:\";\n" +
        "        for (int value : staging_) std::cout << ' ' << value;\n" +
        "        std::cout << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void poke(int index, int value) {\n" +
        "        if (!hasStaging_) {\n" +
        "            std::cout << \"poke: no-staging\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        if (index < 0 || index >= static_cast<int>(staging_.size())) {\n" +
        "            std::cout << \"poke: out-of-range\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        staging_[static_cast<std::size_t>(index)] = value;\n" +
        "        std::cout << \"poke: \" << index << '=' << value << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void commit() {\n" +
        "        if (!hasStaging_) {\n" +
        "            std::cout << \"commit: no-staging\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        for (std::size_t i = 0; i < staging_.size(); ++i) {\n" +
        "            array_[static_cast<std::size_t>(stagingOffset_) + i] = staging_[i];\n" +
        "        }\n" +
        "        std::cout << \"commit: ok\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void discard() {\n" +
        "        if (!hasStaging_) {\n" +
        "            std::cout << \"discard: no-staging\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        hasStaging_ = false;\n" +
        "        staging_.clear();\n" +
        "        std::cout << \"discard: ok\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void dump() const { printArray(); }\n" +
        "\n" +
        "    void finish() const {\n" +
        "        printArray();\n" +
        "        std::cout << \"staging:\";\n" +
        "        if (!hasStaging_) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        for (int value : staging_) std::cout << ' ' << value;\n" +
        "        std::cout << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    void printArray() const {\n" +
        "        std::cout << \"array:\";\n" +
        "        for (int value : array_) std::cout << ' ' << value;\n" +
        "        std::cout << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    std::vector<int> array_;\n" +
        "    std::vector<int> staging_;\n" +
        "    int stagingOffset_ = 0;\n" +
        "    bool hasStaging_ = false;\n" +
        "};\n" +
        "\n" +
        "int main() {\n" +
        "    int n = 0;\n" +
        "    if (!(std::cin >> n)) return 0;\n" +
        "    std::vector<int> data(static_cast<std::size_t>(n));\n" +
        "    for (int& value : data) std::cin >> value;\n" +
        "    int q = 0;\n" +
        "    std::cin >> q;\n" +
        "    ArrayRegionTx tx(std::move(data));\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        std::string op;\n" +
        "        std::cin >> op;\n" +
        "        if (op == \"get\") {\n" +
        "            int offset = 0;\n" +
        "            int count = 0;\n" +
        "            std::cin >> offset >> count;\n" +
        "            tx.get(offset, count);\n" +
        "        } else if (op == \"poke\") {\n" +
        "            int index = 0;\n" +
        "            int value = 0;\n" +
        "            std::cin >> index >> value;\n" +
        "            tx.poke(index, value);\n" +
        "        } else if (op == \"commit\") {\n" +
        "            tx.commit();\n" +
        "        } else if (op == \"discard\") {\n" +
        "            tx.discard();\n" +
        "        } else if (op == \"dump\") {\n" +
        "            tx.dump();\n" +
        "        }\n" +
        "    }\n" +
        "    tx.finish();\n" +
        "    return 0;\n" +
        "}\n",
      hint: "get 失败时不要清空 staging_，这是保持旧快照的关键；commit 只写回当前 staging 的长度；discard 只清 hasStaging_。打印数组和 staging 共用一个输出函数。",
      success: "到这里，数组、DirectByteBuffer 与临界区三条路径都走完了。真正的工程判断不是选最快的 API，而是选你能解释清楚失败模式的那一个。",
      tests: [
        {
          name: "读取、修改与写回",
          stdin: "5\n1 2 3 4 5\n4\nget 1 3\npoke 0 20\ncommit\ndump\n",
          expected: "get: 2 3 4\npoke: 0=20\ncommit: ok\narray: 1 20 3 4 5\narray: 1 20 3 4 5\nstaging: 20 3 4\n",
        },
        {
          name: "丢弃修改不写回",
          stdin: "5\n1 2 3 4 5\n4\nget 0 5\npoke 4 99\ndiscard\ndump\n",
          expected: "get: 1 2 3 4 5\npoke: 4=99\ndiscard: ok\narray: 1 2 3 4 5\narray: 1 2 3 4 5\nstaging: none\n",
        },
        {
          name: "失败的 get 保留旧 staging",
          stdin: "5\n1 2 3 4 5\n5\nget 0 2\nget 4 2\npoke 1 7\ncommit\ndump\n",
          expected: "get: 1 2\nget: out-of-range\npoke: 1=7\ncommit: ok\narray: 1 7 3 4 5\narray: 1 7 3 4 5\nstaging: 1 7\n",
        },
        {
          name: "综合：两次区间、越界 poke 与重复提交",
          stdin: "4\n10 20 30 40\n8\nget 1 3\npoke -1 5\npoke 2 99\ncommit\nget 0 2\npoke 0 -5\ncommit\ndump\n",
          expected: "get: 20 30 40\npoke: out-of-range\npoke: 2=99\ncommit: ok\nget: 10 20\npoke: 0=-5\ncommit: ok\narray: -5 20 30 99\narray: -5 20 30 99\nstaging: -5 20\n",
        },
        {
          name: "综合：空 staging、重复提交与丢弃",
          stdin: "3\n7 8 9\n11\npoke 0 1\ncommit\ndiscard\nget 0 3\npoke 0 70\ncommit\nget 1 1\npoke 0 80\ncommit\ncommit\ndiscard\n",
          expected: "poke: no-staging\ncommit: no-staging\ndiscard: no-staging\nget: 7 8 9\npoke: 0=70\ncommit: ok\nget: 8\npoke: 0=80\ncommit: ok\ncommit: ok\ndiscard: ok\narray: 70 80 9\nstaging: none\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "面试追问：为什么 Region 接口更适合封装成事务" },
      { type: "p", text: "Region 把读和写拆成两个独立调用，天然适合 get-modify-set 的事务结构：读取时验证一次边界，本地修改，提交时再验证一次；任何一步失败都可以选择不提交，Java 侧看到的仍是旧值。相比之下，Elements 返回的是整块指针，中途失败时已经有一部分元素被改过，调用方很难回滚。事务语义不是 API 强加的，而是调用方用两次验证与一次提交设计出来的。" },
      { type: "p", text: "如果把这段逻辑封装成 C++ 类，构造时 get、显式 commit 或 abort，就能把忘记写回变成接口问题而不是记忆问题。注意析构里不要做可能失败的提交，也不要在析构里抛异常；把提交做成显式的 finish，成功后才让状态失效。这也是为什么很多 native 库把批量写回设计成一个明确的 commit 调用，而不是隐式发生在析构里。" },
    ],
    quiz: [
      {
        q: "调用 GetIntArrayRegion 之后修改本地缓冲区，Java 数组什么时候改变？",
        options: [
          "立即改变",
          "调用 SetIntArrayRegion 时",
          "下一次 GC 时",
          "native 方法返回时自动写回",
        ],
        answer: 1,
        explanation: "Get 只是拷贝，native 缓冲区与 Java 数组彼此独立；只有 Set 才把数据写回数组，返回时不会自动同步。",
      },
      {
        q: "SetIntArrayRegion 的区间越界会发生什么？",
        options: [
          "只写入能写的部分",
          "静默截断到数组末尾",
          "挂起 AIOOBE 且不写入任何元素",
          "直接 abort 进程",
        ],
        answer: 2,
        explanation: "越界会挂起 ArrayIndexOutOfBoundsException，并且不产生部分写入；自己实现批量写回时也应先验证再一次性提交，保持同样的原子性。",
      },
    ],
    interview: [
      { q: "Get/SetArrayRegion 与 Get/ReleaseArrayElements 怎么选？", a: "只需要一段区间、希望语义简单时用 Region：一次拷贝、边界清晰、不触碰 GC。需要原地修改整个数组、且调用很短时用 Elements，注意 isCopy 与 release mode。数据很大且只做纯计算时再考虑 Critical，但要接受临界区禁令。默认从 Region 开始，测量确认拷贝是瓶颈后再换，不要一上来就追求零拷贝。" },
      { q: "为什么批量写回要先验证再写？", a: "为了保持原子性。SetIntArrayRegion 越界时不会写入任何元素；自己实现时若边写边检查，失败后数组会处于半新半旧的状态，调用方无法判断哪些数据可信。先把 offset、count、length 转成 64 位统一验证，再一次性提交，失败就完全不写，调用方可以安全重试。" },
    ],
  },
];
