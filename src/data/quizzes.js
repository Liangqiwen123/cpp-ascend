export const QUIZZES = {
  "hello-cpp": [
    {
      q: "同一个非 inline 函数在两个 .cpp 中都有定义，最可能在哪个阶段报错？",
      options: ["预处理", "编译", "链接", "运行"],
      answer: 2,
      explanation: "各自编译都能通过，链接器合并目标文件时发现同一符号有多个强定义，报 multiple definition。",
    },
    {
      q: "关于 main 函数的返回值，哪项正确？",
      options: ["只能返回 0", "返回值会作为进程退出码", "返回值会被忽略", "必须用 exit(0) 替代"],
      answer: 1,
      explanation: "main 的返回值作为进程退出状态；0 表示成功，非零通常表示失败。",
    },
  ],
  types: [
    {
      q: "const int x = 1; auto y = x; 中 y 的类型是什么？",
      options: ["const int", "int", "int&", "const int&"],
      answer: 1,
      explanation: "auto 默认按值推导并丢弃顶层 const；需要保留时写 const auto。",
    },
    {
      q: "空 vector 上执行 v.size() - 1 会怎样？",
      options: ["得到 -1", "得到 0", "得到巨大无符号数", "编译错误"],
      answer: 2,
      explanation: "size() 返回无符号类型，0 - 1 会回绕成一个很大的数，循环条件可能因此成立。",
    },
  ],
  "control-flow": [
    {
      q: "范围 for 循环中调用 v.push_back 最可能造成什么问题？",
      options: ["自动扩容并安全遍历", "迭代器失效，行为未定义", "只影响最后一次循环", "编译器自动加锁"],
      answer: 1,
      explanation: "push_back 可能重新分配 vector 内存，使当前迭代器失效，继续使用是未定义行为。",
    },
    {
      q: "switch 的某个 case 末尾没有 break，会发生什么？",
      options: ["编译错误", "自动跳出", "继续执行下一个 case", "未定义行为"],
      answer: 2,
      explanation: "case 只是标签，没有 break 会贯穿到后续分支；有意贯穿应标注 [[fallthrough]]。",
    },
  ],
  functions: [
    {
      q: "void f(const std::string& s) 相比 void f(std::string s) 的主要优势是？",
      options: ["可以修改 s", "避免拷贝且表达只读", "支持重载", "自动延长生命周期"],
      answer: 1,
      explanation: "const 引用避免复制大对象，同时承诺函数内部不修改它。",
    },
    {
      q: "默认参数通常应该写在哪里？",
      options: ["函数定义处", "函数声明处", "调用处", "任意位置都只能写一次"],
      answer: 1,
      explanation: "默认参数在调用点可见的声明中指定，通常放头文件；定义处不要重复。",
    },
  ],
  pointers: [
    {
      q: "const int* p 表示什么？",
      options: ["p 不能改指向", "*p 不能改", "两者都不能改", "两者都能改"],
      answer: 1,
      explanation: "从右往左读：p 是指向 const int 的指针，可以通过 p 改指向，但不能通过 p 修改值。",
    },
    {
      q: "数组作为函数参数传入时通常会怎样？",
      options: ["完整复制数组", "退化为指向首元素的指针", "自动变成 vector", "保留长度信息"],
      answer: 1,
      explanation: "数组参数会退化为指针，长度信息丢失；应额外传长度或使用 std::span。",
    },
  ],
  containers: [
    {
      q: "保存了 vector 元素的指针后执行 push_back 导致扩容，指针会怎样？",
      options: ["自动更新", "仍然有效", "悬垂", "变成空指针"],
      answer: 2,
      explanation: "扩容会重新分配存储，旧地址失效，原指针悬垂。",
    },
    {
      q: "reserve(100) 对空 vector 的直接效果是？",
      options: ["size 变为 100", "capacity 至少 100，size 仍为 0", "插入 100 个 0", "清空元素"],
      answer: 1,
      explanation: "reserve 只预留容量，不构造元素；resize 才会改变 size。",
    },
  ],
  raii: [
    {
      q: "Rule of Zero 的核心思想是？",
      options: ["禁止写析构函数", "把资源交给标准库类型，让编译器生成特殊成员", "必须写五个特殊成员", "所有类都禁止拷贝"],
      answer: 1,
      explanation: "让 vector、string、智能指针管理资源，业务类通常不需要自定义析构/拷贝/移动。",
    },
    {
      q: "通过基类指针 delete 派生类对象时，基类析构函数应该？",
      options: ["是虚函数", "是 static", "是 inline", "不需要"],
      answer: 0,
      explanation: "否则派生类析构不会执行，资源泄漏；多态基类应提供 virtual 析构。",
    },
  ],
  "smart-pointers": [
    {
      q: "unique_ptr 的所有权语义是？",
      options: ["可随意拷贝", "独占，只能移动", "共享引用计数", "不负责释放"],
      answer: 1,
      explanation: "unique_ptr 禁止拷贝，允许移动，表达独占所有权。",
    },
    {
      q: "父子节点互相持有 shared_ptr 最可能导致？",
      options: ["编译错误", "循环引用，引用计数无法归零", "自动释放", "数据竞争"],
      answer: 1,
      explanation: "双向 shared_ptr 形成环，谁都不会先释放；其中一个方向应改为 weak_ptr。",
    },
  ],
  "move-semantics": [
    {
      q: "std::move(x) 本身做了什么？",
      options: ["立即移动 x 的资源", "把表达式转换为右值引用", "释放 x", "复制 x"],
      answer: 1,
      explanation: "std::move 只是类型转换；真正的资源转移由随后调用的移动构造/赋值完成。",
    },
    {
      q: "标准对被移动对象的状态保证是？",
      options: ["一定为空", "一定等于默认构造", "有效但未指定", "立即销毁"],
      answer: 2,
      explanation: "被移动对象仍然有效、可析构、可重新赋值，但具体值未指定。",
    },
  ],
  templates: [
    {
      q: "模板函数的定义通常放在头文件，原因是？",
      options: ["头文件更快", "编译器需要在调用点看到定义才能实例化", "避免链接错误", "模板不能放 .cpp"],
      answer: 1,
      explanation: "模板按使用类型实例化，编译调用方时必须看到完整定义。",
    },
    {
      q: "C++20 concepts 的主要作用是？",
      options: ["替代所有模板", "在模板参数上表达编译期约束", "运行时类型检查", "自动生成测试"],
      answer: 1,
      explanation: "concepts 让约束显式化，错误更早、更易读，也支持重载选择。",
    },
  ],
  algorithms: [
    {
      q: "std::remove_if 会做什么？",
      options: ["真正删除元素", "重排元素并返回新逻辑结尾", "释放内存", "排序"],
      answer: 1,
      explanation: "remove_if 只把保留元素前移，不改变容器大小；通常配合 erase 使用。",
    },
    {
      q: "std::lower_bound 对输入范围的要求是？",
      options: ["已排序", "长度为偶数", "元素可哈希", "随机访问即可"],
      answer: 0,
      explanation: "lower_bound 依赖有序性做二分查找，否则结果未定义。",
    },
  ],
  concurrency: [
    {
      q: "多个线程同时对同一普通 int 做读写在 C++ 中属于？",
      options: ["安全的", "数据竞争，未定义行为", "自动加锁", "只影响性能"],
      answer: 1,
      explanation: "没有同步的并发读写构成数据竞争，标准规定为未定义行为。",
    },
    {
      q: "condition_variable::wait 为什么通常要带谓词？",
      options: ["提高性能", "处理虚假唤醒", "避免死锁", "自动解锁"],
      answer: 1,
      explanation: "条件变量可能虚假唤醒，必须循环检查条件；带谓词的 wait 会替你完成。",
    },
  ],
  "cache-layout": [
    {
      q: "顺序扫描数组通常比随机访问快，主要因为？",
      options: ["编译器更聪明", "缓存行与硬件预取", "数组元素更小", "没有边界检查"],
      answer: 1,
      explanation: "连续访问会利用缓存行和预取，随机访问更容易每次都等待主存。",
    },
    {
      q: "只更新大量粒子的 x 字段时，哪种布局通常更缓存友好？",
      options: ["AoS（结构体数组）", "SoA（数组结构体）", "链表", "哈希表"],
      answer: 1,
      explanation: "SoA 把 x 连续存放，只读取需要的字段，缓存利用率更高。",
    },
  ],
  simd: [
    {
      q: "SIMD 内核处理不足一个向量宽度的尾部时应该？",
      options: ["忽略尾部", "越界读取补齐", "用标量循环兜底", "直接返回"],
      answer: 2,
      explanation: "尾部必须用标量路径或其他安全方式处理，越界读取是未定义行为。",
    },
    {
      q: "int8 点积为什么通常提升到 int16/int32 累加？",
      options: ["为了更慢", "避免乘法与累加溢出", "为了使用浮点", "编译器要求"],
      answer: 1,
      explanation: "两个 int8 相乘最大 16384，累加很容易超过 int8/int16 范围。",
    },
  ],
  "ndk-cmake": [
    {
      q: "JNI 导出函数为什么通常需要 extern \"C\"？",
      options: ["提高性能", "避免 C++ name mangling，保持稳定符号名", "允许异常穿越", "自动管理内存"],
      answer: 1,
      explanation: "JNI 通过固定符号名查找函数，C++ 重载会改写符号名，必须用 extern \"C\" 抑制。",
    },
    {
      q: "Android 15+ 的 16 KB page size 主要影响？",
      options: ["Java 语法", "native .so 的段对齐与加载兼容性", "C++ 模板", "Gradle 主题"],
      answer: 1,
      explanation: "使用 16 KB 页的设备要求 native 库满足相应对齐/打包规则，否则可能无法加载。",
    },
  ],
  "jni-signature": [
    {
      q: "Java 类型 String[] 的 JNI 描述符是？",
      options: ["Ljava/lang/String;", "[Ljava/lang/String;", "[[Ljava/lang/String;", "Ljava/lang/String[];"],
      answer: 1,
      explanation: "数组加一个 [，对象类型是 Ljava/lang/String;，组合为 [Ljava/lang/String;。",
    },
    {
      q: "在 JNI 大循环中反复创建局部引用而不释放，可能？",
      options: ["自动扩容", "局部引用表溢出", "触发 GC 自动清理", "编译失败"],
      answer: 1,
      explanation: "局部引用在当前 native 调用结束前默认不会释放，循环中应 DeleteLocalRef 或使用 LocalFrame。",
    },
  ],
  "jni-lifecycle": [
    {
      q: "后台线程首次调用 JNI 前通常需要？",
      options: ["new JNIEnv", "AttachCurrentThread 获取 JNIEnv", "DeleteGlobalRef", "创建新的 JavaVM"],
      answer: 1,
      explanation: "JNIEnv 是线程相关的，后台线程必须 attach 到 JavaVM，结束时 detach。",
    },
    {
      q: "为什么不能依赖 Java finalizer 及时释放 native 资源？",
      options: ["finalizer 不存在", "触发时机不确定，可能长期不执行", "finalizer 只能释放 Java 内存", "会编译失败"],
      answer: 1,
      explanation: "GC 与 finalizer 时机不可预测，native 资源应通过显式 close/destroy 或 Cleaner 管理。",
    },
  ],
  "neon-quant": [
    {
      q: "非对称量化反量化的正确公式是？",
      options: ["q * scale", "(q + zero_point) * scale", "(q - zero_point) * scale", "q / scale"],
      answer: 2,
      explanation: "量化时加了 zero_point，反量化必须减回去再乘 scale。",
    },
    {
      q: "权重常用 per-channel 量化的主要原因是？",
      options: ["减少文件数量", "不同输出通道动态范围差异大", "提高 int8 上限", "避免使用 scale"],
      answer: 1,
      explanation: "每个通道独立 scale 能减少离群通道对其他通道分辨率的拖累。",
    },
  ],
  "tensor-layout": [
    {
      q: "NHWC 布局中，最内层（变化最快）的维度是？",
      options: ["N", "H", "W", "C"],
      answer: 3,
      explanation: "NHWC 的内存顺序是 N→H→W→C，C 连续。",
    },
    {
      q: "广播一个维度时，常用的 stride 技巧是？",
      options: ["把 stride 设为 0", "把 shape 设为 0", "复制数据", "把 dtype 改为 int8"],
      answer: 0,
      explanation: "stride 0 表示沿该维索引变化不移动地址，从而复用同一份数据。",
    },
  ],
  gemm: [
    {
      q: "i-k-j 循环顺序相比 i-j-k 的主要优势是？",
      options: ["减少乘法次数", "让 B 和 C 更接近顺序访问", "自动多线程", "避免浮点误差"],
      answer: 1,
      explanation: "固定 A[i][k] 后连续扫描 B 的一行和 C 的一行，缓存局部性更好。",
    },
    {
      q: "GEMM 分块的主要目的是？",
      options: ["减少输出精度", "让工作集留在缓存并提高数据复用", "避免使用寄存器", "替代线程"],
      answer: 1,
      explanation: "分块把大矩阵切成适合缓存的 tile，减少重复从主存加载。",
    },
  ],
  quantization: [
    {
      q: "对称量化时 max_abs = 0 会导致什么问题？",
      options: ["scale 为 0，后续除零", "自动变成 uint8", "精度更高", "没有任何影响"],
      answer: 0,
      explanation: "scale = max_abs/127 会变成 0，必须显式处理全零张量。",
    },
    {
      q: "per-channel 量化通常应用在哪个维度？",
      options: ["batch", "输出通道", "文件", "线程"],
      answer: 1,
      explanation: "卷积/全连接权重按输出通道分别计算 scale，能显著降低量化误差。",
    },
  ],
  softmax: [
    {
      q: "Softmax 计算前减去最大 logit 的作用是？",
      options: ["改变概率分布", "避免 exp 上溢", "减少类别数", "自动转 int8"],
      answer: 1,
      explanation: "减去同一个常数不改变结果，但把所有指数压到 0 附近，避免溢出。",
    },
    {
      q: "FP16 下做 Softmax 最需要注意的是？",
      options: ["指数范围很小，容易上溢", "不需要最大值", "只能处理两个元素", "不能使用除法"],
      answer: 0,
      explanation: "FP16 最大约 65504，exp 很容易溢出，归约通常提升到 FP32。",
    },
  ],
  fusion: [
    {
      q: "哪类算子最适合与主算子做 epilogue 融合？",
      options: ["Softmax 归约", "逐元素 Bias/ReLU", "随机 Dropout", "全局排序"],
      answer: 1,
      explanation: "逐元素、无跨元素依赖的算子最容易融合进输出阶段。",
    },
    {
      q: "推理引擎使用内存 arena 的主要收益是？",
      options: ["提高模型精度", "减少频繁分配与碎片", "自动并行", "压缩权重"],
      answer: 1,
      explanation: "arena 预分配大块内存并按生命周期复用，减少 malloc/free 与碎片。",
    },
  ],
  "quantized-fc": [
    {
      q: "量化全连接层中的 bias 通常位于哪个数值域？",
      options: ["int8 输出域", "int32 累加域", "FP16 输入域", "字符串域"],
      answer: 1,
      explanation: "bias 通常预量化到 int32 累加器域，与 Σx·w 直接相加。",
    },
    {
      q: "requantization 时饱和应该发生在？",
      options: ["乘 multiplier 之前", "乘 multiplier 并四舍五入之后", "读取输入之前", "不需要饱和"],
      answer: 1,
      explanation: "先完成宽位乘法和舍入，再 clamp 到 int8 范围，避免过早丢失信息。",
    },
  ],
  "build-pipeline": [
    {
      q: "undefined reference to 'foo' 通常发生在哪个阶段？",
      options: ["预处理", "编译", "链接", "加载"],
      answer: 2,
      explanation: "编译阶段只检查声明；链接器找不到定义时才报 undefined reference。",
    },
    {
      q: "负责把 ELF 段映射进进程地址空间的是？",
      options: ["编译器", "汇编器", "静态链接器", "加载器"],
      answer: 3,
      explanation: "execve 后由内核与动态加载器建立映射并跳转到入口。",
    },
  ],
  "elf-sections": [
    {
      q: ".bss 在目标文件中的特点通常是？",
      options: ["占用与 memsz 相同的文件空间", "只记录大小，不存实际零", "存放字符串常量", "存放指令"],
      answer: 1,
      explanation: ".bss 表示零初始化数据，文件里通常只保存大小，加载时映射零页。",
    },
    {
      q: "节的 sh_addralign 决定什么？",
      options: ["节的颜色", "节起点的对齐要求", "符号数量", "调试级别"],
      answer: 1,
      explanation: "布局器必须把节起点放在该对齐值的整数倍上。",
    },
  ],
  "static-link": [
    {
      q: "R_X86_64_64 绝对重定位通常计算？",
      options: ["S + A", "S - A", "A - P", "S * A"],
      answer: 0,
      explanation: "绝对地址重定位写入符号地址 S 加 addend A。",
    },
    {
      q: "传统 Unix 静态库链接顺序为什么重要？",
      options: ["库名必须排序", "链接器从左到右扫描，只提取当前需要的成员", "库越大越先", "与顺序无关"],
      answer: 1,
      explanation: "后面的库可能无法回补前面已扫描过的未解析符号，必要时使用 start-group。",
    },
  ],
  "dynamic-link": [
    {
      q: "GOT 的主要作用是？",
      options: ["存放运行时解析的外部符号地址", "保存调试信息", "压缩代码", "管理线程"],
      answer: 0,
      explanation: "PIC 代码通过 GOT 间接访问外部符号的运行时地址。",
    },
    {
      q: "PLT 延迟绑定的收益是？",
      options: ["减少首次调用成本", "把符号解析推迟到第一次调用", "消除所有跳转", "自动多线程"],
      answer: 1,
      explanation: "程序启动时不必解析所有外部函数，首次调用才绑定。",
    },
  ],
  "program-load": [
    {
      q: "PT_LOAD 段中 memsz 大于 filesz 的部分通常对应？",
      options: ["代码", "零初始化 .bss", "调试信息", "符号表"],
      answer: 1,
      explanation: "文件中没有内容的部分由加载器映射为零页，常见于 .bss。",
    },
    {
      q: "ASLR 的作用是？",
      options: ["随机化加载地址", "压缩可执行文件", "加速编译", "删除符号表"],
      answer: 0,
      explanation: "ASLR 随机化栈、堆、库和 PIE 的基址，提高攻击难度。",
    },
  ],
  "memory-layout": [
    {
      q: "在常见 Linux 进程布局中，栈通常？",
      options: ["向高地址增长", "向低地址增长", "固定大小不增长", "与堆共用"],
      answer: 1,
      explanation: "栈从高地址向低地址增长；堆通常向高地址增长。",
    },
    {
      q: "fork 后的写时复制意味着？",
      options: ["立即复制全部物理内存", "父子共享只读页，写入时才复制", "子进程不能写", "共享所有写操作"],
      answer: 1,
      explanation: "COW 让 fork 快速返回，只有发生写入的页才被复制。",
    },
  ],
  "abi-layout": [
    {
      q: "struct { char a; int b; }; 在常见 64 位 ABI 下大小通常是？",
      options: ["5", "8", "12", "16"],
      answer: 1,
      explanation: "a 在 0，b 需要 4 字节对齐放在 4，总大小 8。",
    },
    {
      q: "跨 JNI 边界直接传 std::vector 的问题是？",
      options: ["速度太快", "布局属于实现细节，ABI 不稳定", "不能包含 int", "会自动释放"],
      answer: 1,
      explanation: "标准库容器布局不是稳定跨语言 ABI，应使用数组、DirectByteBuffer 等稳定类型。",
    },
  ],
  "symbol-tools": [
    {
      q: "addr2line 需要什么才能给出源码行号？",
      options: ["调试信息", "优化级别", "多线程", "动态库"],
      answer: 0,
      explanation: "地址到源码行的映射保存在调试信息（如 DWARF）中。",
    },
    {
      q: "ASan 的主要用途是？",
      options: ["提高运行速度", "检测越界、释放后使用等内存错误", "压缩二进制", "生成 UI"],
      answer: 1,
      explanation: "AddressSanitizer 通过插桩检测内存错误，代价是运行变慢和内存增加。",
    },
  ],
  "capstone-text-index": [
    {
      q: "词频相同按字典序升序的比较器必须满足？",
      options: ["任意顺序", "严格弱序", "只比较次数", "返回随机值"],
      answer: 1,
      explanation: "排序比较器必须满足严格弱序，否则 sort 行为未定义。",
    },
    {
      q: "K 远小于唯一词数量时，哪种 Top-K 方案更省？",
      options: ["全排序 O(U log U)", "大小为 K 的小顶堆 O(U log K)", "冒泡排序", "不排序"],
      answer: 1,
      explanation: "维护大小为 K 的堆只需 O(U log K)，适合 K 很小的场景。",
    },
  ],
  "capstone-fused-gemm": [
    {
      q: "C = relu(A×B + bias) 中 bias 的下标通常对应？",
      options: ["输出行 i", "输出列 j", "内层 k", "固定为 0"],
      answer: 0,
      explanation: "按输出行广播 bias：C[i][j] += bias[i]。",
    },
    {
      q: "融合 GEMM + Bias + ReLU 的主要性能收益来自？",
      options: ["减少乘法", "减少中间矩阵的写回与再读取", "提高精度", "减少线程"],
      answer: 1,
      explanation: "epilogue 在寄存器/缓存中完成，避免中间张量的全量内存往返。",
    },
  ],
  "capstone-quant-infer": [
    {
      q: "量化分类模型的 argmax 通常可以直接比较？",
      options: ["量化后的 int8 值", "反量化后的浮点值", "scale 大小", "偏置地址"],
      answer: 0,
      explanation: "out_scale 为正数，单调变换不改变排序，可直接比较 int8 值。",
    },
    {
      q: "int8 输出饱和的正确位置是？",
      options: ["累加前", "requantization 舍入后", "读取输入前", "不需要"],
      answer: 1,
      explanation: "先宽位乘加与舍入，再 clamp 到 [-128,127]。",
    },
  ],
  "capstone-mini-linker": [
    {
      q: "布局节时，每个节的起点应该如何确定？",
      options: ["紧接上一节，不考虑对齐", "向上对齐到该节 align", "固定为 0", "随机"],
      answer: 1,
      explanation: "节的起始偏移必须满足自身对齐要求。",
    },
    {
      q: "查询不存在的符号时，稳健的工具应该？",
      options: ["崩溃", "输出明确的未知标记", "读取未初始化内存", "返回随机地址"],
      answer: 1,
      explanation: "工具应优雅处理损坏或缺失输入，例如输出 ?。",
    },
  ],
};
