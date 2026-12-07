// Native Lab · 端到端挑战扩建 E 卷：LLM 推理运行时。
// 六课都属于 capstone 轨道的端到端挑战（capstone-end）模块，
// 覆盖运行时预算、注意力内核、分页 KV、图编译、权重加载与推理服务。
// 练习均为纯 C++20 的 stdin/stdout 程序，输入规模小、结果确定，
// 不依赖第三方库、线程与文件系统。

export const CAPSTONE_LAB_PLUS2_E_LESSONS = [
  {
    id: "capstone-llm-runtime",
    trackId: "capstone",
    chapter: "45 / 端到端挑战",
    title: "挑战：LLM 运行时的两段式预算",
    subtitle: "把 prefill 与 decode 分开核算，用 heads、kv_heads 与 dtype 推出一张显存账单。",
    difficulty: 3,
    minutes: 26,
    tags: ["LLM", "prefill", "decode", "KV cache", "GQA"],
    objectives: [
      "把一次自回归请求拆成 prefill 与 decode 两个阶段并分别核算成本",
      "用层数、kv_heads、head_dim 与元素字节数推导单 token 的 KV 占用",
      "在上下文窗口约束下计算缓存总量与被挤出 token 的字节数",
    ],
    concepts: [
      {
        type: "p",
        text: "一个自回归请求在运行时里被切成两段。prefill 把整段 prompt 一次性送进网络，所有位置并行计算，注意力是 prompt 长度的平方；decode 每次只送一个新 token，却要把历史 KV 从头读一遍，再采样出下一个 token。两段的瓶颈完全不同：prefill 吃算力，decode 吃带宽。把这两个阶段分开核算，是做容量规划的第一步。",
      },
      {
        type: "code",
        title: "一个请求的两段执行",
        code: `// prefill：一次并行处理整段 prompt
Logits prefill(const std::vector<int>& prompt);
// decode：每次一个 token，复用已有 KV
Logits decode(int lastToken, KvCache& cache);

std::vector<int> generate(const std::vector<int>& prompt, int steps) {
    KvCache cache;
    Logits logits = prefill(prompt);      // 计算密集
    std::vector<int> output;
    for (int step = 0; step < steps; ++step) {
        const int token = sample(logits);
        output.push_back(token);
        logits = decode(token, cache);    // 带宽密集
    }
    return output;
}`,
      },
      {
        type: "p",
        text: "KV 缓存的大小只由结构决定，与参数量没有直接关系。每一层、每个 token 都要保存一份 K 和一份 V，形状都是 kv_heads × head_dim，元素占 elem_bytes 字节。因此单 token 占用等于 2 × layers × kv_heads × head_dim × elem_bytes。最前面的 2 是 K 与 V 各一份，漏掉它会把预算少算一半。",
      },
      {
        type: "table",
        headers: ["注意力结构", "kv_heads", "每 token KV（fp16）", "4096 token 上下文"],
        rows: [
          ["MHA", "32", "512 KiB", "2 GiB"],
          ["GQA", "8", "128 KiB", "512 MiB"],
          ["MQA", "1", "16 KiB", "64 MiB"],
        ],
      },
      {
        type: "p",
        text: "上表按 32 层、head_dim 128、fp16 计算。MHA 的 K/V 头数与 query 头数相同，缓存最贵；GQA 让多个 query 头共享一组 K/V，kv_heads 降到 8 时缓存只有四分之一；MQA 把 kv_heads 压到 1，代价是表达能力下降。现代开源模型大多停在 GQA，因为它在质量与显存之间取得了可用的平衡。",
      },
      {
        type: "p",
        text: "prefill 与 decode 的算术强度相差一个数量级。以 70 亿参数模型为例，prefill 处理 4096 个 token 约需 2 × 7e9 × 4096 ≈ 5.7e13 次浮点运算，矩阵乘的规模足够把 GPU 喂饱；decode 一步只有 2 × 7e9 ≈ 1.4e10 次运算，却要读完全部 14 GB 权重。若带宽是 200 GB/s，读一遍权重就要 70 ms，单步速度上限约 14 token/s，再快的算力也用不上。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先算 KV，再算权重",
        text: "权重是常量，一次加载后就常驻；KV 随 batch、上下文长度和并发数线性增长，是最容易失控的一项。做容量规划时先把 KV 算清楚，再用剩余空间决定权重能放多少、batch 能开多大。",
      },
      {
        type: "p",
        text: "上下文窗口是第二条硬约束。当 prompt 加生成长度超过窗口上限时，只能保留最近的一段历史，更早的 token 要么被滑窗挤出，要么被摘要或检索替代。被挤出的 token 不再需要 KV，它们占用的字节可以立即释放。按 batch 展开后，挤出量等于 (序列长度 - 有效上下文) × batch，再乘以单 token 字节数就是回收的显存。",
      },
      {
        type: "code",
        title: "四行算完一份 KV 预算",
        code: `const std::int64_t perToken = 2 * layers * kvHeads * headDim * elemBytes;
const std::int64_t sequence = prompt + gen;
const std::int64_t context = std::min(sequence, limit);
const std::int64_t kvBytes = perToken * context * batch;
const std::int64_t droppedBytes = (sequence - context) * batch * perToken;`,
      },
      {
        type: "p",
        text: "batch 是提升 decode 吞吐的主要杠杆：权重只读一次，却被 batch 内所有序列分摊，算术强度近似按 batch 倍增长。代价是每个序列各有一份 KV。7B 模型、GQA、4096 上下文时单序列约 512 MiB，batch 8 就是 4 GiB，已经接近 14 GB 权重的三成；再叠加更长的上下文，显存会先于算力耗尽。",
      },
      {
        type: "list",
        items: [
          "heads 是 query 头数，决定输出维度与注意力计算量。",
          "kv_heads 是 K/V 头数，只决定缓存大小与读取带宽。",
          "head_dim 是每个头的宽度，heads 乘以 head_dim 才是隐藏维度。",
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "单位要统一",
        text: "显存按 1024 进位，1 KiB 等于 1024 字节，1 MiB 等于 1024 KiB。用 1000 粗略估算，单序列看不出差别，放大到 batch 与长上下文就会差出几百 MiB。练习里全部用字节整数输出，就是为了避开单位歧义。",
      },
    ],
    deepDive: [
      { type: "h", text: "Decode 的算术强度只有 1" },
      {
        type: "p",
        text: "算术强度是浮点运算次数与访存字节数之比。单序列 decode 一步做 2 × 参数量次运算，同时要读参数量 × 元素字节的权重；对 fp16 的 7B 模型，这个比值约等于 1 FLOP/byte。现代 GPU 的拐点在几十 FLOP/byte，1 远在拐点左侧，所以 decode 是彻底的带宽受限。把 batch 提到 8，比值升到约 8，仍然偏左；提到 64 才可能进入算力受限区，但 KV 已经放不下。这也解释了为什么量化对 decode 特别有效：权重从 fp16 降到 int8，字节数减半，单步时间近似减半，精度损失可以通过校准控制；而对 prefill 主导的离线批处理，算力才是瓶颈。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用带宽反推 tokens/s",
        text: "单序列 decode 的速度上限约等于显存带宽除以权重字节数。M1 级别芯片约 100 GB/s，7B fp16 的理论上限约 7 token/s；换成 int8 约 14 token/s。这个上限比任何内核优化都硬，先把它算出来，再决定是否值得继续调优。",
      },
    ],
    exercise: {
      title: "核算 KV 缓存与两段 token 数",
      brief:
        "读取模型结构、元素字节数与请求规模，计算单 token KV 占用、窗口内缓存总量、prefill 与 decode 的 token 数，以及被窗口挤出的字节。",
      requirements: [
        "第一行读取 layers、heads、kv_heads、head_dim、elem_bytes",
        "第二行读取 prompt、gen、batch、limit，均非负整数",
        "hidden = heads × head_dim；每 token KV = 2 × layers × kv_heads × head_dim × elem_bytes",
        "有效上下文 = min(prompt + gen, limit)，缓存 = 每 token KV × 有效上下文 × batch",
        "prefill_tokens = prompt × batch，decode_steps = gen，decode_tokens = gen × batch",
        "输出 hidden、kv_per_token、context、kv_total、prefill_tokens、decode_steps、decode_tokens、dropped_tokens、dropped_bytes 九行",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>

int main() {
    std::int64_t layers = 0, heads = 0, kvHeads = 0, headDim = 0;
    std::int64_t elemBytes = 0, prompt = 0, gen = 0, batch = 0, limit = 0;
    if (!(std::cin >> layers >> heads >> kvHeads >> headDim >> elemBytes
                    >> prompt >> gen >> batch >> limit)) {
        return 0;
    }

    const std::int64_t hidden = heads * headDim;
    std::cout << "hidden: " << hidden << '\\n';

    // 实现路线：
    // 1. 用 2 * layers * kvHeads * headDim * elemBytes 求单 token KV。
    // 2. 用 min(prompt + gen, limit) 求有效上下文，再乘 batch。
    // 3. 补全其余八行输出，挤出量按 batch 展开后再乘单 token 字节。
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>

int main() {
    std::int64_t layers = 0, heads = 0, kvHeads = 0, headDim = 0;
    std::int64_t elemBytes = 0, prompt = 0, gen = 0, batch = 0, limit = 0;
    if (!(std::cin >> layers >> heads >> kvHeads >> headDim >> elemBytes
                    >> prompt >> gen >> batch >> limit)) {
        return 0;
    }
    if (layers <= 0 || heads <= 0 || kvHeads <= 0 || headDim <= 0 ||
        elemBytes <= 0 || prompt < 0 || gen < 0 || batch <= 0 || limit < 0) {
        return 0;
    }

    const std::int64_t hidden = heads * headDim;
    const std::int64_t perToken = 2 * layers * kvHeads * headDim * elemBytes;
    const std::int64_t sequence = prompt + gen;
    const std::int64_t context = std::min(sequence, limit);
    const std::int64_t kvTotal = perToken * context * batch;
    const std::int64_t prefillTokens = prompt * batch;
    const std::int64_t decodeTokens = gen * batch;
    const std::int64_t droppedTokens = (sequence - context) * batch;
    const std::int64_t droppedBytes = droppedTokens * perToken;

    std::cout << "hidden: " << hidden << '\\n';
    std::cout << "kv_per_token: " << perToken << '\\n';
    std::cout << "context: " << context << '\\n';
    std::cout << "kv_total: " << kvTotal << '\\n';
    std::cout << "prefill_tokens: " << prefillTokens << '\\n';
    std::cout << "decode_steps: " << gen << '\\n';
    std::cout << "decode_tokens: " << decodeTokens << '\\n';
    std::cout << "dropped_tokens: " << droppedTokens << '\\n';
    std::cout << "dropped_bytes: " << droppedBytes << '\\n';
    return 0;
}`,
      hint: "系数 2 不能漏，它代表 K 与 V 各一份。kv_heads 不是 heads，GQA 下两者相差数倍。挤出量先按 batch 展开，再乘单 token 字节；全程使用 64 位整数，避免长上下文乘法溢出。",
      success: "你已经能把一个模型的显存账单拆到 token 粒度。下一关进入注意力本身：用分块在线 Softmax 算出一行行输出。",
      tests: [
        {
          name: "单序列基础预算",
          stdin: "2 8 8 16 2 5 3 1 64\n",
          expected:
            "hidden: 128\nkv_per_token: 1024\ncontext: 8\nkv_total: 8192\nprefill_tokens: 5\ndecode_steps: 3\ndecode_tokens: 3\ndropped_tokens: 0\ndropped_bytes: 0\n",
        },
        {
          name: "GQA 与批处理",
          stdin: "4 32 8 16 2 100 20 4 110\n",
          expected:
            "hidden: 512\nkv_per_token: 2048\ncontext: 110\nkv_total: 901120\nprefill_tokens: 400\ndecode_steps: 20\ndecode_tokens: 80\ndropped_tokens: 40\ndropped_bytes: 81920\n",
        },
        {
          name: "只有 prefill",
          stdin: "1 8 1 8 1 1 0 1 8\n",
          expected:
            "hidden: 64\nkv_per_token: 16\ncontext: 1\nkv_total: 16\nprefill_tokens: 1\ndecode_steps: 0\ndecode_tokens: 0\ndropped_tokens: 0\ndropped_bytes: 0\n",
        },
        {
          name: "综合：长 prompt 触发滑窗",
          stdin: "6 16 4 32 2 1000 200 8 128\n",
          expected:
            "hidden: 512\nkv_per_token: 3072\ncontext: 128\nkv_total: 3145728\nprefill_tokens: 8000\ndecode_steps: 200\ndecode_tokens: 1600\ndropped_tokens: 8576\ndropped_bytes: 26345472\n",
        },
        {
          name: "综合：十二层 GQA 与满窗口",
          stdin: "12 24 24 64 2 512 128 2 640\n",
          expected:
            "hidden: 1536\nkv_per_token: 73728\ncontext: 640\nkv_total: 94371840\nprefill_tokens: 1024\ndecode_steps: 128\ndecode_tokens: 256\ndropped_tokens: 0\ndropped_bytes: 0\n",
        },
      ],
    },
    quiz: [
      {
        q: "为什么单序列 decode 阶段通常受显存带宽限制？",
        options: [
          "因为 decode 的矩阵乘规模太小，GPU 的乘法器用不上",
          "因为每生成一个 token 都要把全部权重从显存读一遍，运算量相对访存量太少",
          "因为 decode 必须等 prefill 结束才能开始",
          "因为采样操作无法并行",
        ],
        answer: 1,
        explanation:
          "decode 一步的运算量约为 2 × 参数量，访存量约为参数量 × 元素字节，算术强度只有个位数，远低于 GPU 的拐点。时间主要花在搬权重上，而不是算乘加。",
      },
      {
        q: "32 层、head_dim 128、fp16 的模型，kv_heads 从 32 降到 8，单 token KV 字节数变成原来的多少？",
        options: ["四分之一", "二分之一", "八分之一", "不变"],
        answer: 0,
        explanation:
          "单 token 字节数与 kv_heads 成正比，32 降到 8 就是四分之一。层数、head_dim 与元素字节数都没变，所以比例只由 kv_heads 决定。",
      },
    ],
    interview: [
      {
        q: "给你一个 7B、32 层、GQA 8 个 KV 头、head_dim 128 的模型，如何在 24 GB 显存上规划 4096 上下文的并发数？",
        a: "先算权重：7B 参数在 fp16 下约 14 GB，int8 约 7 GB。再算 KV：单 token 为 2 × 32 × 8 × 128 × 2 等于 131072 字节，4096 上下文约 512 MiB 每序列。fp16 权重下只剩约 10 GB，理论上限约 20 个序列，但还要留出激活、临时缓冲与框架开销，实际会按 12 到 16 路规划。如果改 int8 权重，可以把并发翻倍，代价是精度与额外的反量化开销。",
      },
      {
        q: "prefill 与 decode 分离部署有什么好处，代价是什么？",
        a: "prefill 是算力密集型，decode 是带宽密集型，混部会互相干扰：一个长 prompt 的 prefill 会把正在 decode 的请求卡住，尾延迟明显抖动。分离部署让两类机器各自按瓶颈配置，prefill 节点用高算力卡，decode 节点用高带宽、大显存卡，并通过 KV 传输把中间状态交接过去。代价是多一次跨节点 KV 拷贝、需要额外的调度与容错，而且 KV 传输本身可能成为新的瓶颈。",
      },
    ],
  },
  {
    id: "capstone-attention-kernel",
    trackId: "capstone",
    chapter: "46 / 端到端挑战",
    title: "挑战：因果注意力内核的分块归约",
    subtitle: "不落地 n×n 分数矩阵，用块内最大值与在线缩放算完每一行。",
    difficulty: 4,
    minutes: 32,
    tags: ["attention", "FlashAttention", "online softmax", "causal mask", "exp2"],
    objectives: [
      "用因果掩码限定每个 query 可见的 key 范围",
      "实现块内在线 Softmax 的运行最大值与重缩放",
      "解释 exp2 与 2 的幂缩放为什么能保持结果精确",
    ],
    concepts: [
      {
        type: "p",
        text: "注意力对每个 query 行计算 s_ij = q_i · k_j，做 Softmax 得到权重，再加权求和 V。解码器只允许看当前位置及之前，所以 j 必须小于等于 i，这就是因果掩码。朴素实现会把整张 n×n 分数矩阵写回显存，8192 个 token、单头 fp16 就要 128 MiB；多头、多层叠加后，显存很快见底。",
      },
      {
        type: "p",
        text: "分块归约换了一个顺序：每次只处理一段 key，块内求最大分数、算指数、累加到运行中的分母与输出向量。分数矩阵从不完整落地，只在寄存器或共享内存里停留一个块的大小。显存从 O(n²) 降到 O(n·d)，代价是需要在块与块之间维护运行最大值与运行分母。",
      },
      {
        type: "code",
        title: "块内在线 Softmax 的骨架",
        code: `double runningMax = -inf;
double runningSum = 0.0;
std::vector<double> acc(d, 0.0);

for (int j0 = 0; j0 <= i; j0 += block) {
    const int j1 = std::min(i + 1, j0 + block);
    const double blockMax = maxScore(i, j0, j1);
    const double newMax = std::max(runningMax, blockMax);

    // 旧状态按 2 的幂缩放，再并入新块
    const double scale = std::exp2(runningMax - newMax);
    runningSum *= scale;
    for (double& value : acc) value *= scale;
    runningMax = newMax;

    for (int j = j0; j < j1; ++j) {
        const double weight = std::exp2(score(i, j) - runningMax);
        runningSum += weight;
        for (int c = 0; c < d; ++c)
            acc[c] += weight * v[j][c];
    }
}`,
      },
      {
        type: "p",
        text: "标准 Softmax 用自然指数，内核里常换成以 2 为底。exp(x) 等于 exp2(x 乘 log2 e)，只要分数先在 log2 域里，底数换成 2 不改变语义。收益在数值上：分数是整数时，2 的整数次幂在二进制浮点里可以精确表示，块与块之间的缩放因子 runningMax 减 newMax 也是整数，乘上去等于一次精确的指数调整，不会引入额外舍入。",
      },
      {
        type: "table",
        headers: ["实现", "分数矩阵显存", "K/V 读取", "特点"],
        rows: [
          ["两遍全量", "O(n²)", "2 次", "最直观，长序列直接爆显存"],
          ["分块两遍", "O(n)", "2 次", "块内可缓存，先求再算"],
          ["在线重缩放", "O(n)", "1 次", "FlashAttention 形态，维护运行最大值"],
        ],
      },
      {
        type: "p",
        text: "掩码边界是这类内核最容易写错的地方。对第 i 行，块尾必须取 i + 1 与 j0 + block 的较小值，不能多读一个未来位置。多读不仅泄露信息，还可能读到未初始化的 K/V；少读则会静默丢掉最后一个可见 token，让输出在边界处出现难以发现的偏差。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "块内不能先归一化",
        text: "归一化必须等到所有块处理完。若在块内先除以本块的指数和，下一块出现更大的最大值时，旧块的权重已经丢失了相对尺度，再乘缩放因子也救不回来。正确做法是始终保留未归一化的分子与分母，最后一次相除。",
      },
      {
        type: "p",
        text: "初值决定第一块是否安全。运行最大值取负无穷、运行分母取 0，第一块算出的缩放因子是 exp2(负无穷) 等于 0，正好把空状态清零。此后每个分数都减去运行最大值，指数自变量永远小于等于 0，不会上溢；相差上千的权重会下溢成 0，这是可接受的精度损失，不会污染分母。",
      },
      {
        type: "p",
        text: "分块不改变浮点运算次数。每行仍要做 O(i·d) 次乘加，全序列仍是 O(n²·d)，它改变的是访存与并行度：块内数据可以留在缓存里，多个块还能并行归约。真正把复杂度降下来的是稀疏化、滑窗或线性注意力，那是另一类取舍。",
      },
      {
        type: "code",
        title: "最后一次相除",
        code: `// 所有块处理完后才归一化
for (int c = 0; c < d; ++c) {
    out[i][c] = acc[c] / runningSum;
}
// runningSum 至少为 1：最大那一项的权重恰好是 exp2(0)`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "用整数输入建立基线",
        text: "把 Q、K、V 都设成小整数，分数是整数，权重是 2 的整数次幂，每行输出都能用有理数精确核算。先用这种输入验证掩码、块边界与缩放因子，再换浮点输入做性能测试，排错会快很多。",
      },
    ],
    deepDive: [
      { type: "h", text: "FlashAttention 没有做近似" },
      {
        type: "p",
        text: "FlashAttention 常被误认为是一种稀疏或近似算法，实际上它只改变计算顺序与数据驻留位置。分块、在线 Softmax、反向重算，三步都是精确等价的变换：Softmax 的平移不变性保证减最大值不改变结果，结合律保证分块累加等于整体累加。它省下的是 HBM 与 SRAM 之间的往返，不是浮点运算。反向传播时它不保存 n×n 的注意力矩阵，而是用保存下来的运行最大值与分母重算一遍前向再求梯度，显存从 O(n²) 降到 O(n)，代价是额外的计算；训练长上下文时这个交换几乎总是划算的。",
      },
      {
        type: "p",
        text: "工程上还有两件事与它配套：一是分页 KV，把逻辑上连续的 key 映射到不连续的物理页，让不同请求共享物理内存；二是变长批处理，把多个请求的序列拼在一起，用块表区分边界。内核按页读取，块表决定读哪里，两者一起构成了现代推理引擎的注意力层。",
      },
    ],
    exercise: {
      title: "因果注意力的分块在线 Softmax",
      brief:
        "读取序列长度、头维度、块大小与整数 Q、K、V，按因果掩码分块计算每行的运行最大值、指数和与加权输出。",
      requirements: [
        "第一行读取 n、d、block，随后依次读取 n×d 的 Q、K、V 整数矩阵",
        "分数 s_ij = q_i · k_j，只统计 j 小于等于 i 的位置",
        "每行按 block 分块，块内先求最大分数，再用 exp2(score - runningMax) 累加权重",
        "跨块时用 exp2(oldMax - newMax) 同时缩放运行分母与输出累加器",
        "每行输出 row i: pairs=可见 key 数 max=最大分数 sum=指数和(六位小数) out=各分量(六位小数)",
        "最后输出 pairs 总数与 blocks 总数（每行 ceil((i+1)/block) 之和）",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <limits>
#include <vector>

int main() {
    int n = 0, d = 0, block = 0;
    if (!(std::cin >> n >> d >> block)) return 0;

    std::vector<std::int64_t> q(static_cast<std::size_t>(n) * d);
    std::vector<std::int64_t> k(static_cast<std::size_t>(n) * d);
    std::vector<std::int64_t> v(static_cast<std::size_t>(n) * d);
    for (std::int64_t& value : q) std::cin >> value;
    for (std::int64_t& value : k) std::cin >> value;
    for (std::int64_t& value : v) std::cin >> value;

    std::cout << std::fixed << std::setprecision(6);

    // 实现路线：
    // 1. 外层遍历 query 行，内层按 block 遍历 j 从 0 到 i。
    // 2. 每块先算分数与块内最大值，再用 exp2 更新运行最大值、分母与累加器。
    // 3. 所有块结束后相除，按六位小数输出该行。
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <limits>
#include <vector>

int main() {
    int n = 0, d = 0, block = 0;
    if (!(std::cin >> n >> d >> block)) return 0;
    if (n <= 0 || d <= 0 || block <= 0) return 0;

    std::vector<std::int64_t> q(static_cast<std::size_t>(n) * d);
    std::vector<std::int64_t> k(static_cast<std::size_t>(n) * d);
    std::vector<std::int64_t> v(static_cast<std::size_t>(n) * d);
    for (std::int64_t& value : q) std::cin >> value;
    for (std::int64_t& value : k) std::cin >> value;
    for (std::int64_t& value : v) std::cin >> value;

    std::cout << std::fixed << std::setprecision(6);
    std::int64_t totalPairs = 0;
    std::int64_t totalBlocks = 0;

    for (int i = 0; i < n; ++i) {
        double runningMax = -std::numeric_limits<double>::infinity();
        double runningSum = 0.0;
        std::vector<double> acc(static_cast<std::size_t>(d), 0.0);
        int rowBlocks = 0;

        for (int j0 = 0; j0 <= i; j0 += block) {
            const int j1 = std::min(i + 1, j0 + block);
            ++rowBlocks;

            std::vector<std::int64_t> scores(static_cast<std::size_t>(j1 - j0), 0);
            std::int64_t blockMax = std::numeric_limits<std::int64_t>::lowest();
            for (int j = j0; j < j1; ++j) {
                std::int64_t score = 0;
                for (int c = 0; c < d; ++c) {
                    score += q[static_cast<std::size_t>(i) * d + c] *
                             k[static_cast<std::size_t>(j) * d + c];
                }
                scores[static_cast<std::size_t>(j - j0)] = score;
                blockMax = std::max(blockMax, score);
            }

            const double newMax = std::max(runningMax, static_cast<double>(blockMax));
            const double scale = std::exp2(runningMax - newMax);
            runningSum *= scale;
            for (double& value : acc) value *= scale;
            runningMax = newMax;

            for (int j = j0; j < j1; ++j) {
                const double weight =
                    std::exp2(static_cast<double>(scores[static_cast<std::size_t>(j - j0)]) -
                              runningMax);
                runningSum += weight;
                for (int c = 0; c < d; ++c) {
                    acc[static_cast<std::size_t>(c)] +=
                        weight * static_cast<double>(v[static_cast<std::size_t>(j) * d + c]);
                }
            }
        }

        totalPairs += i + 1;
        totalBlocks += rowBlocks;

        std::cout << "row " << i << ": pairs=" << (i + 1)
                  << " max=" << static_cast<std::int64_t>(std::llround(runningMax))
                  << " sum=" << runningSum << " out=";
        for (int c = 0; c < d; ++c) {
            if (c) std::cout << ' ';
            std::cout << acc[static_cast<std::size_t>(c)] / runningSum;
        }
        std::cout << '\\n';
    }

    std::cout << "pairs: " << totalPairs << '\\n';
    std::cout << "blocks: " << totalBlocks << '\\n';
    return 0;
}`,
      hint: "第一块的 runningMax 是负无穷，exp2(负无穷) 等于 0，正好清空初始状态。块尾取 min(i + 1, j0 + block)，多读一个位置就会把未来 token 算进来。累加器与分母必须用同一个缩放因子。",
      success: "你已经写出一个不落地分数矩阵的注意力归约。下一关管理它背后的缓存：把连续的 KV 切成可分配的物理页。",
      tests: [
        {
          name: "三行两维的基础注意力",
          stdin: "3 2 2\n1 0 0 1 1 1\n1 0 0 1 1 1\n10 0 0 10 5 5\n",
          expected:
            "row 0: pairs=1 max=1 sum=1.000000 out=10.000000 0.000000\nrow 1: pairs=2 max=1 sum=1.500000 out=3.333333 6.666667\nrow 2: pairs=3 max=2 sum=2.000000 out=5.000000 5.000000\npairs: 6\nblocks: 4\n",
        },
        {
          name: "块大小为 1 的逐块重缩放",
          stdin: "4 1 1\n2 1 0 -1\n1 2 3 4\n1 2 3 4\n",
          expected:
            "row 0: pairs=1 max=2 sum=1.000000 out=1.000000\nrow 1: pairs=2 max=2 sum=1.500000 out=1.666667\nrow 2: pairs=3 max=0 sum=3.000000 out=2.000000\nrow 3: pairs=4 max=-1 sum=1.875000 out=1.733333\npairs: 10\nblocks: 10\n",
        },
        {
          name: "三维头与负分数",
          stdin: "2 3 2\n1 2 3 3 2 1\n1 0 1 0 1 0\n1 2 3 4 5 6\n",
          expected:
            "row 0: pairs=1 max=4 sum=1.000000 out=1.000000 2.000000 3.000000\nrow 1: pairs=2 max=4 sum=1.250000 out=1.600000 2.600000 3.600000\npairs: 3\nblocks: 2\n",
        },
        {
          name: "综合：千倍分数差下的下溢权重",
          stdin: "3 2 1\n0 0 40 0 40 0\n0 0 40 0 0 0\n7 0 1 2 9 9\n",
          expected:
            "row 0: pairs=1 max=0 sum=1.000000 out=7.000000 0.000000\nrow 1: pairs=2 max=1600 sum=1.000000 out=1.000000 2.000000\nrow 2: pairs=3 max=1600 sum=1.000000 out=1.000000 2.000000\npairs: 6\nblocks: 6\n",
        },
        {
          name: "综合：五行的混合分块序列",
          stdin: "5 2 3\n1 0 0 1 2 1 -1 2 3 -2\n1 0 0 1 1 1 2 -1 -1 2\n1 2 3 4 5 6 7 8 9 10\n",
          expected:
            "row 0: pairs=1 max=1 sum=1.000000 out=1.000000 2.000000\nrow 1: pairs=2 max=1 sum=1.500000 out=2.333333 3.333333\nrow 2: pairs=3 max=3 sum=1.750000 out=3.571429 4.571429\nrow 3: pairs=4 max=2 sum=1.640625 out=3.495238 4.495238\nrow 4: pairs=5 max=8 sum=1.040070 out=6.801003 7.801003\npairs: 15\nblocks: 7\n",
        },
      ],
    },
    quiz: [
      {
        q: "分块在线 Softmax 中，跨块时用 exp2(oldMax - newMax) 缩放运行分母与累加器，依据是什么？",
        options: [
          "指数函数是线性的，可以直接乘",
          "Softmax 的平移不变性，以及 exp(a-b) 等于 exp(a) 除以 exp(b)",
          "因为浮点数会自动归一化",
          "因为 newMax 一定大于 oldMax",
        ],
        answer: 1,
        explanation:
          "旧权重是按 oldMax 归一化的指数，换成 newMax 后每一项都要乘 exp(newMax - oldMax) 的倒数，也就是 exp(oldMax - newMax)。这是平移不变性的直接应用，不是近似。",
      },
      {
        q: "块尾写成 i 而不是 min(i + 1, j0 + block)，会发生什么？",
        options: [
          "会多算一个未来位置的 token，泄露信息并可能越界",
          "只会让结果略微偏小，可以接受",
          "运行最大值会变成负无穷",
          "分母会变成 0",
        ],
        answer: 0,
        explanation:
          "因果掩码要求只看 j 小于等于 i，块尾必须按 i + 1 截断。写成 i 会漏掉本身，写成 j0 + block 会多读未来位置；两者都会让输出错误，后者还可能在最后一块越界。",
      },
    ],
    interview: [
      {
        q: "FlashAttention 为什么能省显存却不损失精度？",
        a: "它不改变数学结果，只改变执行顺序。标准注意力要把 n×n 分数矩阵写入 HBM，再读回来做 Softmax 和加权；FlashAttention 把 Q、K、V 分块搬进 SRAM，用运行最大值与运行分母做在线 Softmax，分数块用完即弃。显存从 O(n²) 降到 O(n·d)。减最大值与分块累加都是精确等价变换，所以输出与全量实现一致，差异只来自浮点舍入顺序。反向传播时它重算前向而不是保存注意力矩阵，用额外计算换显存。",
      },
      {
        q: "在端侧实现一个因果注意力内核，你会优先检查哪些边界？",
        a: "第一是掩码边界，块尾必须按 i + 1 截断，最后一块不能越界；第二是运行状态初值，最大值取负无穷、分母取 0，保证第一块缩放因子为 0；第三是缩放一致性，分母与输出累加器必须乘同一个因子；第四是长度不是块大小整数倍时的尾块处理；第五是分数很小时的权重下溢与最终分母非零。用整数输入做穷举小规模对拍，再上浮点做性能测试。",
      },
    ],
  },
  {
    id: "capstone-kv-manager",
    trackId: "capstone",
    chapter: "47 / 端到端挑战",
    title: "挑战：分页 KV 管理器",
    subtitle: "把增长的 token 序列切成固定大小的页，在有限物理块里跟踪分配、碎片与 OOM。",
    difficulty: 3,
    minutes: 24,
    tags: ["PagedAttention", "KV cache", "allocator", "OOM", "碎片"],
    objectives: [
      "按 token 位置判断何时需要申请新的物理页",
      "在物理块耗尽时精确定位最后一个成功服务的 token",
      "用已用页数、空闲页数与浪费槽位解释缓存利用率",
    ],
    concepts: [
      {
        type: "p",
        text: "KV 缓存是一条只增不减的序列，每生成一个 token 就追加一份 K 和 V。最朴素的实现按最大上下文长度为每个请求预留一整块连续内存，请求只用了 100 个 token、却占着 4096 个 token 的空间，这部分浪费叫内部碎片。分页把序列切成固定大小的页，用到哪一页才分配哪一页，浪费被压缩到最后一页的尾部。",
      },
      {
        type: "p",
        text: "分页之后，逻辑上连续的 token 不再要求物理上连续。每个请求持有一张块表，第 k 个逻辑块指向一个物理块编号；注意力内核按块表逐页读取 K/V。物理块可以来自任意空闲位置，因此不同请求的缓存能紧密拼在一起，长请求与短请求混跑也不会留下大洞。",
      },
      {
        type: "code",
        title: "追加一个 token 时的分配判断",
        code: `void appendToken(Sequence& seq) {
    const std::int64_t index = seq.length;      // 即将写入的位置
    if (index % blockSize == 0) {
        // 正好跨到新的逻辑块，必须拿到一个物理页
        const int page = pool.allocate();
        if (page < 0) throw OutOfMemory(index);
        seq.blockTable.push_back(page);
    }
    seq.length += 1;
}`,
      },
      {
        type: "table",
        headers: ["页大小", "每 128 token 的页数", "内部碎片上限", "主要代价"],
        rows: [
          ["8", "16", "7 token", "块表长，分配次数多"],
          ["16", "8", "15 token", "较均衡，常见默认值"],
          ["64", "2", "63 token", "碎片大，短请求浪费明显"],
        ],
      },
      {
        type: "p",
        text: "页大小是一个直接的权衡。页越大，块表越短、分配与寻址开销越小，但最后一页平均要浪费接近半个页的槽位；页越小，碎片越少，块表却变长，内核读块表的次数也随之增加。真实引擎常选 16 或 32，并按模型层数把一页拆成多个子页，让不同层共享同一次分配。",
      },
      {
        type: "p",
        text: "浪费槽位数等于已用页数乘以页大小再减去已服务的 token 总数。它是内部碎片的直接度量：请求长度恰好是页大小的整数倍时浪费为 0；一批短请求各自只占半页时，浪费会接近一半。外部碎片在分页方案里基本消失，因为页是等大的，任何空闲页都能被任何请求使用。",
      },
      {
        type: "p",
        text: "OOM 不是一个瞬间事件，而是一次失败的分配。物理块耗尽时，当前 token 无法写入，前面已经写入的 token 仍然有效。管理器必须把服务长度停在失败位置，把该请求标记为未完成，并决定是回滚已占用的页、保留上下文等待重试，还是直接拒绝。练习里用 served 记录成功写入的 token 数，用 status 标记请求是否完整。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "共享前缀需要引用计数",
        text: "多个请求共享同一段系统提示词时，它们的块表会指向相同的物理页。释放时不能直接归还，否则其他请求的缓存会被踩坏；必须先减引用计数，归零后才把页放回空闲链表。写时复制是下一步：谁要修改共享页，谁先复制一份自己的副本。",
      },
      {
        type: "code",
        title: "先服务、后判定",
        code: `// 每个 token 先确认所在页可用，再计入服务长度
for (std::int64_t index = 0; index < total; ++index) {
    if (index % blockSize == 0) {
        if (freePages == 0) { oom = true; break; }
        --freePages;
        ++pages;
    }
    ++served;
}
// served 就是最后一个安全写入的位置`,
      },
      {
        type: "p",
        text: "并发场景下，空闲页通常放在一个空闲链表里，分配与释放都是 O(1)。碎片不会以连续空洞的形式出现，而是体现为空闲页数量不足。调度器可以据此做准入控制：在请求进入前按 prompt 加生成长度估算所需页数，超过剩余容量就直接排队，避免跑到一半才 OOM。",
      },
      {
        type: "list",
        items: [
          "pages_used 是已经分配出去的物理页总数。",
          "tokens_served 是真正写入缓存的 token 总数。",
          "wasted_slots 等于 pages_used 乘页大小减去 tokens_served。",
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先把单请求跑对",
        text: "分页管理器最容易错的是页边界：第 0 个 token 就要分配第一页，第 blockSize 个 token 才分配第二页。先写单请求、小页大小，把分配次数与服务长度对齐，再扩展到多请求竞争同一批物理页。",
      },
    ],
    deepDive: [
      { type: "h", text: "PagedAttention 与虚拟内存的类比" },
      {
        type: "p",
        text: "操作系统把进程的虚拟地址切成页，映射到任意物理页框，页表负责翻译。PagedAttention 把这条思路搬到 KV 缓存：逻辑块号是虚拟页，物理块号是页框，块表就是页表。区别在于没有缺页中断，也没有磁盘换出，分配失败只能等待或拒绝。这个类比解释了为什么碎片会消失：等大的页可以任意复用，不会出现只有 3 个 token 的空洞。",
      },
      {
        type: "p",
        text: "共享前缀是分页带来的额外收益。多个请求的块表可以指向同一批物理页，前缀只存一份；写时复制保证隔离。真实引擎还会把块表做成分层的：请求级块表指向序列级块表，序列级再指向物理块，从而支持并行采样时多个候选序列共享同一段上下文。代价是访存不再线性：内核要按块表跳转，跨页读取会多一次间接寻址；块表本身也占显存，页越小占比越高。工程上通常把块表缓存在片上，并在内核里展开成连续索引，把间接寻址的开销藏进计算。",
      },
    ],
    exercise: {
      title: "模拟分页分配与 OOM",
      brief:
        "读取页大小、物理页总数与每个请求的 prompt 和生成长度，按 token 逐个追加，统计每个请求最终占用的页数、成功服务的 token 数与总量指标。",
      requirements: [
        "第一行读取 block_size、total_blocks、请求数 n",
        "随后 n 行读取每个请求的 prompt 与 gen，均为非负整数",
        "序列总长 = prompt + gen，第 index 个 token 落在他 index 除以 block_size 的页上",
        "index 能被 block_size 整除时必须申请新页；无空闲页则立即停止，已服务 token 保留",
        "逐请求输出 seq i: pages=已分配页数 served=成功 token 数 status=ok 或 oom",
        "最后输出 pages_used、pages_free、tokens_served、wasted_slots、oom 五行",
      ],
      starter: `#include <cstdint>
#include <iostream>
#include <vector>

struct Request {
    std::int64_t prompt = 0;
    std::int64_t gen = 0;
};

int main() {
    std::int64_t blockSize = 0, totalBlocks = 0;
    int count = 0;
    if (!(std::cin >> blockSize >> totalBlocks >> count)) return 0;

    std::vector<Request> requests(static_cast<std::size_t>(count));
    for (Request& request : requests) {
        std::cin >> request.prompt >> request.gen;
    }

    // 实现路线：
    // 1. 按请求顺序遍历，每个请求从 0 开始追加 prompt + gen 个 token。
    // 2. 遇到 index 能被 blockSize 整除时申请一页，空闲为 0 就标记 oom。
    // 3. 累计页数、服务长度与浪费槽位，最后按格式输出。
    return 0;
}`,
      solution: `#include <cstdint>
#include <iostream>
#include <vector>

struct Request {
    std::int64_t prompt = 0;
    std::int64_t gen = 0;
};

int main() {
    std::int64_t blockSize = 0, totalBlocks = 0;
    int count = 0;
    if (!(std::cin >> blockSize >> totalBlocks >> count)) return 0;
    if (blockSize <= 0 || totalBlocks < 0 || count < 0) return 0;

    std::vector<Request> requests(static_cast<std::size_t>(count));
    for (Request& request : requests) {
        std::cin >> request.prompt >> request.gen;
    }

    std::vector<std::int64_t> pages(static_cast<std::size_t>(count), 0);
    std::vector<std::int64_t> served(static_cast<std::size_t>(count), 0);
    std::vector<char> oom(static_cast<std::size_t>(count), 0);

    std::int64_t freePages = totalBlocks;
    std::int64_t pagesUsed = 0;
    std::int64_t servedTotal = 0;

    for (int i = 0; i < count; ++i) {
        const std::int64_t total = requests[static_cast<std::size_t>(i)].prompt +
                                   requests[static_cast<std::size_t>(i)].gen;
        for (std::int64_t index = 0; index < total; ++index) {
            if (index % blockSize == 0) {
                if (freePages == 0) {
                    oom[static_cast<std::size_t>(i)] = 1;
                    break;
                }
                --freePages;
                ++pagesUsed;
                ++pages[static_cast<std::size_t>(i)];
            }
            ++served[static_cast<std::size_t>(i)];
        }
        servedTotal += served[static_cast<std::size_t>(i)];
    }

    for (int i = 0; i < count; ++i) {
        std::cout << "seq " << i << ": pages=" << pages[static_cast<std::size_t>(i)]
                  << " served=" << served[static_cast<std::size_t>(i)]
                  << " status=" << (oom[static_cast<std::size_t>(i)] ? "oom" : "ok") << '\\n';
    }

    const std::int64_t wasted = pagesUsed * blockSize - servedTotal;
    std::cout << "pages_used: " << pagesUsed << '\\n';
    std::cout << "pages_free: " << freePages << '\\n';
    std::cout << "tokens_served: " << servedTotal << '\\n';
    std::cout << "wasted_slots: " << wasted << '\\n';
    std::cout << "oom: " << [&] {
        std::int64_t total = 0;
        for (char flag : oom) total += flag;
        return total;
    }() << '\\n';
    return 0;
}`,
      hint: "页边界判断写在 token 循环里：index 除以 blockSize 变化时才申请。OOM 时不要回滚已服务的 token，也不要把当前 token 计入。浪费槽位用已用页数乘页大小减去服务总数，不要逐请求四舍五入。",
      success: "你已经能在页粒度上管理 KV 缓存。下一关离开运行时，进入编译器：把算子图融合成更少的 kernel，并算出峰值内存。",
      tests: [
        {
          name: "两请求耗尽物理页",
          stdin: "4 8 2\n10 6\n13 7\n",
          expected:
            "seq 0: pages=4 served=16 status=ok\nseq 1: pages=4 served=16 status=oom\npages_used: 8\npages_free: 0\ntokens_served: 32\nwasted_slots: 0\noom: 1\n",
        },
        {
          name: "空闲充足",
          stdin: "8 100 3\n3 0\n0 0\n8 8\n",
          expected:
            "seq 0: pages=1 served=3 status=ok\nseq 1: pages=0 served=0 status=ok\nseq 2: pages=2 served=16 status=ok\npages_used: 3\npages_free: 97\ntokens_served: 19\nwasted_slots: 5\noom: 0\n",
        },
        {
          name: "没有任何物理页",
          stdin: "4 0 2\n1 1\n2 0\n",
          expected:
            "seq 0: pages=0 served=0 status=oom\nseq 1: pages=0 served=0 status=oom\npages_used: 0\npages_free: 0\ntokens_served: 0\nwasted_slots: 0\noom: 2\n",
        },
        {
          name: "综合：一 token 一页的竞争",
          stdin: "1 5 3\n2 2\n2 2\n2 2\n",
          expected:
            "seq 0: pages=4 served=4 status=ok\nseq 1: pages=1 served=1 status=oom\nseq 2: pages=0 served=0 status=oom\npages_used: 5\npages_free: 0\ntokens_served: 5\nwasted_slots: 0\noom: 2\n",
        },
        {
          name: "综合：十六 token 页与半页浪费",
          stdin: "16 3 2\n20 10\n25 5\n",
          expected:
            "seq 0: pages=2 served=30 status=ok\nseq 1: pages=1 served=16 status=oom\npages_used: 3\npages_free: 0\ntokens_served: 46\nwasted_slots: 2\noom: 1\n",
        },
      ],
    },
    quiz: [
      {
        q: "物理页总数耗尽时，请求的 served 应该记录成什么？",
        options: [
          "请求总长度，因为失败只影响后续请求",
          "最后一个成功写入的 token 数，失败的那个 token 不计入",
          "0，表示整个请求作废",
          "页大小，因为按页回滚",
        ],
        answer: 1,
        explanation:
          "分配发生在写入某个 token 之前，失败时该 token 尚未写入，前面已写入的 token 仍然有效。served 记录成功写入的数量，正好等于失败位置之前的部分。",
      },
      {
        q: "页大小从 8 增加到 64，其他条件不变，通常会发生什么？",
        options: [
          "块表变短，但平均内部碎片变大",
          "块表变长，内部碎片变小",
          "页数不变，碎片也不变",
          "空闲页会变多，因为分配次数减少",
        ],
        answer: 0,
        explanation:
          "页越大，同样长度的序列需要的页数越少，块表越短；但最后一页平均浪费接近半个页，内部碎片随之变大。这是空间与元数据开销之间的权衡。",
      },
    ],
    interview: [
      {
        q: "分页 KV 缓存为什么能显著提升并发数？",
        a: "按最大长度预留时，每个请求都占一整块连续显存，实际使用量远小于预留量，并发数被内部碎片吃掉。分页把分配单位缩小到固定页，用到才分配，多个请求的缓存可以紧密拼在一起，浪费只剩每个序列最后一页的尾部。物理页等大，释放后可以立刻被任何请求复用，外部碎片也基本消失。代价是块表带来的间接寻址与少量元数据显存。",
      },
      {
        q: "如何实现多个请求共享同一段系统提示词的 KV 缓存？",
        a: "让多个请求的块表指向同一批物理页，并对每个物理页维护引用计数。分配时只增加计数，不复制内容；释放时先减计数，归零才把页放回空闲链表。任何请求要修改共享页时，触发写时复制：复制一份新页、把该请求的块表指向副本、原页计数减一。这样前缀只存一份，隔离性也得到保证。",
      },
    ],
  },
  {
    id: "capstone-graph-compiler",
    trackId: "capstone",
    chapter: "48 / 端到端挑战",
    title: "挑战：图编译器的融合与内存规划",
    subtitle: "用一个 DAG 同时回答两个问题：能省几次 kernel 启动，峰值又要准备多少字节。",
    difficulty: 4,
    minutes: 30,
    tags: ["graph compiler", "fusion", "liveness", "memory planning", "DAG"],
    objectives: [
      "按单消费者、单输入与可融合标记判定融合边",
      "用生存区间扫描出同时存活的缓冲区峰值",
      "区分模型输出、中间张量与零字节视图的生命周期",
    ],
    concepts: [
      {
        type: "p",
        text: "推理图是一张有向无环图：节点是算子，边是张量。图编译器的第一件事不是优化，而是确认合法性：每个节点的输入必须由更早的节点产生，整张图必须能拓扑排序。在这张合法图上，它再做三类决策：哪些算子可以融合，每块内存活多久，以及按什么顺序发射 kernel。",
      },
      {
        type: "p",
        text: "融合把多个算子塞进同一个 kernel，省掉中间张量的写回与重新读取，也省掉多次 kernel 启动。最保守也最安全的规则是逐元素链：生产者只有一个消费者、消费者只有一个输入、两边都标记为可融合。满足这三条时，把两个逐元素算子合并不会改变任何数值，也不会改变依赖关系。",
      },
      {
        type: "code",
        title: "融合边的三个条件",
        code: `bool canFuse(int producer, int consumer) {
    return fusible[producer] &&
           fusible[consumer] &&
           inputCount[consumer] == 1 &&
           consumerCount[producer] == 1;
}
// 每融合一条边，kernel 数就减一`,
      },
      {
        type: "p",
        text: "为什么要求单消费者？如果生产者的结果还要喂给另一个分支，把它融进当前消费者后，另一个分支仍然需要这份中间张量，于是不得不额外保留一份，融合反而增加复杂度与内存。为什么要求单输入？多输入节点通常要做对齐、广播或归约，融合规则不再简单，收益也更难保证。",
      },
      {
        type: "p",
        text: "内存规划的核心是生存区间。一个缓冲区在它的生产者执行时诞生，在最后一个消费者执行后死亡。把每个缓冲区的区间画在时间轴上，任意时刻同时存活的区间长度之和就是当时的占用；所有时刻的最大值就是峰值。峰值通常远小于所有缓冲区大小之和，因为前后相继的中间张量可以复用同一块空间。",
      },
      {
        type: "table",
        headers: ["融合范围", "kernel 数", "中间张量", "风险"],
        rows: [
          ["不融合", "每个节点一个", "全部落地", "启动开销大，带宽浪费"],
          ["逐元素链", "链合并为一个", "链内不落地", "规则简单，收益稳定"],
          ["含归约或广播", "需专用内核", "部分落地", "语义复杂，容易改错数值"],
        ],
      },
      {
        type: "p",
        text: "峰值不等于总和，这一点在长链上尤其明显。一个五节点的链，若每个中间张量都是 100 字节，总和是 500 字节，但任意时刻最多只有相邻两个同时存活，峰值只有 200 字节。融合之后中间张量干脆不落地，峰值可能只剩输入输出两份。规划器要利用的正是这种时间上的不重叠。",
      },
      {
        type: "code",
        title: "扫描峰值占用",
        code: `std::int64_t peak = 0;
for (int step = 0; step < n; ++step) {
    std::int64_t live = 0;
    for (int node = 0; node < n; ++node) {
        if (node <= step && step <= lastUse[node])
            live += outBytes[node];
    }
    peak = std::max(peak, live);
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "融合不是无条件安全",
        text: "逐元素算子满足结合律与逐点性，融合只改变执行位置。涉及 Softmax、LayerNorm、归约或原地更新的算子，融合会改变中间值的精度甚至语义，必须逐类论证。图编译器宁可少融一条边，也不要在数值上引入无法解释的偏差。",
      },
      {
        type: "p",
        text: "图输出必须活到最后。中间张量在最后一个消费者执行后就可以释放，但没有消费者的节点是模型的返回值，它的缓冲区要一直保留到整张图结束。零字节节点也要正确处理：视图、原地操作或纯元数据节点不占缓冲区，但它们参与依赖与融合判断，不能因为大小为零就从图里删掉。",
      },
      {
        type: "p",
        text: "拓扑序是所有这些分析的前提。输入里节点按拓扑序给出，消费者的编号一定大于生产者；一旦出现反向边或自环，说明图不合法，编译器应立刻拒绝而不是继续规划。真实编译器还会做常量折叠、死代码消除与布局转换，但都建立在这张合法的 DAG 上。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用千分比表达峰值占比",
        text: "峰值与总字节的比值用千分比整数输出，既能一眼看出复用效果，又避免浮点格式在不同平台上出现末位差异。比值接近 1000 说明几乎没有复用，明显偏低则说明生存区间重叠很少。",
      },
    ],
    deepDive: [
      { type: "h", text: "融合的边界在哪里" },
      {
        type: "p",
        text: "逐元素融合是最安全的一类，因为每个输出元素只依赖对应的输入元素，合并循环不改变任何中间值。再往上，归约与扫描类算子需要跨元素通信，融合后要么改变归约顺序，要么需要额外的片上缓冲；顺序一变，浮点结果就可能出现末位差异。图编译器通常把这类融合交给手写内核，而不是自动完成。",
      },
      {
        type: "p",
        text: "融合的收益也有上限。kernel 启动开销在毫秒级，融合几十个逐元素算子能把启动次数降到个位数；但当算子本身已经很大、计算占主导时，再融合只是让内核更臃肿，寄存器压力上升，占用率下降。编译器需要根据张量大小与算子类型估算收益，而不是见到可融合边就合并。内存规划与融合还会相互影响：融合消灭了中间张量，峰值随之下降；反过来，峰值预算又限制了能同时驻留多少分支。真实推理引擎会把两者放在同一遍优化里迭代，先融合能融合的，再按生存区间做地址分配，最后用实际峰值验证是否满足显存上限。",
      },
    ],
    exercise: {
      title: "统计融合边与存活峰值",
      brief:
        "读取一张按拓扑序给出的算子图，判定可融合边、计算 kernel 数，并用生存区间扫描出缓冲区峰值与总输出字节。",
      requirements: [
        "第一行读取节点数 n，随后 n 行按拓扑序描述节点",
        "每行格式为 fusible input_count 输入编号列表 out_bytes，节点编号从 0 开始",
        "融合条件：生产者与消费者都可融合、消费者只有一个输入、生产者只有一个消费者",
        "缓冲区在生产者处诞生，在最后一个消费者处之后释放；无消费者的节点活到第 n-1 步",
        "输出 nodes、kernels、fused_edges、buffers、peak_live、total_out、peak_permille 七行",
        "peak_permille = peak_live × 1000 除以 total_out 的整数部分；total_out 为 0 时输出 0",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<int> fusible(static_cast<std::size_t>(n), 0);
    std::vector<int> outBytes(static_cast<std::size_t>(n), 0);
    std::vector<std::vector<int>> inputs(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        int inputCount = 0;
        std::cin >> fusible[static_cast<std::size_t>(i)] >> inputCount;
        inputs[static_cast<std::size_t>(i)].resize(static_cast<std::size_t>(inputCount));
        for (int& source : inputs[static_cast<std::size_t>(i)]) std::cin >> source;
        std::cin >> outBytes[static_cast<std::size_t>(i)];
    }

    // 实现路线：
    // 1. 统计每个节点的消费者数量，并更新每个节点的最后使用步。
    // 2. 按三条融合条件数出融合边，kernel 数等于节点数减融合边数。
    // 3. 逐步累加存活缓冲区，取最大值作为峰值，最后输出七行统计。
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    if (n <= 0) return 0;

    std::vector<int> fusible(static_cast<std::size_t>(n), 0);
    std::vector<int> outBytes(static_cast<std::size_t>(n), 0);
    std::vector<int> inputCount(static_cast<std::size_t>(n), 0);
    std::vector<int> consumerCount(static_cast<std::size_t>(n), 0);
    std::vector<int> lastUse(static_cast<std::size_t>(n), 0);
    std::vector<std::vector<int>> inputs(static_cast<std::size_t>(n));

    for (int i = 0; i < n; ++i) {
        std::cin >> fusible[static_cast<std::size_t>(i)] >> inputCount[static_cast<std::size_t>(i)];
        inputs[static_cast<std::size_t>(i)].resize(
            static_cast<std::size_t>(inputCount[static_cast<std::size_t>(i)]));
        for (int& source : inputs[static_cast<std::size_t>(i)]) {
            std::cin >> source;
            if (source < 0 || source >= i) return 0;
        }
        std::cin >> outBytes[static_cast<std::size_t>(i)];
        lastUse[static_cast<std::size_t>(i)] = i;
    }

    for (int i = 0; i < n; ++i) {
        for (int source : inputs[static_cast<std::size_t>(i)]) {
            ++consumerCount[static_cast<std::size_t>(source)];
            lastUse[static_cast<std::size_t>(source)] =
                std::max(lastUse[static_cast<std::size_t>(source)], i);
        }
    }
    for (int i = 0; i < n; ++i) {
        if (consumerCount[static_cast<std::size_t>(i)] == 0) {
            lastUse[static_cast<std::size_t>(i)] = n - 1;
        }
    }

    int fusedEdges = 0;
    for (int i = 0; i < n; ++i) {
        if (inputCount[static_cast<std::size_t>(i)] != 1) continue;
        const int producer = inputs[static_cast<std::size_t>(i)][0];
        if (fusible[static_cast<std::size_t>(producer)] == 1 &&
            fusible[static_cast<std::size_t>(i)] == 1 &&
            consumerCount[static_cast<std::size_t>(producer)] == 1) {
            ++fusedEdges;
        }
    }

    std::int64_t totalOut = 0;
    int buffers = 0;
    for (int i = 0; i < n; ++i) {
        totalOut += outBytes[static_cast<std::size_t>(i)];
        if (outBytes[static_cast<std::size_t>(i)] > 0) ++buffers;
    }

    std::int64_t peak = 0;
    for (int step = 0; step < n; ++step) {
        std::int64_t live = 0;
        for (int node = 0; node < n; ++node) {
            if (node <= step && step <= lastUse[static_cast<std::size_t>(node)]) {
                live += outBytes[static_cast<std::size_t>(node)];
            }
        }
        peak = std::max(peak, live);
    }

    const std::int64_t permille =
        totalOut > 0 ? peak * 1000 / totalOut : 0;

    std::cout << "nodes: " << n << '\\n';
    std::cout << "kernels: " << (n - fusedEdges) << '\\n';
    std::cout << "fused_edges: " << fusedEdges << '\\n';
    std::cout << "buffers: " << buffers << '\\n';
    std::cout << "peak_live: " << peak << '\\n';
    std::cout << "total_out: " << totalOut << '\\n';
    std::cout << "peak_permille: " << permille << '\\n';
    return 0;
}`,
      hint: "先给每个节点设 lastUse 为自身编号，遍历输入时取消费者编号的最大值；没有消费者的节点是图输出，必须把 lastUse 改成 n - 1。峰值扫描的是每个时刻同时存活的字节，不是总字节。",
      success: "你已经能把一张图压成更少的 kernel 并算出内存下界。下一关处理磁盘上的权重：对齐、布局与校验。",
      tests: [
        {
          name: "四节点链",
          stdin: "4\n1 0 100\n1 1 0 100\n1 1 1 100\n0 1 2 8\n",
          expected:
            "nodes: 4\nkernels: 2\nfused_edges: 2\nbuffers: 4\npeak_live: 200\ntotal_out: 308\npeak_permille: 649\n",
        },
        {
          name: "一个生产者两个消费者",
          stdin: "3\n1 0 64\n1 1 0 32\n1 1 0 32\n",
          expected:
            "nodes: 3\nkernels: 3\nfused_edges: 0\nbuffers: 3\npeak_live: 128\ntotal_out: 128\npeak_permille: 1000\n",
        },
        {
          name: "多输入阻断融合",
          stdin: "3\n1 0 16\n1 0 16\n1 2 0 1 4\n",
          expected:
            "nodes: 3\nkernels: 3\nfused_edges: 0\nbuffers: 3\npeak_live: 36\ntotal_out: 36\npeak_permille: 1000\n",
        },
        {
          name: "综合：菱形分支与零字节视图",
          stdin: "5\n1 0 40\n1 1 0 0\n1 1 0 24\n1 1 1 12\n0 2 2 3 8\n",
          expected:
            "nodes: 5\nkernels: 4\nfused_edges: 1\nbuffers: 4\npeak_live: 64\ntotal_out: 84\npeak_permille: 761\n",
        },
        {
          name: "综合：长链尾部输出",
          stdin: "6\n1 0 100\n1 1 0 50\n1 1 1 25\n1 1 2 0\n1 1 3 75\n0 1 4 10\n",
          expected:
            "nodes: 6\nkernels: 2\nfused_edges: 4\nbuffers: 5\npeak_live: 150\ntotal_out: 260\npeak_permille: 576\n",
        },
      ],
    },
    quiz: [
      {
        q: "判定一条边可以融合时，为什么要求生产者只有一个消费者？",
        options: [
          "否则生产者的中间结果仍要被另一分支使用，融合后反而要额外保留",
          "因为多消费者的节点无法拓扑排序",
          "因为融合只能发生在链表结构上",
          "否则消费者会变成多输入节点",
        ],
        answer: 0,
        explanation:
          "融合的前提是中间张量不再落地。如果生产者还有别的消费者，那份中间结果仍然必须存在，融合并不能省掉它，反而会让依赖关系更难表达。",
      },
      {
        q: "总输出字节为 500、峰值为 200，说明什么？",
        options: [
          "缓冲区在时间上大量重叠，几乎没有复用",
          "缓冲区生存区间重叠很少，峰值只有总和的两成左右",
          "内存规划失败，峰值必须等于总和",
          "有 300 字节的缓冲区从未被使用",
        ],
        answer: 1,
        explanation:
          "峰值与总和的差距来自生存区间不重叠：前面的缓冲区在后面的缓冲区出生前就已释放。比值约 400 千分比，说明复用效果很好，而不是规划失败。",
      },
    ],
    interview: [
      {
        q: "图编译器如何计算一张推理图的峰值内存？",
        a: "先为每个缓冲区确定生存区间：从生产者执行时开始，到最后一次被消费者使用的时刻结束。没有消费者的图输出要一直活到结束，零字节视图不占缓冲区但要保留依赖。然后按拓扑序逐步扫描，在每个时刻累加所有存活缓冲区的大小，取最大值即为峰值。若要做地址复用，再按首次适配或最佳适配把释放出的区间分配给新缓冲区，实际占用可能比按区间求和更低。",
      },
      {
        q: "自动算子融合在什么情况下应当被禁止？",
        a: "涉及跨元素通信的算子要先论证数值等价，归约、Softmax、LayerNorm 融合会改变累加顺序，浮点结果可能出现末位差异；原地更新或带副作用的算子融合会破坏别名语义；多消费者分支融合会让中间张量不得不保留，收益为负；张量很大且计算已经占主导时，融合只会增加寄存器压力和编译复杂度。工程上通常维护一份白名单，只对逐元素链做自动融合。",
      },
    ],
  },
  {
    id: "capstone-model-loader",
    trackId: "capstone",
    chapter: "49 / 端到端挑战",
    title: "挑战：模型权重加载器的布局与校验",
    subtitle: "把 header 里的名字、dtype 与形状翻译成字节区间，再用对齐规则核对偏移。",
    difficulty: 3,
    minutes: 22,
    tags: ["safetensors", "dtype", "alignment", "layout", "校验"],
    objectives: [
      "按 dtype 宽度与形状乘积计算每个张量的字节数",
      "用 64 字节对齐规则推出顺序布局的期望偏移",
      "通过偏移比对识别错位、未对齐与损坏的头部信息",
    ],
    concepts: [
      {
        type: "p",
        text: "现代权重文件通常由头部与载荷两段组成。头部描述每个张量的名字、dtype、形状与字节区间，载荷是紧挨着的原始数据。加载器先解析头部，算出每个张量的字节数，再按顺序把它们排成一段连续的地址空间。布局算错不会立刻崩溃，却会让某个权重读到另一个张量的数据，表现为模型输出整体偏移。",
      },
      {
        type: "p",
        text: "字节数等于元素个数乘以 dtype 宽度。形状的乘积是元素个数，rank 为 0 的标量按 1 个元素处理；只要有一维为 0，整个张量就是 0 字节，但仍要在布局里占一个位置。dtype 宽度必须查表而不是猜：F32 是 4 字节，F16 是 2 字节，I8 是 1 字节，混合精度模型里三种会同时出现。",
      },
      {
        type: "code",
        title: "顺序布局与 64 字节对齐",
        code: `std::int64_t cursor = 0;
for (Tensor& tensor : tensors) {
    cursor = alignUp(cursor, 64);
    tensor.expected = cursor;
    cursor += tensor.bytes;
}
const std::int64_t total = alignUp(cursor, 64);`,
      },
      {
        type: "table",
        headers: ["dtype", "每元素字节", "典型用途", "注意事项"],
        rows: [
          ["F32", "4", "权重、激活、归一化参数", "精度高，体积最大"],
          ["F16", "2", "半精度权重与 KV", "需确认硬件是否原生支持"],
          ["I8", "1", "量化权重", "常配零点与 scale 使用"],
        ],
      },
      {
        type: "p",
        text: "64 字节对齐来自硬件：一条缓存行通常是 64 字节，SIMD 加载也偏好按向量宽度对齐。张量起点对齐后，一次读取不会跨两条缓存行，DMA 与向量化内核都能少一次边界处理。对齐的代价是张量之间出现填充字节，这些字节不属于任何张量，只负责把下一个起点推到 64 的整数倍。",
      },
      {
        type: "p",
        text: "载荷字节数是所有张量字节数之和，文件总长度是最后一次对齐后的游标。两者之差就是全部填充：既包括张量之间的对齐空洞，也包括文件末尾补齐到 64 字节的尾部。用总长度减去载荷，能快速判断头部声明的布局是否自洽；差值为负说明有张量越界，差值异常大则可能漏算了共享权重。",
      },
      {
        type: "p",
        text: "头部声明的偏移必须与计算出的期望偏移一致。不一致有三种常见来源：文件被截断或拼接、头部版本与加载器不匹配、写入端使用了不同的对齐粒度。加载器不能只信声明值，也不能只信自己的计算，而要把两者比对，把不一致的条数报出来，让上层决定是拒绝加载还是回退到重新下载。",
      },
      {
        type: "code",
        title: "比对声明值与期望值",
        code: `int mismatches = 0;
int unaligned = 0;
for (const Tensor& tensor : tensors) {
    if (tensor.declared != tensor.expected) ++mismatches;
    if (tensor.declared % 64 != 0) ++unaligned;
}`,
      },
      {
        type: "p",
        text: "除了偏移，还要检查区间是否重叠。若声明偏移单调递增且每个长度非负，区间自然不重叠；一旦出现后面的张量指回前面的区间，两个张量就会共享同一段内存，反量化或转置时互相踩踏，最后表现为难以复现的数值错误。健壮的加载器会把重叠视为致命错误，直接拒绝加载。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "形状乘积可能溢出",
        text: "形状来自外部文件，不能假设它合理。三个 4096 维相乘已经超过 680 亿，用 32 位整数会回绕成一个小正数，字节数算少后布局整体错位。计算元素个数与字节数都要用 64 位整数，并检查每一维非负。",
      },
      {
        type: "p",
        text: "真实加载器通常不把权重读进临时缓冲再拷贝，而是把文件映射进地址空间，让张量直接指向映射区。这时对齐更重要：未对齐的起点会让向量化加载退化为逐字节，甚至在某些加速器上直接报错。布局计算因此不是形式检查，而是性能与正确性的共同前提。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "标量与零尺寸都要覆盖",
        text: "rank 为 0 的标量元素个数是 1，不是 0；某一维为 0 的张量字节数是 0，但仍参与顺序布局。两类边界都不常出现在主干网络里，却经常出现在偏置、掩码与可选分支中，测试必须显式覆盖。",
      },
    ],
    deepDive: [
      { type: "h", text: "从读到映射：零拷贝加载" },
      {
        type: "p",
        text: "最直接的加载方式是 read 整个文件到堆上，再把每个张量拷贝到自己的缓冲区。这需要两份内存，启动时间也随模型变大线性增长。更好的做法是 mmap：把文件映射到进程地址空间，张量直接指向映射区，加载几乎瞬时完成，物理页由缺页中断按需调入。首次前向会触发大量缺页，但之后权重就常驻页缓存。",
      },
      {
        type: "p",
        text: "零拷贝把对齐问题推到了前台。映射区起点按页对齐，但张量起点只保证 64 字节对齐；如果加速器要求 256 字节对齐，加载器需要在布局阶段就把粒度改大，或者退化为拷贝到对齐缓冲区。另一个代价是文件不能在映射期间被修改或删除，否则会触发未定义行为。安全上还要限制头部大小与张量数量，避免恶意文件用超大形状触发整数溢出或耗尽内存；解析头部时先校验总长度与每个区间，再决定是否映射载荷，任何越界都应作为错误返回。",
      },
    ],
    exercise: {
      title: "计算权重布局并核对偏移",
      brief:
        "读取若干张量的名字、dtype、形状与声明偏移，按 64 字节对齐顺序布局，输出每个张量的期望偏移、字节数以及整体校验统计。",
      requirements: [
        "第一行读取张量数 n，随后 n 行读取 name、dtype、rank 与 rank 个维度，最后读取 declared_offset",
        "dtype 仅取 F32、F16、I8，宽度分别为 4、2、1 字节",
        "元素个数为各维乘积，rank 为 0 时按 1 处理；字节数等于元素个数乘宽度",
        "布局按输入顺序进行，每个张量起点先对齐到 64 字节，全部结束后总长度也补齐到 64 字节",
        "输出 layout: 后逐行输出 name 期望偏移 字节数，再输出 payload、total、padding",
        "最后输出 mismatches（声明值不等于期望值）与 unaligned（声明值不是 64 的倍数）",
      ],
      starter: `#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

struct Tensor {
    std::string name;
    std::string dtype;
    int rank = 0;
    std::vector<std::int64_t> dims;
    std::int64_t declared = 0;
    std::int64_t bytes = 0;
    std::int64_t expected = 0;
};

std::int64_t alignUp(std::int64_t value, std::int64_t alignment) {
    return (value + alignment - 1) / alignment * alignment;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Tensor> tensors(static_cast<std::size_t>(n));
    for (Tensor& tensor : tensors) {
        std::cin >> tensor.name >> tensor.dtype >> tensor.rank;
        tensor.dims.resize(static_cast<std::size_t>(tensor.rank));
        for (std::int64_t& dim : tensor.dims) std::cin >> dim;
        std::cin >> tensor.declared;
    }

    // 实现路线：
    // 1. 按 dtype 查宽度，用维度的乘积算出每个张量的字节数。
    // 2. 顺序布局，起点先对齐 64 字节，结束后把总长度也补齐。
    // 3. 比对声明偏移，统计未对齐条数，按格式输出。
    return 0;
}`,
      solution: `#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

struct Tensor {
    std::string name;
    std::string dtype;
    int rank = 0;
    std::vector<std::int64_t> dims;
    std::int64_t declared = 0;
    std::int64_t bytes = 0;
    std::int64_t expected = 0;
};

std::int64_t alignUp(std::int64_t value, std::int64_t alignment) {
    return (value + alignment - 1) / alignment * alignment;
}

std::int64_t dtypeWidth(const std::string& dtype) {
    if (dtype == "F32") return 4;
    if (dtype == "F16") return 2;
    if (dtype == "I8") return 1;
    return 0;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    if (n < 0) return 0;

    std::vector<Tensor> tensors(static_cast<std::size_t>(n));
    for (Tensor& tensor : tensors) {
        std::cin >> tensor.name >> tensor.dtype >> tensor.rank;
        if (tensor.rank < 0) return 0;
        tensor.dims.resize(static_cast<std::size_t>(tensor.rank));
        for (std::int64_t& dim : tensor.dims) {
            std::cin >> dim;
            if (dim < 0) return 0;
        }
        std::cin >> tensor.declared;

        const std::int64_t width = dtypeWidth(tensor.dtype);
        if (width == 0) return 0;
        std::int64_t count = 1;
        for (std::int64_t dim : tensor.dims) count *= dim;
        tensor.bytes = count * width;
    }

    std::int64_t cursor = 0;
    for (Tensor& tensor : tensors) {
        cursor = alignUp(cursor, 64);
        tensor.expected = cursor;
        cursor += tensor.bytes;
    }
    const std::int64_t total = alignUp(cursor, 64);

    std::int64_t payload = 0;
    int mismatches = 0;
    int unaligned = 0;
    for (const Tensor& tensor : tensors) {
        payload += tensor.bytes;
        if (tensor.declared != tensor.expected) ++mismatches;
        if (tensor.declared % 64 != 0) ++unaligned;
    }

    std::cout << "layout:\\n";
    for (const Tensor& tensor : tensors) {
        std::cout << tensor.name << ' ' << tensor.expected << ' ' << tensor.bytes << '\\n';
    }
    std::cout << "payload: " << payload << '\\n';
    std::cout << "total: " << total << '\\n';
    std::cout << "padding: " << (total - payload) << '\\n';
    std::cout << "mismatches: " << mismatches << '\\n';
    std::cout << "unaligned: " << unaligned << '\\n';
    return 0;
}`,
      hint: "按输入顺序布局，每个张量先对齐再取偏移，字节数为 0 的张量不推进游标但仍占一个位置。总长度最后要再对齐一次。mismatches 与 unaligned 统计的都是头部声明值，不是期望值。",
      success: "你已经能把一个权重文件从头部解析到字节区间。最后一关站到服务侧：把一串请求排进有限的执行槽位。",
      tests: [
        {
          name: "两个张量的顺序布局",
          stdin: "2\nw1 F32 2 3 4 0\nw2 F16 2 4 5 64\n",
          expected:
            "layout:\nw1 0 48\nw2 64 40\npayload: 88\ntotal: 128\npadding: 40\nmismatches: 0\nunaligned: 0\n",
        },
        {
          name: "标量、向量与零尺寸",
          stdin: "3\nscalar F32 0 0\nvec I8 1 10 64\nempty F32 2 0 4 128\n",
          expected:
            "layout:\nscalar 0 4\nvec 64 10\nempty 128 0\npayload: 14\ntotal: 128\npadding: 114\nmismatches: 0\nunaligned: 0\n",
        },
        {
          name: "偏移不匹配",
          stdin: "2\nw F32 2 2 2 0\nb F16 1 4 0\n",
          expected:
            "layout:\nw 0 16\nb 64 8\npayload: 24\ntotal: 128\npadding: 104\nmismatches: 1\nunaligned: 0\n",
        },
        {
          name: "综合：错位与未对齐并存",
          stdin: "4\na F32 2 3 3 0\nb F16 2 4 4 40\nc I8 3 2 3 4 64\nd F32 1 5 128\n",
          expected:
            "layout:\na 0 36\nb 64 32\nc 128 24\nd 192 20\npayload: 112\ntotal: 256\npadding: 144\nmismatches: 3\nunaligned: 1\n",
        },
        {
          name: "综合：大块权重与标量尾部",
          stdin: "4\nblk0 F16 2 64 128 0\nblk1 I8 2 128 256 16384\nblk2 F32 2 16 16 49152\nblk3 F16 0 128000\n",
          expected:
            "layout:\nblk0 0 16384\nblk1 16384 32768\nblk2 49152 1024\nblk3 50176 2\npayload: 50178\ntotal: 50240\npadding: 62\nmismatches: 1\nunaligned: 0\n",
        },
      ],
    },
    quiz: [
      {
        q: "rank 为 0 的张量与某一维为 0 的张量，字节数分别是多少？",
        options: [
          "都是 0",
          "前者为 dtype 宽度，后者为 0",
          "前者为 0，后者为 dtype 宽度",
          "都等于 dtype 宽度",
        ],
        answer: 1,
        explanation:
          "rank 为 0 是标量，元素个数按 1 处理，字节数等于 dtype 宽度；只要形状里有一维为 0，元素个数就是 0，字节数也为 0。两者都仍参与布局，不能从张量列表里删掉。",
      },
      {
        q: "总长度为 128、载荷为 88，差值 40 表示什么？",
        options: [
          "有 40 字节权重丢失",
          "对齐填充与文件尾部补齐的总和",
          "有 40 个张量未加载",
          "dtype 宽度算错了",
        ],
        answer: 1,
        explanation:
          "总长度是布局结束并补齐到 64 字节后的结果，载荷是所有张量字节数之和，两者之差就是张量之间的对齐空洞与末尾补齐。它不代表数据丢失，只代表为了对齐付出的空间。",
      },
    ],
    interview: [
      {
        q: "设计一个权重加载器，你会校验哪些不变量？",
        a: "第一，字节数与形状、dtype 宽度一致，所有维度非负且乘积用 64 位计算；第二，偏移按 64 字节对齐且单调递增，区间不重叠；第三，总长度覆盖最后一个张量的末尾并补齐到对齐粒度；第四，头部声明的偏移与按顺序计算出的期望值一致，不一致的条数要能报出来；第五，文件实际长度与头部声明一致，防止截断。加载后再用少量张量做校验和，确认字节序与内容没有错位。",
      },
      {
        q: "为什么很多推理引擎选择 mmap 而不是把权重读进堆内存？",
        a: "mmap 把文件映射到地址空间，张量直接指向映射区，省掉一次完整拷贝和一份等大的堆内存，启动时间几乎与模型大小无关。物理页由缺页中断按需调入，多个进程还能共享同一份页缓存。代价是首次访问有缺页开销，文件在映射期间不能被修改或删除，而且对齐要求更严格：张量起点不满足向量对齐时，内核会退化甚至报错。",
      },
    ],
  },
  {
    id: "capstone-infer-server",
    trackId: "capstone",
    chapter: "50 / 端到端挑战",
    title: "挑战：推理服务的连续批处理调度",
    subtitle: "把请求排进有限的执行槽位，用 makespan、等待时间与利用率衡量调度策略。",
    difficulty: 3,
    minutes: 28,
    tags: ["continuous batching", "scheduler", "latency", "makespan", "吞吐"],
    objectives: [
      "用槽位模型模拟请求在有限并发下的完成顺序",
      "对比静态批处理与连续批处理的 makespan 差异",
      "用等待时间、空闲槽位与利用率解释调度质量",
    ],
    concepts: [
      {
        type: "p",
        text: "推理服务同时被两个指标拉扯：吞吐要高，尾延迟要低。请求的长度差异很大，短请求可能只要十几个 token，长请求要几百个。静态批处理把一批请求绑在一起，必须等最慢的那个结束才能开始下一批，短请求的槽位在等待中空转，GPU 的利用率被拉低。",
      },
      {
        type: "p",
        text: "连续批处理把调度粒度从请求级降到迭代级：每一步只处理当前活跃的请求，谁先生成就让出槽位，新请求立刻补进来。这样不同长度的请求可以同时在跑，短请求完成即释放，长请求继续占用自己的槽位。GPU 上每一轮迭代都重新组批，因此也叫 iteration-level scheduling。",
      },
      {
        type: "code",
        title: "最早空闲槽位优先",
        code: `std::vector<std::int64_t> freeAt(slots, 0);
for (const Request& request : requests) {
    int best = 0;
    for (int slot = 1; slot < slots; ++slot)
        if (freeAt[slot] < freeAt[best]) best = slot;

    const std::int64_t start = freeAt[best];
    const std::int64_t finish = start + request.duration;
    freeAt[best] = finish;
    totalWait += start;
    makespan = std::max(makespan, finish);
}`,
      },
      {
        type: "table",
        headers: ["策略", "组批时机", "短请求等待", "实现复杂度"],
        rows: [
          ["静态批", "整批开始前", "等最慢请求", "最低"],
          ["动态批", "固定时间窗", "等窗口结束", "中等"],
          ["连续批", "每次迭代", "有空槽即可进入", "最高"],
        ],
      },
      {
        type: "p",
        text: "把服务抽象成槽位模型后，makespan 就是最后一个请求的完成时刻，等待时间是每个请求开始时刻之和，忙碌时间等于所有请求时长之和，空闲时间等于槽位数乘 makespan 再减去忙碌时间。这四个量足以比较不同调度策略，而不必真的跑一次推理。",
      },
      {
        type: "p",
        text: "最早空闲槽位优先是一种列表调度：每个请求到来时，放进最先空出来的槽位。它不需要预知未来，实现简单，在请求长度差异不大时接近最优；长度差异极大时，长请求可能一开始就占住一个槽位，导致后面所有短请求都挤在其余槽位上排队。真实调度器会结合优先级、截止时间与抢占来修正这一点。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "批越大不一定越好",
        text: "增大批能提升吞吐，但每个请求的 KV 缓存线性增长，显存会先耗尽；同时一批里最慢的请求决定整批延迟，尾延迟随批大小上升。服务端通常按显存与延迟目标反推最大批，而不是无脑调大。",
      },
      {
        type: "code",
        title: "统计空闲与利用率",
        code: `const std::int64_t idle = slots * makespan - busy;
const std::int64_t utilization =
    makespan > 0 ? busy * 1000 / (slots * makespan) : 0;`,
      },
      {
        type: "p",
        text: "静态批处理的 makespan 可以直接算出来：按输入顺序每 slots 个请求一组，每组耗时等于组内最长请求，所有组相加。它的浪费来自组内锁步：短请求必须陪跑最长的那个。连续批处理则让短请求提前释放槽位，理论上 makespan 更接近总忙碌时间除以槽位数。",
      },
      {
        type: "p",
        text: "平均等待时间会掩盖长尾。十个请求里九个立即开始、一个等了两百个 tick，平均值仍然很好看，但用户体验由那个长尾决定。生产系统会看 p95 与 p99，甚至单独统计超时率。练习里输出总等待与平均值，是为了先建立可复现的基线，再扩展到分位数。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用整数 tick 消除浮点噪声",
        text: "把每个 token 抽象成一个时间单位，所有中间量都是整数，比较与排序不会出现浮点误差。只有平均等待需要输出三位小数，用整数相除再定点格式化即可，结果在不同平台上完全一致。",
      },
    ],
    deepDive: [
      { type: "h", text: "从 Orca 到今天的连续批处理" },
      {
        type: "p",
        text: "连续批处理的思想在 Orca 系统里被系统化：调度器以迭代为单位组批，已完成的序列立即退出，新序列在下一步加入，并用 selective batching 处理不同序列长度不同的注意力。它把 GPU 的闲置时间从请求级压缩到迭代级，吞吐提升主要来自这里，而不是更快的算子。",
      },
      {
        type: "p",
        text: "代价是调度与内存管理更复杂。每一步都要重新决定批内成员，KV 缓存必须能动态分配与回收，分页机制因此成为标配；抢占与换出还要保证公平性与正确性。批内成员频繁变化也让内核形状不固定，编译期优化空间变小，需要用变长内核或填充来兜底。今天的服务框架还会把 prefill 与 decode 拆开调度：prefill 请求优先插入，decode 请求按步推进，必要时对长 prefill 做分块以避免卡住整批。目标始终是同一个：让昂贵的加速器尽量不空转，同时把尾延迟控制在可接受范围内。",
      },
    ],
    exercise: {
      title: "模拟连续批处理与静态批对比",
      brief:
        "读取请求数与槽位数，以及每个请求的 prompt 与生成长度，按最早空闲槽位优先模拟连续批处理，并与静态分组批处理对比。",
      requirements: [
        "第一行读取请求数 n 与槽位数 slots，随后 n 行读取 prompt 与 gen",
        "每个请求的时长 = prompt + gen，所有请求在时刻 0 到达，按输入顺序调度",
        "连续批：每次选择最早空闲的槽位，平局取编号更小者，开始时刻为该槽位空闲时刻",
        "静态批：按输入顺序每 slots 个请求一组，每组耗时取组内最大时长，组间串行",
        "输出 makespan、static、speedup_permille、total_wait、avg_wait、busy、idle、util_permille 八行",
        "speedup_permille = static × 1000 除以 makespan；avg_wait 保留三位小数；util_permille = busy × 1000 除以 slots × makespan",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0, slots = 0;
    if (!(std::cin >> n >> slots)) return 0;

    std::vector<std::int64_t> duration(static_cast<std::size_t>(n), 0);
    for (int i = 0; i < n; ++i) {
        std::int64_t prompt = 0, gen = 0;
        std::cin >> prompt >> gen;
        duration[static_cast<std::size_t>(i)] = prompt + gen;
    }

    // 实现路线：
    // 1. 维护每个槽位的空闲时刻，按输入顺序挑最早空闲者。
    // 2. 累计开始时刻与忙碌时长，得到 makespan 与等待总和。
    // 3. 按 slots 分组计算静态批 makespan，再补全八行输出。
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0, slots = 0;
    if (!(std::cin >> n >> slots)) return 0;
    if (n < 0 || slots <= 0) return 0;

    std::vector<std::int64_t> duration(static_cast<std::size_t>(n), 0);
    for (int i = 0; i < n; ++i) {
        std::int64_t prompt = 0, gen = 0;
        std::cin >> prompt >> gen;
        if (prompt < 0 || gen < 0) return 0;
        duration[static_cast<std::size_t>(i)] = prompt + gen;
    }

    std::vector<std::int64_t> freeAt(static_cast<std::size_t>(slots), 0);
    std::int64_t makespan = 0;
    std::int64_t totalWait = 0;
    std::int64_t busy = 0;

    for (int i = 0; i < n; ++i) {
        int best = 0;
        for (int slot = 1; slot < slots; ++slot) {
            if (freeAt[static_cast<std::size_t>(slot)] <
                freeAt[static_cast<std::size_t>(best)]) {
                best = slot;
            }
        }
        const std::int64_t start = freeAt[static_cast<std::size_t>(best)];
        const std::int64_t finish = start + duration[static_cast<std::size_t>(i)];
        freeAt[static_cast<std::size_t>(best)] = finish;
        totalWait += start;
        busy += duration[static_cast<std::size_t>(i)];
        makespan = std::max(makespan, finish);
    }

    std::int64_t staticMakespan = 0;
    for (int base = 0; base < n; base += slots) {
        const int end = std::min(n, base + slots);
        std::int64_t groupMax = 0;
        for (int i = base; i < end; ++i) {
            groupMax = std::max(groupMax, duration[static_cast<std::size_t>(i)]);
        }
        staticMakespan += groupMax;
    }

    const std::int64_t idle = slots * makespan - busy;
    const std::int64_t utilization =
        makespan > 0 ? busy * 1000 / (slots * makespan) : 0;
    const std::int64_t speedup =
        makespan > 0 ? staticMakespan * 1000 / makespan : 0;
    const double averageWait =
        n > 0 ? static_cast<double>(totalWait) / n : 0.0;

    std::cout << "makespan: " << makespan << '\\n';
    std::cout << "static: " << staticMakespan << '\\n';
    std::cout << "speedup_permille: " << speedup << '\\n';
    std::cout << "total_wait: " << totalWait << '\\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "avg_wait: " << averageWait << '\\n';
    std::cout << std::defaultfloat;
    std::cout << "busy: " << busy << '\\n';
    std::cout << "idle: " << idle << '\\n';
    std::cout << "util_permille: " << utilization << '\\n';
    return 0;
}`,
      hint: "选槽位时用严格小于比较，平局自然保留更小的编号。makespan 是最后一个完成时刻，不是忙碌时间之和。静态批按 slots 个一组取最大值再相加，不能把整串请求一次取最大。util_permille 的分母是 slots 乘 makespan。",
      success: "你已经能用一个可复现的槽位模型比较调度策略，并把吞吐、等待与利用率拆开看。回到任意一关，重新审视那些曾经只会背的公式，现在都能落到具体数字上。",
      tests: [
        {
          name: "四请求两槽位",
          stdin: "4 2\n5 0\n3 0\n8 0\n2 0\n",
          expected:
            "makespan: 11\nstatic: 13\nspeedup_permille: 1181\ntotal_wait: 8\navg_wait: 2.000\nbusy: 18\nidle: 4\nutil_permille: 818\n",
        },
        {
          name: "单请求单槽位",
          stdin: "1 1\n7 0\n",
          expected:
            "makespan: 7\nstatic: 7\nspeedup_permille: 1000\ntotal_wait: 0\navg_wait: 0.000\nbusy: 7\nidle: 0\nutil_permille: 1000\n",
        },
        {
          name: "平均等待的三位小数",
          stdin: "3 2\n10 0\n1 0\n1 0\n",
          expected:
            "makespan: 10\nstatic: 11\nspeedup_permille: 1100\ntotal_wait: 1\navg_wait: 0.333\nbusy: 12\nidle: 8\nutil_permille: 600\n",
        },
        {
          name: "综合：七个请求与三槽位",
          stdin: "7 3\n6 2\n4 4\n10 0\n2 2\n8 4\n1 1\n5 0\n",
          expected:
            "makespan: 20\nstatic: 27\nspeedup_permille: 1350\ntotal_wait: 38\navg_wait: 5.429\nbusy: 49\nidle: 11\nutil_permille: 816\n",
        },
        {
          name: "综合：八请求四槽位的平局选择",
          stdin: "8 4\n1 1\n3 0\n2 3\n4 1\n0 2\n6 2\n1 0\n2 2\n",
          expected:
            "makespan: 11\nstatic: 13\nspeedup_permille: 1181\ntotal_wait: 14\navg_wait: 1.750\nbusy: 30\nidle: 14\nutil_permille: 681\n",
        },
      ],
    },
    quiz: [
      {
        q: "连续批处理相对静态批处理的主要收益来自哪里？",
        options: [
          "单次矩阵乘的算力更高",
          "请求完成后立即释放槽位，新请求不必等整批结束",
          "权重可以被压缩得更小",
          "每个请求的生成长度变短",
        ],
        answer: 1,
        explanation:
          "连续批处理把调度粒度降到迭代级，短请求完成即让位，长请求继续推进，槽位空转时间显著减少。它不改变单个请求的计算量，也不改变单次矩阵乘的效率。",
      },
      {
        q: "某次模拟得到 util_permille 为 600，说明什么？",
        options: [
          "有 60% 的请求超时",
          "槽位在 60% 的时间里处于忙碌状态",
          "峰值显存占 60%",
          "makespan 是总忙碌时间的 60%",
        ],
        answer: 1,
        explanation:
          "util_permille 是忙碌槽位时间除以总槽位时间的千分比，600 表示平均有 60% 的槽位在干活，剩余 40% 是空闲。它与超时率、显存占用都不是一回事。",
      },
    ],
    interview: [
      {
        q: "如何在不实际部署的情况下比较两种调度策略的优劣？",
        a: "把服务抽象成槽位模型：每个请求有到达时刻与时长，调度器决定它进入哪个槽位、何时开始。用同一组请求轨迹分别模拟两种策略，比较 makespan、平均等待、尾延迟与槽位利用率。轨迹要覆盖短请求为主、长请求为主、以及长短混合三类分布，并固定随机种子保证可复现。模拟不能替代真实测量，但能快速排除明显更差的策略，并给出线上压测的预期区间。",
      },
      {
        q: "连续批处理在工程上有哪些代价，如何缓解？",
        a: "调度与内存管理复杂度上升：每一步都要重组批，KV 缓存要能动态分配回收，因此需要分页与块表；不同长度的请求混在一起，内核形状不固定，需要变长内核或填充；抢占与换出会带来额外的拷贝与延迟。缓解手段包括分页 KV、按显存与延迟目标限制最大批、对长 prefill 分块、把 prefill 与 decode 分节点部署，以及为尾延迟设置超时与降级策略。",
      },
    ],
  },
];
