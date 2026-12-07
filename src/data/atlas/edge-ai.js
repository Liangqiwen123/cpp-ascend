// Native Atlas · 端侧 AI（Edge AI）领域主题
//
// 结构约定（供 atlas 渲染层消费）：
//   topic   : { id, domainId, module, title, subtitle, minutes, difficulty, tags,
//               keyPoints, sections, interview, quiz }
//   section : { type: "h" | "p" | "code" | "callout" | "table" | "list", ... }
//             h/p 用 text；code 用 title/language/code；
//             callout 用 tone("tip"|"warn"|"info")/title/text；
//             table 用 headers/rows；list 用 items
//   interview: { q, a, level: "高频" | "进阶" | "系统" }
//   quiz    : { q, options[4], answer: 0..3, explanation }

export const EDGE_AI_TOPICS = [
  {
    id: "ondevice-landscape",
    domainId: "edge-ai",
    module: "模型与算子",
    title: "端侧 AI 的全景与约束",
    subtitle: "先算清延迟、功耗与成本的账，再决定模型该长什么样。",
    minutes: 38,
    difficulty: 2,
    tags: ["on-device", "LiteRT", "ExecuTorch", "cloud-edge", "latency"],
    keyPoints: [
      "端侧收益来自延迟、隐私、带宽与边际成本，而不是更高的峰值算力",
      "帧预算与功耗预算先于模型选型，30fps 场景留给模型的通常只有 8–12ms",
      "引擎差异体现在算子覆盖、量化表达与委托边界，而非能否跑通",
      "云边协同必须内置断网、弱网、云端超时三种降级路径",
      "机型碎片化用能力探测加服务端配置解决，不要维护机型白名单",
    ],
    sections: [
      {
        type: "h",
        text: "场景先于模型：把预算写成数字",
      },
      {
        type: "p",
        text: "端侧 AI 不是把云端模型原样塞进手机，而是在一条被功耗、内存和帧率同时锁死的链路上重新做取舍。以相机预览为例，30fps 意味着每帧只有 33.3ms 总预算，Sensor 出图、3A、美颜与编码已经占去大半，模型真正可用的往往只有 8–12ms；语音唤醒则要求常驻监听在 2–5ms 内完成单帧推理，平均功耗压到 10mW 以下，否则待机续航会被“随时在线”吃掉。把这些数字先写进设计文档，再决定模型宽度、输入分辨率与量化位宽，顺序不能颠倒。反过来做——先选一个榜单最强的模型再想办法塞进预算——几乎一定会以降帧、裁分辨率或砍功能收场。高刷屏上 60fps 的预算只剩 16.7ms，同一模型必须再砍一半算力，这也是许多实时特效只在 30fps 模式下开放的原因。",
      },
      {
        type: "p",
        text: "端侧收益可以拆成四类。延迟：本地推理没有 RTT、没有排队，交互式场景的体感差异最明显；隐私：原始帧、语音与键盘输入不出设备，天然符合数据最小化原则；带宽：1080p 视频即使压缩后每秒也有数 MB，全程上传既费电又费流量；边际成本：云端按调用计费，端侧在装机后趋近于零。四类收益的权重因产品而异——相册检索看重隐私与成本，实时字幕看重延迟，离线翻译则三者都不能妥协。代价同样具体：包体每增加 10MB 安装转化率就会下降，常驻模型占用私有内存容易被后台查杀，持续推理让 SoC 进入高功耗区间，机身发热后触发降频，延迟反而变长。所以收益评估要同时列出四项收益与五项成本，任何一项不及预期，都应该回到混合方案重新分配。",
      },
      {
        type: "table",
        headers: ["引擎", "输入格式", "主要后端", "强项", "主要约束"],
        rows: [
          ["LiteRT / TFLite", ".tflite（flatbuffer）", "CPU、GPU、NNAPI、厂商 delegate", "mmap 加载、包体小、生态成熟", "动态 shape 与复杂控制流较弱"],
          ["ONNX Runtime Mobile", ".onnx（protobuf）", "XNNPACK、NNAPI、CoreML、QNN", "算子覆盖广、EP 机制清晰", "包体与初始化时间偏大"],
          ["ExecuTorch", ".pte（flatbuffer）", "XNNPACK、CoreML、MPS、QNN", "与 PyTorch 同构、导出链路短", "算子覆盖仍在补齐"],
          ["Core ML", ".mlpackage", "CPU、GPU、ANE", "Apple 平台能效最好", "仅 Apple，算子白名单受限"],
          ["厂商 SDK", "QNN context 等私有格式", "Hexagon HTP、APU 等", "能吃满定点算力", "绑定 SoC，工具链封闭"],
        ],
      },
      {
        type: "p",
        text: "云边协同有三种常见切法。级联：端侧小模型先给出结果，置信度低于阈值才把裁剪区域上云，OCR 与关键词识别常用；切分：前几层在端侧提特征、后几层在云侧，适合大模型但强依赖链路稳定；影子：端侧照常出结果，同时按采样率把输入与预测回传做离线评估。无论哪种，都必须定义断网、弱网、云端超时三种降级路径，否则网络抖动会直接表现为功能故障。级联方案还要明确“上云失败后返回什么”：是返回本地低置信结果并加提示，还是直接要求重试，这个产品决策应该在写代码之前定下来。阈值本身建议做成服务端可调参数，并用影子流量验证覆盖率，而不是一次离线实验定终身。",
      },
      {
        type: "code",
        title: "带预算与降级顺序的帧调度",
        language: "cpp",
        code: `struct FrameResult { float confidence; Tensor output; };

FrameResult RunFrame(const Frame& frame, const Plan& plan) {
    const auto t0 = Clock::now();
    FrameResult local = engine_->Run(frame, plan.variant);
    const auto cost = Clock::now() - t0;

    // 预算内且置信度达标：本地闭环，最省电也最快
    if (local.confidence >= plan.threshold && cost < plan.budget) {
        return local;
    }
    // 超时或低置信：级联上云，用网络换精度
    if (network_.Available()) {
        auto remote = cloud_->Run(frame);
        if (remote.ok) return remote.value;
    }
    // 断网降级：返回本地结果并打点，绝不阻塞 UI 线程
    telemetry_.Report(Fallback{plan.variant, cost.count()});
    return local;
}`,
      },
      {
        type: "p",
        text: "调度器里最重要的不是“调用哪个模型”，而是预算与降级顺序。把 budget 作为一等参数传入，可以让同一份代码在高端机跑 20ms 的大模型、在低端机跑 8ms 的小模型；置信度阈值应来自校准后的分数分布，而不是拍脑袋的 0.9。成本则要按单位调用算：假设某能力每天被调用一亿次，云端单次 0.001 美元，一天就是十万美元量级；同一能力以 8MB 包体下发，边际成本趋近于零，代价转移到安装转化率与内存占用上。拐点通常出现在“高频、小输入、结果可本地闭环”的场景；低频、大输入（例如整段 4K 视频理解）依旧应该上云。还有一类隐性成本是电量：若端侧推理让每小时耗电增加 3%，用户会直接在设置里关掉功能，收益再大也无法兑现。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "端侧不是免费的",
        text: "包体、常驻内存、耗电、发热、机型碎片化这五项成本，会在上线后的三个月里陆续出现。方案评审时先把它们换算成可观测指标——安装转化率、后台查杀率、机身温度、崩溃率——再讨论模型能带来多少收益。",
      },
      {
        type: "p",
        text: "碎片化是工程主战场。Android 机型数以万计，同一代 NPU 的驱动版本、可用算子与量化约束都可能不同；iPhone 相对统一，但 ANE 的算子白名单会随 iOS 版本变化。可行做法是把“能力”抽象成配置：启动时探测 SoC、可用内存、GPU/NPU 后端与算子覆盖，再从服务端下发模型变体、线程数与降级策略，而不是在代码里维护机型白名单。配置本身也要版本化与灰度，否则一次错误的变体下发会让整批设备同时变慢，而回滚又依赖发版。探测结果应在本地缓存，避免每次冷启动都重新初始化 GPU/NPU，那本身就是几百毫秒的开销。",
      },
      {
        type: "h",
        text: "引擎选型：先看边界，再看峰值",
      },
      {
        type: "p",
        text: "主流引擎的差异不在“能不能跑”，而在算子覆盖与委托边界。LiteRT（原 TFLite）的 flatbuffer 支持 mmap，权重不复制进堆，首帧启动快，但对动态 shape 与复杂控制流支持有限；ONNX Runtime 的图优化器成熟、EP 机制清晰，代价是包体与初始化时间偏大；ExecuTorch 直接把 PyTorch 导出为 .pte，语义与训练侧一致，适合研究与产品共用一套代码；Core ML 在 Apple 设备上能落到 ANE，能效最好，但要求受限的算子集与布局。选型打分表至少看五项：算子覆盖率、量化支持、启动开销、线程与功耗模型、可观测性。任何一项不及格，都会在线上以崩溃率或差评的形式回来。还要确认引擎的打包方式：静态链接会让包体膨胀，动态下发 .so 又要处理页大小对齐与签名校验。",
      },
      {
        type: "code",
        title: "能力探测结果：一次探测，多处复用",
        language: "json",
        code: `{
  "soc": "sm8650",
  "abi": "arm64-v8a",
  "backends": {
    "nnapi": { "available": true, "deprecated": true },
    "gpu":   { "api": "vulkan", "fp16": true, "texture_max": 8192 },
    "npu":   { "vendor": "qnn", "int8": true, "max_sr": 4096 }
  },
  "memory": { "total_mb": 12288, "available_mb": 3100 },
  "thermal": { "status": "light", "sustained_budget_ms": 14 },
  "model_variant": "detector-int8-nhwc-v3",
  "threads": 3
}`,
      },
      {
        type: "list",
        items: [
          "在最低端目标机型上验证帧预算，而不是只在旗舰机上跑分",
          "确认模型变体与服务端配置可以按版本回滚，不依赖发版",
          "断网、弱网、云端 5xx 三种降级路径各写一个集成测试",
          "冷启动时间单列指标，包含模型加载与后端初始化",
          "把逐层耗时、后端分配、峰值内存接入线上遥测",
        ],
      },
      {
        type: "p",
        text: "经验上，端侧优化的收益排序是：减少一次全量内存往返 > 降低权重位宽 > 换更快的 kernel。移动端绝大多数算子处在带宽受限区，先把数据流理顺，再谈算力，往往能拿到数倍于换内核的收益。另一个容易忽略的点是不要做无意义的精度冗余：如果 8 位量化已经满足指标，就没有必要为了心理安全感保留 fp16 主干，那会让带宽和功耗直接翻倍。先定义“够用”的精度门槛，再让量化与融合去逼近它，比追求无损转换务实得多。",
      },
    ],
    interview: [
      {
        q: "哪些情况下不应该把模型放到端侧？",
        level: "高频",
        a: "第一类是低频、大输入、强算力需求的任务，例如整段 4K 视频理解或大规模文档解析，端侧算力与内存都不够，单位成本也不划算。第二类是模型迭代极快的场景，端侧每次更新都要过应用商店与灰度，周期以周计。第三类是需要全局数据才能工作的能力，比如跨用户召回或全网去重。第四类是精度敏感且无法接受量化的任务，端侧只能跑 fp16/int8，误差预算不够时应该留在云端。判断标准是“单位调用成本 × 调用量”与“包体、功耗、迭代速度”的对比，而不是单纯比较模型大小。",
      },
      {
        q: "端侧一次推理的延迟由哪些部分组成，你会怎么定位瓶颈？",
        level: "高频",
        a: "至少拆成四段：输入准备（解码、缩放、颜色转换、归一化）、模型执行、后处理（NMS、解码、detokenize）、以及结果拷贝与 UI 提交。相机场景里输入准备常常和模型本身同量级，1080p YUV 转 RGB 加 resize 可能吃掉 3–6ms。定位时先用分阶段打点拿到粗粒度分布，再对模型执行段用逐层 trace 或后端 profiler 下钻；同时确认线程是否被降频、是否发生大小核迁移。只有把四段都量出来，才知道该换模型、换 delegate，还是仅仅把预处理搬到 GPU。",
      },
      {
        q: "为什么端侧模型普遍优先选 int8，而不是 fp16 或 fp32？",
        level: "进阶",
        a: "移动端推理多数时间卡在内存带宽而不是峰值算力，int8 把权重和激活的字节数压到 fp32 的四分之一，直接减少搬运量，也能让更多张量留在缓存里。多数 NPU 与 DSP 的 MAC 阵列本身就是定点设计，int8 才能吃满吞吐；fp16 在 GPU 上表现好，但很多中低端 GPU 没有原生 fp16 存储路径。代价是量化噪声，需要校准与逐层回归。因此常见策略是主干 int8、首尾层与敏感层保 fp16，用混合精度换精度。",
      },
      {
        q: "云边级联的置信度阈值应该怎么定？",
        level: "进阶",
        a: "先确认置信度是校准过的概率，而不是 softmax 的原始最大值，否则阈值在不同模型间不可比。然后在验证集上画两条曲线：本地覆盖率随阈值的变化，以及被本地接受样本的准确率。阈值的选择是成本优化问题——上云一次的成本、本地误判一次的代价、以及延迟预算共同决定工作点。上线后还要按机型与场景分桶监控覆盖率，因为分布漂移会让同一阈值在夜间或逆光下失效。最后留一个服务端可调的阈值，避免每次调参都发版。",
      },
      {
        q: "如果让你设计一个跨机型可用的端侧推理 SDK，关键设计点是什么？",
        level: "系统",
        a: "核心是把“设备差异”变成数据而不是分支。启动时做一次能力探测，采集 SoC、ABI、可用内存、GPU/NPU 后端、算子覆盖与热状态，生成能力画像并从服务端换取模型变体与运行参数。运行时提供统一的张量抽象与会话生命周期，内部按 delegate 分区，缺算子时自动回退并上报。工程上要保证模型与配置可独立灰度、可回滚，二进制接口稳定，日志脱敏。测试矩阵按 SoC 代际与内存档位分层，而不是穷举机型。",
      },
      {
        q: "端侧 AI 的功耗该如何评估和优化？",
        level: "系统",
        a: "评估单位应该是“每次推理消耗的能量（mJ）”，而不是瞬时功率，因为短时爆发会被平均掩盖。测量上用外部功率计或系统电量计数器配合固定亮度、固定网络、飞行模式，跑够十分钟看稳态与热降频拐点。优化顺序通常是：减少唤醒次数与常驻监听、把推理压进帧预算避免排队、用 int8 降低搬运、把任务绑定到能效核或 NPU、必要时降帧率或降分辨率。要注意“更快”不一定“更省电”，高算力后端的瞬时功耗可能更高，需要实测能量而不是凭直觉。",
      },
    ],
    quiz: [
      {
        q: "相机预览稳定 30fps，留给单帧全部处理（含预处理、推理、后处理）的总预算约是多少？",
        options: ["33.3ms", "8.3ms", "16.7ms", "100ms"],
        answer: 0,
        explanation: "30fps 表示每秒 30 帧，单帧周期为 1000/30 ≈ 33.3ms。16.7ms 对应 60fps；真实系统还要在这 33.3ms 内分配 Sensor 出图、3A 与编码，所以模型可用时间远小于该值。",
      },
      {
        q: "相比云端推理，端侧方案最不可能获得的收益是哪一项？",
        options: ["更低的交互延迟", "原始数据不出设备", "更低的单位调用成本", "更高的峰值算力"],
        answer: 3,
        explanation: "端侧算力、内存与功耗都受限于设备，峰值算力一定低于数据中心。端侧真正换来的是延迟、隐私、带宽与边际成本，这也是选型时要算的四笔账。",
      },
      {
        q: "推理引擎用 mmap 直接映射权重文件，最直接的收益是什么？",
        options: ["权重自动量化", "自动把算子融合", "让模型支持动态 shape", "避免启动时整块拷贝，并让只读页可被系统共享回收"],
        answer: 3,
        explanation: "mmap 把权重留在文件页缓存中按需缺页加载，省掉启动时的一次性大拷贝，多个进程还能共享只读页。它不改变数值精度，也不负责图优化或动态 shape。",
      },
    ],
  },
  {
    id: "model-formats",
    domainId: "edge-ai",
    module: "模型与算子",
    title: "模型格式、图优化与转换验证",
    subtitle: "ONNX、TFLite、ExecuTorch 之间差的不是后缀，而是语义契约。",
    minutes: 42,
    difficulty: 3,
    tags: ["ONNX", "TFLite", "flatbuffer", "fusion", "layout"],
    keyPoints: [
      "格式 = 图 IR + 权重 + 元数据，差异集中在算子集、布局约定与量化表达",
      "ONNX 是交换格式而非运行时，opset 版本决定算子语义",
      "Conv+BN 折叠是纯代数变换，但要求 BN 统计量已冻结且输出只有一个消费者",
      "layout 转换要读写整块张量，是端侧最常见的隐形开销",
      "端到端 cosine 会掩盖局部错误，验收必须逐层对拍并定位首次发散",
    ],
    sections: [
      {
        type: "h",
        text: "三种容器的定位",
      },
      {
        type: "p",
        text: "模型文件本质上是三样东西的打包：描述计算图的 IR、常量权重、以及形状与量化等元数据。ONNX 用 protobuf 表达，节点按拓扑序排列，initializer 存权重，value_info 存形状；它被设计成交换格式，真正执行要靠 ONNX Runtime、TensorRT 或厂商编译器。因此“导出成功”只说明图能被解析，离“在设备上跑得对、跑得快”还有很长一段路。ONNX 的算子语义由 opset_import 决定，同一份文件在不同 opset 下的解释可能不同，这也是跨框架转换最容易忽略的隐含状态。另一个隐含状态是节点的 producer/consumer 命名约定，按名字取中间结果时，一次重命名就会让对拍脚本失效。此外，ONNX 不强制形状信息完整，很多导出器把 batch 维留成符号，运行时才推导，转换工具若不做 shape inference 就会把动态维误判为 1。",
      },
      {
        type: "p",
        text: "TFLite（现称 LiteRT）用 flatbuffer 存储，最大特点是反序列化零拷贝：权重以只读区形式被 mmap，解释器直接按偏移读取，启动时不需要把几十 MB 权重搬进堆。代价是 schema 相对固定，动态 shape 与复杂控制流支持有限，扩展算子要同时改 schema 与 kernel。ExecuTorch 的 .pte 同样是 flatbuffer，但它把执行计划与内存规划前移到导出阶段，运行时只负责按计划调用 kernel 和 delegate，语义以 PyTorch 的 ATen 为准，适合训练与推理共用一套算子定义。LiteRT 的新 GPU 后端开始走 ML Drift 编译路径，能力更强但冷启动与包体也更大，选型时要按版本实测。",
      },
      {
        type: "table",
        headers: ["格式", "容器", "量化表达", "典型后端", "转换入口"],
        rows: [
          ["ONNX", "protobuf", "QDQ 节点或 QOperator", "ORT、TensorRT、厂商编译器", "torch.onnx / tf2onnx"],
          ["TFLite / LiteRT", "flatbuffer", "张量级 scale/zero_point", "CPU、GPU、NNAPI、delegate", "ai-edge-torch、TFLite Converter"],
          ["ExecuTorch", ".pte flatbuffer", "量化算子和 delegate 决定", "XNNPACK、CoreML、QNN", "torch.export + executorch"],
          ["Core ML", ".mlpackage", "权重压缩 + 线性量化", "CPU、GPU、ANE", "coremltools"],
        ],
      },
      {
        type: "p",
        text: "量化表达是最容易踩坑的差异。ONNX 用 QuantizeLinear/DequantizeLinear 显式描述定点与浮点的边界，图里能直接看到 scale 与 zero point；TFLite 把量化参数挂在张量元数据上，算子内部隐式完成 requantization。同一个 int8 模型在两种表达间转换时，per-channel 的轴、激活的量化范围、以及 bias 的 int32 缩放都可能被改写，必须逐层核对而不是只看输出。更隐蔽的是零点的方向：有的格式用无符号 uint8 表示激活，有的是 int8，zero_point 差 128，转换脚本若没做偏移，整网会整体偏亮或偏暗。对齐量化表达最可靠的办法不是读文档，而是用同一组输入分别跑两个运行时，逐层比较反量化后的浮点值。还要确认 per-channel 的量化轴：TFLite 的 quantized_dimension 通常指向输出通道，某些转换脚本会写成最后一维，导致权重整体错位。",
      },
      {
        type: "p",
        text: "图优化 pass 分三类。第一类是删除与化简：常量折叠、死代码消除、Identity/Reshape 消除、连续 Transpose 合并。第二类是融合：Conv+BN、Conv+ReLU/ReLU6、MatMul+Add、LayerNorm、SiLU/GELU 等，把多个 kernel 合成一个，省掉中间张量的写回与重读。第三类是布局与量化重写：插入或消除 layout transform，把浮点算子替换成定点算子。三类 pass 都会改变图结构，因此每一步之后都要重跑形状推导与别名分析，否则后续 pass 会基于过期的形状信息做出错误判断。融合还要维护“可融合”的边界：跨分支的残差相加不能简单并进卷积，除非把 add 也做成 epilogue。另外，融合会改变累加顺序，逐层对拍要允许 1e-5 级浮点差异，不能要求逐 bit 相等。",
      },
      {
        type: "p",
        text: "以 Conv+BN 为例，推理阶段 BN 是逐通道仿射变换：y = γ·(x−μ)/√(σ²+ε) + β。把它折进卷积，权重变为 W' = W·γ/√(σ²+ε)，偏置变为 b' = (b−μ)·γ/√(σ²+ε) + β。这要求 BN 使用冻结的滑动统计量、卷积输出只有 BN 一个消费者，否则要么重复计算，要么改变数值。折叠后一个 3×3 卷积加一次逐元素乘加变成单个卷积，省下的正是中间特征图的两次全量访存，在 56×56×256 的层上就是数 MB 的带宽。以 ResNet 的 3×3/256 层为例，折叠前卷积输出要写回 3.2MB 再读一次做 BN，折叠后这一步完全消失，按 50GB/s 的有效带宽算约省 0.13ms。",
      },
      {
        type: "code",
        title: "折叠 Conv+BN 并用同一输入验证",
        language: "python",
        code: `import numpy as np

def fold_conv_bn(w, b, gamma, beta, mean, var, eps=1e-5):
    # 每个输出通道一个缩放因子，广播到 KxK 空间维
    s = gamma / np.sqrt(var + eps)
    return w * s[:, None, None, None], (b - mean) * s + beta

x = np.random.randn(1, 32, 16, 16).astype(np.float32)
y_ref = bn(conv(x, w, b), gamma, beta, mean, var, eps)
y_fold = conv(x, *fold_conv_bn(w, b, gamma, beta, mean, var, eps))

# 浮点下应达到 1e-5 量级；若超过，先查 BN 是否处于推理模式
print(np.abs(y_ref - y_fold).max())`,
      },
      {
        type: "p",
        text: "布局是第二类隐形开销。ONNX 默认 NCHW，TFLite 的定点卷积要求 NHWC，Core ML 与多数 NPU 又偏好 channels-first。一次 NCHW→NHWC 转换要读写整块张量，对 1×256×56×56 的激活就是 3.2MB 的读加 3.2MB 的写；若网络里有十几处来回转换，带宽就被白白吃掉。正确做法是在转换阶段做全局布局分配，让相邻算子尽量共享同一布局，只在图边界保留一次转换。判断是否值得转换，要比较转换成本与目标后端在该布局下的加速比，而不是无条件服从后端偏好。更精细的做法是把布局作为图属性，由调度器在切分时统一求解，避免每个算子各自为政。按经验，每多一次 56×56×128 的布局转换，端侧就多约 0.1ms 与一次 cache 冲刷，十几处叠加足以吃掉一个 delegate 带来的收益。",
      },
      {
        type: "code",
        title: "逐层对拍：定位第一处发散",
        language: "python",
        code: `import onnx, onnxruntime as ort, numpy as np

def cosine(a, b):
    a = a.ravel().astype(np.float64)
    b = b.ravel().astype(np.float64)
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))

model = onnx.load("model.onnx")
seen = {o.name for o in model.graph.output}
for node in model.graph.node:
    for out in node.output:
        if out and out not in seen:
            model.graph.output.append(
                onnx.helper.make_tensor_value_info(out, onnx.TensorProto.FLOAT, None))
            seen.add(out)
onnx.save(model, "model.with_intermediates.onnx")

ref = ort.InferenceSession("model.onnx")
new = ort.InferenceSession("model.with_intermediates.onnx")
x = np.load("golden_input.npy")
a, b = ref.run(None, {"input": x}), new.run(None, {"input": x})
for meta, u, v in zip(new.get_outputs(), a, b):
    print(meta.name, cosine(u, v), np.abs(u - v).max())`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "转换成功不等于转换正确",
        text: "端到端 cosine 0.999 可能掩盖某一层完全错位——后面的层会把错误平滑掉。验收必须逐层对拍，找到第一个 cosine 掉下 0.9999 的节点，再回到转换规则里查该算子的属性映射，例如 padding 模式、ceil_mode、axis 的默认值。",
      },
      {
        type: "p",
        text: "opset 漂移是另一个常见来源。Softmax 的 axis 默认值在 opset 13 从 1 改成 -1，ReduceSum 的 axes 从属性变成输入，Resize 在 opset 11 引入 coordinate_transformation_mode 并改变了半像素对齐方式。这些变化不会让模型加载失败，却会静默改变数值。工程上应在 CI 中固定 opset 与运行时版本，升级时用黄金输入跑逐层对比，而不是只看顶层精度。更稳妥的做法是给每个用到的算子写一条最小复现用例，升级时逐条通过，避免整网指标掩盖单点语义变化。opset 之外，运行时版本也会影响结果，例如某些 EP 的 fp16 累加顺序不同，对比时要固定后端。",
      },
      {
        type: "list",
        items: [
          "逐层 cosine ≥ 0.9999，且最大绝对误差在量化噪声预算内",
          "至少三组动态 shape（最小、典型、最大）都能跑通",
          "量化模型与浮点模型使用同一批校准输入对比",
          "边界输入（全零、极值、单通道）不产生 NaN 或饱和",
          "冷启动加载时间与稳态单帧耗时分别记录",
        ],
      },
      {
        type: "p",
        text: "转换流水线应该像编译器一样对待：前端解析、中端优化、后端 lowering，每一段都有可回放的中间产物。把“转换脚本 + 黄金输入 + 逐层基线”一起版本化，出问题时才能在十分钟内定位是导出、优化还是后端 lowering 引入的偏差。更进一步，把算子覆盖率与已知限制写进模型卡，让下游同学在集成前就知道哪些输入会回退到 CPU，而不是等线上告警才发现。最后把转换耗时与产物体积纳入流水线指标，防止某次工具升级让模型悄悄膨胀两成。流水线跑通后，还应定期用新导出的模型做一次反向验证：把设备端结果与训练框架输出对比，确认没有隐性漂移。模型卡还要标注每个后端的最低系统版本，避免在老设备上回退到从未验证过的路径。",
      },
    ],
    interview: [
      {
        q: "ONNX 为什么不能直接当作推理运行时使用？",
        level: "高频",
        a: "ONNX 只定义了图与算子的语义契约，没有定义内存规划、kernel 实现、线程模型与设备调度。同一份 ONNX 图，ORT 会用 XNNPACK 或 NNAPI 执行，TensorRT 会重新编译成引擎，厂商编译器可能只支持算子子集。此外 protobuf 反序列化、动态 shape 推导、量化边界处理都需要运行时补齐。因此 ONNX 更适合作为交换层，真正上设备前必须经过目标后端的编译与验证。",
      },
      {
        q: "Conv+BN 融合需要满足哪些条件？",
        level: "高频",
        a: "BN 必须处于推理模式，使用冻结的滑动均值与方差；卷积对该 BN 输出的消费者必须唯一，否则折叠会改变其他分支看到的数值；卷积本身是线性的，且 padding 不引入依赖数据的项。折叠后权重按输出通道乘以 γ/√(σ²+ε)，偏置做同样的仿射变换。量化模型还要把新的权重范围重新折算 scale，否则定点表示会溢出或精度骤降。",
      },
      {
        q: "为什么融合之后还要保留逐层输出做校验？",
        level: "进阶",
        a: "融合是代数等价变换，但实现层可能引入差异：折叠时 eps 的处理、per-channel 与 per-tensor 的混用、定点 requantization 的舍入方式都会改变结果。保留中间输出可以把“哪一层开始偏”与“偏了多少”分开看。实践中常把融合前后的图各跑一遍黄金输入，逐节点比较 cosine 与最大误差，确认误差只来自量化而不是逻辑错误。",
      },
      {
        q: "升级 ONNX opset 有哪些风险，如何控制？",
        level: "进阶",
        a: "风险主要来自默认属性变化与算子签名变化，例如 Softmax 的默认 axis、ReduceSum 的 axes 输入化、Resize 的坐标变换模式。这些变化通常不会报错，却会改变数值语义。控制手段是固定导出端与运行时的 opset 组合，在 CI 里保存黄金输入与逐层基线，升级时先跑对比；同时对每个用到的算子写一条最小复现用例，避免整网回归掩盖单点问题。",
      },
      {
        q: "如何设计一条可靠的模型转换流水线？",
        level: "系统",
        a: "把转换当作编译过程：导出、图优化、量化、后端 lowering 分阶段产出可回放的中间模型，每阶段都有 schema 校验、形状推导与数值对拍。流水线入口锁定框架版本、opset 与转换工具版本，出口产出模型卡（输入输出规范、量化参数、算子清单、已知限制）。黄金输入与逐层基线随模型一起入库，任何阶段误差超阈值就阻断发布。最后用目标设备跑一遍端到端，确认转换产物与模拟环境一致。",
      },
      {
        q: "转换后精度掉了 2 个点，你怎么定位是哪个环节的问题？",
        level: "系统",
        a: "先做隔离：同一份权重分别走“浮点转换”和“量化转换”，看掉点是否只出现在量化路径。若浮点也掉，逐层对拍找首个发散节点，重点查 layout、padding、axis 与 resize 语义。若只有量化掉，比较每层的 scale 与饱和比例，找出激活动态范围异常的层，再判断是校准集覆盖不足还是 per-tensor 粒度太粗。最后在设备上复现一次，排除后端 kernel 与 CPU 参考实现的差异。",
      },
    ],
    quiz: [
      {
        q: "把推理态 BN 折进前置卷积后，新的卷积偏置 b' 等于什么？（b 为原偏置，μ、σ²、γ、β 为 BN 参数）",
        options: ["(b − μ)·γ/√(σ²+ε) + β", "b + β", "b·γ + β", "β − μ·γ"],
        answer: 0,
        explanation: "卷积输出先减均值、乘 γ/√(σ²+ε)、再加 β，因此偏置经历同一仿射变换；权重则整体乘以 γ/√(σ²+ε)。这也是折叠要求 BN 统计量已冻结的原因。",
      },
      {
        q: "TFLite 使用 flatbuffer 而非 protobuf 的主要工程收益是什么？",
        options: ["支持更多算子", "自动完成量化", "支持动态控制流", "可直接 mmap、反序列化零拷贝"],
        answer: 3,
        explanation: "flatbuffer 的字段按偏移直接访问，模型文件可 mmap 后原地读取，省掉启动时的解析与拷贝。算子覆盖、量化和控制流支持与容器格式无关。",
      },
      {
        q: "端到端输出 cosine 达到 0.999，能否说明每一层都转换正确？",
        options: ["能，cosine 足够敏感", "不能，后续层可能平滑局部错误", "能，只要同时看最大误差", "不能，必须逐 bit 相等"],
        answer: 1,
        explanation: "深层网络对局部扰动有平滑作用，某一层错位后整体输出仍可能高度相似，所以要看逐层输出与首个发散点。逐 bit 相等既不现实也无必要，浮点累加顺序本就不同。",
      },
    ],
  },
  {
    id: "quantization-calibration",
    domainId: "edge-ai",
    module: "模型与算子",
    title: "量化、校准与精度回归",
    subtitle: "把连续实数折叠到 256 个格点，然后为每一个格点负责。",
    minutes: 45,
    difficulty: 3,
    tags: ["PTQ", "QAT", "calibration", "per-channel", "int8"],
    keyPoints: [
      "仿射量化是 q = clamp(round(x/S)+Z)；对称省零点，非对称省分辨率",
      "权重按输出通道 per-channel，激活通常 per-tensor",
      "校准集必须覆盖真实分布且与验证集隔离，截断策略决定长尾命运",
      "int8 累加走 int32，requantization 用定点乘子保证跨后端一致",
      "精度回归要分逐层、任务切片、端到端三端三层来看",
    ],
    sections: [
      {
        type: "h",
        text: "量化在优化什么",
      },
      {
        type: "p",
        text: "量化把浮点权重与激活映射到 8 位整数，收益有三重：模型体积缩到四分之一，访存带宽同步下降，定点 MAC 阵列的吞吐通常是浮点的两到四倍。端侧最稀缺的资源依次是带宽、功耗、算力，量化同时改善前两项，所以它几乎是所有端侧方案的默认起点。但量化不是无损压缩，它把连续实数折叠到 256 个格点上，误差一旦超过某层的容忍度，就会在后续层被放大成可见的精度损失。理解误差从哪里来、如何测量，比记住某个校准算法更重要。量化的收益也不是线性的：从 fp32 到 int8 通常很明显，从 int8 到 int4 则要面对更大的精度风险与更复杂的 kernel。一个常见误区是只看模型体积，忽略量化后 kernel 是否真的走定点路径——某些后端会把 int8 反量化回 fp32 再算，体积小了，速度反而更慢。",
      },
      {
        type: "p",
        text: "最常用的是仿射量化：q = clamp(round(x/S) + Z, qmin, qmax)，其中 S 是步长、Z 是零点。非对称量化取 S = (rmax − rmin)/255、Z = round(qmin − rmin/S)，能完整利用 256 个格点，适合 ReLU 后分布偏斜的激活；对称量化令 Z = 0、S = max(|rmin|, |rmax|)/127，实现更简单，零点的补偿可以省掉，适合权重。粒度上，per-tensor 只用一个 S，per-channel 对每个输出通道各用一个 S；权重按输出通道做 per-channel 几乎总能带来收益，激活则因为逐像素动态范围差异大、且硬件难以用一条向量指令支持，通常仍是 per-tensor。实践中还有一个折中：对权重用 per-channel，对激活用 per-tensor 加逐层 scale 细化，既控制误差又不至于让后端回退到慢路径。",
      },
      {
        type: "table",
        headers: ["方案", "校准 / 训练", "典型精度", "端侧支持", "成本"],
        rows: [
          ["动态 PTQ", "无需校准，推理时统计激活范围", "权重好、激活偏弱", "部分后端支持有限", "最低"],
          ["静态 PTQ", "几百张校准图，离线定 S/Z", "多数 CNN 可接受", "最广泛", "低"],
          ["QAT", "训练中插入 fake quant", "接近浮点", "需产出量化模型", "高"],
          ["混合精度", "逐层敏感度分析", "介于两者之间", "依赖后端算子", "中"],
        ],
      },
      {
        type: "p",
        text: "静态 PTQ 的关键是校准集。它必须覆盖真实推理的分布：日夜、逆光、不同语言、不同麦克风信噪比，而不是训练集的随机采样。范围估计有几种做法：min-max 最简单，但一个离群点就能把 S 拉大，让有效格点变少；percentile 截断（常用 99.9% 或 99.99%）把极端值饱和掉，换取主体分布的分辨率；KL 散度校准把浮点与量化后的直方图对齐，适合激活长尾明显的网络；MSE 校准则直接最小化重建误差。选哪种要看指标：分类任务对长尾不敏感，检测与分割的回归头往往更怕截断。校准样本量不必大，几百张分层样本通常就够，但要保证每层都能被这些样本激活到。样本量太少会让某些层的统计不稳定，太多则校准本身变成一次推理开销；经验值是 200–500 张，每个业务场景至少覆盖几十张。",
      },
      {
        type: "code",
        title: "percentile 校准与饱和比例检查",
        language: "python",
        code: `import numpy as np

def calibrate(x, bits=8, percentile=99.9):
    lo, hi = np.percentile(x, [100 - percentile, percentile])
    qmin, qmax = -2 ** (bits - 1), 2 ** (bits - 1) - 1
    scale = (hi - lo) / (qmax - qmin)
    zero = int(round(qmin - lo / scale))
    return float(scale), int(np.clip(zero, qmin, qmax))

scale, zero = calibrate(calib["conv1_out"])
q = np.clip(np.round(calib["conv1_out"] / scale) + zero, -128, 127)

# 饱和比例过高说明截断太狠，过低说明范围浪费
sat = np.mean(np.abs(calib["conv1_out"] / scale + zero) > 127)
print(f"scale={scale:.6f} zero={zero} saturate={sat:.4%}")`,
      },
      {
        type: "p",
        text: "卷积算完后并不是直接输出 int8。累加在 int32 中进行，随后要乘上 S_in·S_w/S_out 这个实数缩放，再饱和回 int8，这一步叫 requantization。工程上把它写成定点乘子：M = M0 · 2^−n，M0 取 [2^30, 2^31) 之间的整数，先用 int64 做乘法再右移 n 位，最后 clamp 到 [−128, 127]。这样做避免了浮点除法，也能让 CPU 与 NPU 的舍入行为一致。要检查两件事：累加是否溢出 int32——K²·Cin·255² 在通道很深时可能逼近 2^31；以及舍入是否用了 round-half-away-from-zero，否则同一模型在不同后端会出现系统性偏差。另外，bias 通常以 int32 存储、scale 取 S_in·S_w，这样它可以直接加进累加器，避免在 requant 之后再补一次浮点加法。",
      },
      {
        type: "code",
        title: "定点 requantization：int32 累加 → int8",
        language: "cpp",
        code: `#include <algorithm>
#include <cstdint>

// acc: int32 累加结果；M0 ∈ [2^30, 2^31)；shift: 右移位数
inline int8_t Requantize(int32_t acc, int32_t M0, int shift) {
    const int64_t prod = static_cast<int64_t>(acc) * M0;
    const int64_t bias = int64_t{1} << (shift - 1);   // 四舍五入
    const int64_t q = (prod + bias) >> shift;
    return static_cast<int8_t>(std::clamp<int64_t>(q, -128, 127));
}

// 调用方负责保证 shift > 0，且 M0 由 S_in * S_w / S_out 归一化得到`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "校准集不是验证集",
        text: "用验证集调 S/Z 会高估精度：模型已经见过这批样本的分布。校准集要与验证集、测试集严格分离，并按场景分层采样；上线后如果输入分布漂移（例如换了摄像头模组），要重新校准而不是重新训练。",
      },
      {
        type: "p",
        text: "精度回归要分三层看。第一层是逐层：用同一批输入比较浮点与量化后的每层输出，cosine 低于 0.999 或相对误差超过 1% 的层要单独标注。第二层是任务指标：分类看 top-1/top-5，检测看 mAP50 与召回，语音识别看 WER，翻译看 BLEU 或 COMET，并且要按场景切片而不是只看总体。第三层是端到端一致性：同一张图在 CPU、GPU、NPU 上各跑一遍，确认差异在容差内。只有三层都过，才能说这次量化可发布。很多事故不是总体掉点，而是某个切片——夜间、方言、小目标——掉了十个点。所以回归报告里要固定切片定义与样本量，否则每次换一批数据，指标就不可比。",
      },
      {
        type: "p",
        text: "混合精度解决的是“大部分层能承受 int8，少数层不能”的现实。做法是先做逐层敏感度扫描：每次只把一层从 int8 换回 fp16，观察任务指标变化，把敏感度高的层标出来；常见的敏感层是首层卷积（直接吃像素，动态范围大）、检测与分割的回归头、LayerNorm 与 softmax 前的激活，以及输出 logits。然后把选中的层保留 fp16，其余走 int8。代价是图被切成多段，段边界要做 dtype 转换，转换本身也是带宽开销，所以不要选太多层，通常控制在总算力的 10%–20% 以内。如果后端不支持混合精度的段边界，宁可整段用 int8 加更好的校准，也不要引入频繁的 dtype 转换。",
      },
      {
        type: "p",
        text: "QAT 在训练前向里插入 fake quant 节点，模拟量化与反量化的往返，反向传播时用 straight-through estimator 把梯度原样传过量化器。它有效的原因是网络能在训练中主动把权重与激活挪到对量化友好的位置，例如减小离群值、让通道分布更均匀。局限也很明显：STE 的梯度不是真实梯度，学习率过大时会震荡；fake quant 的 observer 统计方式必须与部署端一致，否则训练时看到的 S 与推理时不同；BN 折叠要在量化前完成，否则折叠会改变激活范围。实践里 QAT 通常只训练几个 epoch，学习率压到 1e-5 量级。另一个细节是 fake quant 的取整方式必须与部署端一致，训练用 round-half-even、部署用 half-away，误差会在深层累积。",
      },
      {
        type: "list",
        items: [
          "校准集与验证集严格分离，并按场景分层采样",
          "逐层 cosine 与饱和比例都记录，定位首个异常层",
          "per-channel 的量化轴与零点方向在转换后复核",
          "CPU、GPU、NPU 三端跑同一黄金集，差异在容差内",
          "量化后的体积、峰值内存与延迟要同时回归",
        ],
      },
      {
        type: "p",
        text: "最后一条经验：先确定验收指标，再调量化参数。很多团队把“掉点不超过 1%”当目标，却没有定义在哪个切片、用什么置信区间；结果每次发版都在争论是否达标。把指标、切片、容差、样本量写进模型卡，量化才能从手工调参变成可复现的工程流程。指标定得越具体，返工就越少。",
      },
    ],
    interview: [
      {
        q: "对称量化与非对称量化该怎么选？",
        level: "高频",
        a: "权重通常用对称量化，因为分布近似零均值、对称，Z=0 可以省掉零点补偿，卷积实现更简单；激活经过 ReLU 后全为正，分布偏斜，非对称量化能完整利用 256 个格点，量化误差更小。但非对称的零点会给向量化带来额外开销，某些 NPU 只支持对称 int8，这时要么接受精度损失，要么把激活整体平移。工程上先看后端支持，再在验证集上比较两种方案的逐层误差，不要脱离硬件谈优劣。",
      },
      {
        q: "为什么 per-channel 量化对权重有效，对激活却很少用？",
        level: "高频",
        a: "权重的每个输出通道是独立的滤波器，通道间的幅度差异可能达到几十倍，共用一个 scale 会让小通道几乎被压成零；按输出通道各用一个 scale 能显著降低误差。激活的通道间差异同样存在，但激活是逐像素动态产生的，per-channel 意味着每个像素每个通道都要不同的 scale，硬件无法用一条向量指令完成，且 scale 本身要占用带宽。所以激活一般是 per-tensor，靠校准与混合精度弥补。",
      },
      {
        q: "min-max、percentile、KL 三种校准怎么选？",
        level: "进阶",
        a: "min-max 保真但脆弱，一个离群点就会把步长拉大，让主体分布只剩几十个格点；percentile 通过截断极端值换取分辨率，适合长尾明显的激活，代价是截断部分直接饱和；KL 校准最小化浮点与量化分布的散度，对分类网络通常最稳，但需要足够多的样本做直方图，且对 bin 数敏感。选择要看任务：分类看 top-1，检测回归头对截断更敏感，语音特征则常有强离群值。最稳妥的做法是三种都跑一遍逐层误差，用任务指标选。",
      },
      {
        q: "QAT 中的 STE 为什么能工作，什么时候会失效？",
        level: "进阶",
        a: "STE 在前向用真实的 round 与 clamp，反向则把量化器当成恒等映射，梯度直接穿过。这相当于假设“量化误差在局部不改变梯度方向”，在量化步长相对权重较小时成立，因此能让网络学到对量化友好的分布。当学习率过大、量化步长过粗（例如 4 位或更低）、或离群值主导梯度时，这个近似会失效，表现为训练震荡或不收敛。实践上配合 warmup、较小的学习率，以及在训练后期冻结 observer 的统计量。",
      },
      {
        q: "如何建立一套可复现的量化精度回归体系？",
        level: "系统",
        a: "先把验收标准写成可执行的东西：黄金集按场景分层，指标包含任务精度、逐层 cosine、饱和比例与端到端一致性，容差与样本量固定。每次量化产出模型卡，记录校准集哈希、量化配置、逐层误差与三端结果。CI 里跑浮点基线、PTQ、QAT 三条路径，任何一条超阈值就阻断。线上再用影子流量比较新旧模型的预测分布，捕捉离线集覆盖不到的漂移。",
      },
      {
        q: "混合精度里哪些层应该保留高精度，怎么决定？",
        level: "系统",
        a: "先做逐层敏感度扫描：每次只把一层从 int8 提升到 fp16，测量任务指标的变化，按敏感度排序。经验上首层卷积、检测与分割的回归头、LayerNorm 与 softmax 附近、以及输出层最敏感，因为它们直接处理动态范围大或对数值误差敏感的数值。选择时还要算收益：保留一层 fp16 会增加一次 dtype 转换与带宽，若该层算力占比很小，收益可能为负。最终方案通常是“少量关键层 fp16 + 主干 int8”，并用端到端指标验证。",
      },
    ],
    quiz: [
      {
        q: "int8 非对称量化，rmin = −2、rmax = 6，零点 Z 约为多少？",
        options: ["−64", "0", "64", "−128"],
        answer: 0,
        explanation: "S = (6 − (−2))/255 ≈ 0.03137，Z = round(qmin − rmin/S) = round(−128 + 63.75) ≈ −64。验证：x = −2 映射为 −127.75，饱和到 −128；x = 6 映射为 127.25，饱和到 127。",
      },
      {
        q: "卷积权重的 per-channel 量化通常沿哪个维度取 scale？",
        options: ["输入通道", "输出通道", "卷积核空间维", "batch 维"],
        answer: 1,
        explanation: "每个输出通道对应一个独立的滤波器，其权重幅度分布差异最大，因此按输出通道给 scale 最能降低误差。这也正好对应 int8 卷积中每个输出通道一次 requantization 的结构。",
      },
      {
        q: "int8 卷积使用 int32 累加器，主要原因是？",
        options: ["int32 的加法更快", "int32 更省内存", "避免 K²·Cin·255² 量级的累加溢出", "硬件只支持 int32 输出"],
        answer: 2,
        explanation: "单次乘积最大约 255×255 ≈ 65025，累加 K²·Cin 项后可能超过 2^31；int32 能覆盖常见卷积的累加范围。这也是 requantization 必须用 int64 中间量做乘法的原因。",
      },
    ],
  },
  {
    id: "operators-kernels",
    domainId: "edge-ai",
    module: "模型与算子",
    title: "卷积、GEMM 与 SIMD 内核",
    subtitle: "把滑动窗口翻译成矩阵乘，再把矩阵乘压进寄存器。",
    minutes: 44,
    difficulty: 3,
    tags: ["conv", "GEMM", "im2col", "Winograd", "NEON"],
    keyPoints: [
      "卷积可视为带数据重排的 GEMM，重排效率与矩阵乘效率要分开优化",
      "im2col 对 3×3 放大 9 倍内存，通道少时应改用隐式 GEMM",
      "Winograd 减少乘法但增加变换与误差，只适合 stride=1 的 3×3",
      "NEON 微内核的瓶颈常是寄存器数量与预打包布局，而非指令数",
      "depthwise 与逐元素算子几乎必然带宽受限，融合比换算法更有效",
    ],
    sections: [
      {
        type: "h",
        text: "卷积即 GEMM，但重排有代价",
      },
      {
        type: "p",
        text: "卷积在数学上是滑动窗口的点积，在实现上则是一次带数据重排的矩阵乘。把输出看成 (N·Hout·Wout) 行、Cout 列的矩阵，输入看成 (Cin·K·K) 列的矩阵，卷积就变成 A×B；GEMM 的 tiling、寄存器分块与 prepacking 都能直接复用，卷积特有的部分只剩“如何把窗口搬进 A”。这个视角的价值在于把问题拆成两半：重排的效率，以及矩阵乘的效率，二者可以分别优化。算术强度也由此可算：每个输出像素做 Cin·K² 次乘加，权重与激活能被 tile 复用时，算术强度随 Cin 上升；通道数大的 3×3 卷积更接近算力受限，depthwise 与小通道卷积才落在带宽受限区。这也解释了 1×1 卷积为何在端侧特别受欢迎：没有窗口重排，直接就是 GEMM，而且通道混合的复用率很高。反过来，通道数很小时 GEMM 的维度退化成狭长矩阵，微内核利用率骤降，直接卷积反而更快。",
      },
      {
        type: "p",
        text: "im2col 把每个输出位置对应的 K×K×Cin 个输入摊平成一行，得到 (Hout·Wout, Cin·K²) 的矩阵。对 3×3 卷积，这会把输入放大 9 倍；一个 1×112×112×64 的 fp32 特征图展开后约 29MB，远超多数手机的 L2 缓存。因此实际实现不会一次性展开整层，而是按输出 tile 分块，在块内做 on-the-fly 展开，或者直接用间接寻址的卷积 kernel。判断是否值得用 im2col，要看通道数：通道多时 GEMM 的复用收益能覆盖重排成本，通道少或 depthwise 时重排就是纯开销。另一个替代是隐式 GEMM：不 materialize 矩阵，而是在微内核里边算边取窗口，省掉 9 倍内存，但访存模式更复杂，对编译器与手写 kernel 的要求都更高。实践中可以按通道数选路：Cin 大于 64 用 im2col 分块，小于 32 走直接卷积，中间区间交给 autotune 实测。",
      },
      {
        type: "table",
        headers: ["方案", "每输出乘法（Cin=1）", "额外内存", "适用条件"],
        rows: [
          ["直接卷积", "9", "无", "depthwise、小通道、stride>1"],
          ["im2col + GEMM", "9（转成 GEMM）", "输入膨胀 K² 倍", "3×3/5×5，通道较多"],
          ["Winograd F(2,3)", "4（2.25× 减少）", "tile 变换缓冲", "3×3、stride=1、精度可接受"],
          ["1×1 卷积", "1", "无", "pointwise、通道升降维"],
        ],
      },
      {
        type: "p",
        text: "Winograd 把卷积从“每个输出点做 K² 次乘加”变成“变换域里的逐点乘”。以 F(2×2,3×3) 为例，输入 4×4 tile 先做变换，与同样变换后的 3×3 核逐点相乘，再反变换得到 2×2 输出；乘法从 36 次降到 16 次，减少 2.25 倍。代价是额外的加法、变换矩阵里的分数系数，以及每个 tile 的中间缓冲。层数深时分数系数的舍入误差会累积，fp16 下尤其明显；stride>1、dilation、非 3×3 核都不适用。所以它通常作为按层可选的优化，由 autotune 决定开不开，而不是全局默认。对端侧更重要的是，减少乘法不等于减少时间：如果变换后的 tile 放不进缓存，省下的算力会被多出来的访存吃掉。因此启用前要确认两点：该层通道数足够大，且 tile 缓冲能驻留 L1/L2，否则收益为负。",
      },
      {
        type: "code",
        title: "im2col：把 3×3 窗口摊平成矩阵行",
        language: "cpp",
        code: `// NCHW 输入，单通道示例；多通道时把 c 并入内层
void Im2Col(const float* in, int C, int H, int W,
            int K, int pad, float* col) {
    const int Ho = H + 2 * pad - K + 1;
    const int Wo = W + 2 * pad - K + 1;

    for (int c = 0; c < C; ++c)
        for (int ky = 0; ky < K; ++ky)
            for (int kx = 0; kx < K; ++kx)
                for (int y = 0; y < Ho; ++y)
                    for (int x = 0; x < Wo; ++x) {
                        const int iy = y + ky - pad;
                        const int ix = x + kx - pad;
                        const float v = (iy >= 0 && iy < H && ix >= 0 && ix < W)
                                      ? in[(c * H + iy) * W + ix] : 0.0f;
                        const int row = y * Wo + x;
                        col[row * C * K * K + (c * K + ky) * K + kx] = v;
                    }
}`,
      },
      {
        type: "p",
        text: "CPU 上的性能上限由向量宽度与寄存器数量共同决定。128 位 NEON 一次处理 16 个 int8、8 个 fp16 或 4 个 fp32；ARMv8.2 的 dotprod 指令 sdot 把一个 16 字节向量与另一个向量做 4 组四元点积，一条指令完成 16 次乘加，i8mm 的 smmla 再把吞吐翻倍。微内核的典型结构是 M×N 的输出块加上 K 方向流水：权重预打包成 [Cout/4][K/16][4][16] 之类对缓存友好的布局，激活按 K 分块加载，累加器常驻寄存器。寄存器一旦不够就会 spill，性能断崖式下跌，所以 tile 尺寸要按目标架构实测确定，不能照搬论文参数。另一个细节是预打包本身有成本，权重只打包一次可以接受，激活若每次都要重排就不划算。此外，sdot 的累加顺序与标量实现不同，逐层对拍时要给这部分留出 1e-4 量级的容差。",
      },
      {
        type: "code",
        title: "int8 dotprod 微内核片段（AArch64）",
        language: "cpp",
        code: `#include <arm_neon.h>

// 一个像素、两个输出通道；acc 的 4 个 lane 是 K 方向的部分和
int32x4_t acc0 = vdupq_n_s32(0);
int32x4_t acc1 = vdupq_n_s32(0);

for (int k = 0; k < KC; k += 16) {
    const int8x16_t a = vld1q_s8(act + k);
    acc0 = vdotq_s32(acc0, a, vld1q_s8(w0 + k));
    acc1 = vdotq_s32(acc1, a, vld1q_s8(w1 + k));
}
const int32_t s0 = vaddvq_s32(acc0);   // 横向归约
const int32_t s1 = vaddvq_s32(acc1);
// 之后统一做 Requantize(s0, M0, shift) 写回 int8`,
      },
      {
        type: "p",
        text: "depthwise 卷积是另一类问题。它的计算量只有 K²·H·W·C，每个通道独立，没有跨通道累加，算术强度接近 1–2 FLOP/byte，几乎必然带宽受限。把它当普通卷积做 im2col 会凭空放大 K² 倍内存，正确做法是写 NHWC 下的向量化 kernel：一次加载相邻像素的同一通道，用滑动窗口复用，输出直接写回。若后面紧跟 pointwise（即 MobileNet 的 bottleneck），把两者融合成一个 kernel，省掉中间特征图的往返，往往比单独优化 depthwise 更有效。在很多机型上，depthwise 的耗时占比能到 30%–50%，却只贡献个位数百分比的 FLOPs，这就是“算力账”最容易骗人的地方。优化 depthwise 时优先考虑通道对齐：C 不是 16 的倍数时，尾部会退化成标量循环，损失可能超过 20%。",
      },
      {
        type: "p",
        text: "算子融合的收益来自消除中间张量的写回与重读。以 Conv+Add+ReLU 为例，不融合时要做三次全量访存：卷积写、Add 读改写、ReLU 读改写；融合后在卷积的 epilogue 里直接加 bias、加残差、clamp，只写一次。对 1×56×56×256 的 fp32 张量，一次读写约 6MB，省两次就是十几 MB 的带宽。融合的边界在于数据依赖：残差来自另一分支时，要保证该分支的输出在 epilogue 执行时已经就绪；跨 stride 或跨 layout 的融合则要先做转换，收益可能被抵消。因此融合不是越多越好，而是要看省下的访存是否大于新增的调度与寄存器压力。一个实用的判断是：融合后寄存器占用是否超过上限的一半，超过就拆开，避免 occupancy 下降。",
      },
      {
        type: "callout",
        tone: "info",
        title: "先问瓶颈在哪，再换算法",
        text: "移动 SoC 的 int8 峰值算力早已超过 10 TOPS，但真实卷积层常常只能跑到峰值的 20%–40%，差距主要来自数据搬运、布局转换与 kernel 启动。优化前先用 roofline 判断这一层该省算力还是省带宽，比盲目换算法有效。",
      },
      {
        type: "p",
        text: "判断一层是 compute-bound 还是 memory-bound，可以算它的算术强度，再和机器的 ridge point 比较。手机 CPU 的 int8 峰值大约几十 GOPS，DRAM 带宽约 50GB/s，ridge point 落在 1–2 FLOP/byte 附近；3×3 卷积在充分利用缓存时能超过这个值，depthwise 与逐元素算子则远低于它。实测更可靠：固定输入，分别把通道数减半、把分辨率减半，看耗时是否近似线性——对通道敏感多半是算力受限，对分辨率敏感多半是带宽受限。这个判断决定了优化方向：算力受限时换 Winograd 或更好的微内核，带宽受限时先做融合与布局，别急着换算法。",
      },
      {
        type: "list",
        items: [
          "先确认布局与前后算子一致，消掉不必要的 transform",
          "用 prepacking 把权重排成微内核友好的布局",
          "按 L2 大小做输出 tile，让激活块留在缓存",
          "能融合的 epilogue 尽量融合，减少中间张量",
          "最后才考虑 Winograd / FFT 等算法级变换",
        ],
      },
      {
        type: "p",
        text: "还有一个常被忽略的维度是线程与频率。同一个 kernel 在 1 个大核与 4 个小核上的最优 tile 可能不同，动态调频又会让测量结果漂移。工程上把 tile 参数与线程数一起做 autotune，在目标机型上跑几十组配置，选出稳态最优，而不是照搬论文里的参数。最后把 autotune 的结果固化进配置文件，按 SoC 与线程数索引，避免每次启动都重新搜索。配置要带机型白名单与超时，探测失败时回落到一组保守参数，而不是让推理卡在搜索里。",
      },
    ],
    interview: [
      {
        q: "为什么 1×1 卷积能直接当 GEMM，而 depthwise 卷积不能？",
        level: "高频",
        a: "1×1 卷积在每个输出像素上做的是通道维点积，展开成 (H·W, Cin) × (Cin, Cout) 的矩阵乘，K 维没有重叠，算术强度高，能直接复用成熟 GEMM 内核。depthwise 每个通道独立卷积，没有跨通道累加，计算量只有 K²·H·W·C，瓶颈在访存与 kernel 启动，强行做成 GEMM 只会放大内存。它需要专门的 NHWC 向量化内核，或与后续 pointwise 融合成一个 kernel。",
      },
      {
        q: "im2col 的内存代价有多大，什么情况下不该用？",
        level: "高频",
        a: "im2col 把输入按 K² 倍展开，3×3 就是 9 倍；一个 1×112×112×64 的 fp32 特征图展开后约 29MB，放不进多数手机的 L2，收益会被额外的读写吃掉。通道少、分辨率高、或者 depthwise 时，重排成本远大于 GEMM 的复用收益，应该改用隐式 GEMM 或直接卷积。实际实现通常按 tile 分块展开，让展开块留在缓存里，而不是整层 materialize。",
      },
      {
        q: "Winograd 减少了乘法，为什么端侧常常默认关闭？",
        level: "进阶",
        a: "它把乘法换成了更多加法、变换与中间缓冲，收益依赖通道数、tile 边界与缓存容量；变换矩阵含分数系数，fp16 下误差会放大，需要逐层精度回归；而且 stride>1、dilation、非 3×3 都不适用。端侧卷积往往本来就在带宽受限区，减少乘法未必减少时间。因此它通常作为按层可选优化，由 autotune 在真实设备上决定是否启用，而不是全局默认。",
      },
      {
        q: "写一个高效的 int8 NEON 卷积，关键点是什么？",
        level: "进阶",
        a: "第一是数据布局：权重预打包成对微内核连续的格式，激活按 K 分块，避免每次加载都做跨步 gather。第二是寄存器分块：用 M×N 的输出块让累加器常驻，减少 load/store，同时给 K 流水留出预取空间。第三是选对指令：ARMv8.2 用 sdot，ARMv8.6 用 smmla，回退路径要有 fp32 或标量实现。最后是边界处理与 requantization 的向量化，尾部 tile 用掩码而不是分支，否则分支预测会吃掉小层的收益。",
      },
      {
        q: "如何判断一个卷积层该优化计算还是访存？",
        level: "系统",
        a: "先算算术强度：每输出像素 Cin·K² 次乘加，除以实际搬运的字节数，再和设备的 ridge point 比较。手机 CPU 的 int8 ridge point 大约 1–2 FLOP/byte，3×3 大通道卷积通常高于它，depthwise 与逐元素算子则远低于它。实测可以用控制变量法：通道减半与分辨率减半，看耗时对哪个更敏感。判断清楚后再选手段——算力受限换微内核或 Winograd，带宽受限先做融合、布局与缓存分块。",
      },
      {
        q: "给定一个端侧卷积算子，你的优化路线是什么？",
        level: "系统",
        a: "先建立基线：固定输入、固定频率、跑够 warmup，记录 p50 与峰值内存。然后用 roofline 与 profiler 判断瓶颈，优先消除布局转换与不必要的中间张量，再做权重预打包和输出 tile，让数据留在缓存。接着在 epilogue 里融合 bias、激活与残差，减少写回。最后才评估 Winograd 或更低比特量化。每一步都用同一套基准回归，确认收益不是来自频率波动或缓存预热。",
      },
    ],
    quiz: [
      {
        q: "Winograd F(2×2, 3×3) 计算一个 2×2 输出块，乘法次数从 36 降到多少？",
        options: ["18", "16", "12", "9"],
        answer: 1,
        explanation: "直接卷积需要 4×9 = 36 次乘法；Winograd 在 4×4 变换域做 16 次逐点乘，减少 2.25 倍。代价是额外的变换加法与分数系数的精度风险。",
      },
      {
        q: "128 位 NEON 寄存器一次能容纳多少个 int8 元素？",
        options: ["4", "8", "16", "32"],
        answer: 2,
        explanation: "128 位 = 16 字节，因此是 16 个 int8、8 个 fp16 或 4 个 fp32。sdot 正是利用这 16 个 int8 做 4 组四元点积。",
      },
      {
        q: "depthwise 卷积的乘加次数（MACs）约为多少？",
        options: ["K²·H·W·C²", "K²·H·W·C", "H·W·C²", "K²·H·W·C/2"],
        answer: 1,
        explanation: "每个通道独立做 K×K 卷积，共 C 个通道，因此是 K²·H·W·C。它没有跨通道累加，算术强度低，通常是带宽受限而非算力受限。",
      },
    ],
  },
  {
    id: "transformer-kv-cache",
    domainId: "edge-ai",
    module: "运行时与部署",
    title: "Transformer 推理与 KV Cache",
    subtitle: "prefill 拼算力，decode 拼带宽，长上下文先拼内存。",
    minutes: 46,
    difficulty: 3,
    tags: ["transformer", "KV cache", "GQA", "prefill", "decode"],
    keyPoints: [
      "自回归推理分 prefill 与 decode，两者瓶颈分别是算力与带宽",
      "KV 字节数 = 2·L·H_kv·d_head·S·B·bytes，上下文翻倍内存就翻倍",
      "GQA 用少量 KV head 换取数倍内存下降，是端侧长上下文的前提",
      "分页 KV 消除预分配浪费，并让前缀缓存可跨轮复用",
      "KV 量化与淘汰都会累积误差，必须用困惑度与任务指标双重验证",
    ],
    sections: [
      {
        type: "h",
        text: "两个阶段，两种瓶颈",
      },
      {
        type: "p",
        text: "Transformer 的每一层都在做同一件事：把当前 token 的表示投影成 Q、K、V，用 Q 与历史 K 做点积得到注意力权重，再对 V 加权求和。训练时整段序列并行计算，推理时却必须逐 token 生成，因为第 t 个 token 依赖前 t−1 个 token 的输出。这个自回归特性把推理切成两个阶段：prefill 一次处理整段 prompt，decode 每次只处理一个新 token。两个阶段的性能特征完全不同，优化手段也完全不同，混在一起谈“推理速度”没有意义。prefill 的并行度按 token 展开，decode 的并行度只能按 head 与 batch 展开，这是两者 kernel 设计不同的根本原因。这也解释了为什么同一个模型在短 prompt 与长 prompt 下体感差异明显：短 prompt 几乎全是 prefill，长 prompt 之后是漫长的 decode，用户等待的是两段性质不同的时间。prefill 的耗时随 prompt 长度超线性增长，长文档首次问答的等待几乎都花在这里。",
      },
      {
        type: "p",
        text: "KV Cache 的本质是用内存换计算。没有缓存时，生成第 t 个 token 要把前 t−1 个 token 的 K/V 全部重算，单步开销随上下文长度平方增长；缓存后只算新 token 的 K/V 并追加，单步降到线性。代价是内存：每层、每个 KV head、每个 token 都要存一份 K 和一份 V，字节数为 2·L·H_kv·d_head·S·B·bytes。以 32 层、8 个 KV head、head_dim 128、fp16、4096 上下文为例，单条序列就是 512MiB；若换成 32 个 head 的 MHA，同样上下文要 2GiB，端侧直接出局。所以 GQA 不是可选项，而是端侧长上下文的前提。估算时还要乘上并发与对齐：端侧虽然 batch=1，但多轮对话会保留历史，实际占用接近各轮之和；分页对齐、scale 与 zero point 也要算进去，通常再加一成。如果同时开多个会话，KV 会按会话数线性叠加，这是很多“内存泄漏”告警的真实来源。",
      },
      {
        type: "table",
        headers: ["方案", "KV heads", "每 token 每层", "4096 上下文（32 层）", "备注"],
        rows: [
          ["MHA", "32", "16KB", "2GiB", "质量最好，端侧不可行"],
          ["GQA", "8", "4KB", "512MiB", "主流折中，4 个 query 共享 1 个 KV"],
          ["MQA", "1", "512B", "64MiB", "省内存，质量下降明显"],
        ],
      },
      {
        type: "p",
        text: "prefill 是计算密集的。它要把 S 个 token 的 Q 与 K 做 S×S 的注意力，FLOPs 随 S² 增长；对 4096 上下文、32 层、d=4096 的模型，注意力部分约 8.8 TFLOP，在 30 TOPS 的 NPU 上理论需要 0.3 秒，实际受限于带宽与利用率通常更久。decode 则相反：batch=1 时每步只算一个 token，矩阵乘退化成矩阵向量乘，算力用不上，时间几乎全花在把权重与 KV 从 DRAM 搬进缓存。3B 参数、4bit 量化约 1.5GB，按 50GB/s 的有效带宽算，单步下限就是 30ms，也就是 33 token/s 的天花板；真实实现能到一半就算不错。所以端侧 LLM 的体感优化重点常常不在 decoder 的算力，而在把 decode 的权重读取压到最少：4bit 量化、算子融合、KV 分页，都是围绕带宽做文章。这也意味着 decode 的优化对电量更敏感：搬运的每一个字节都直接对应功耗。",
      },
      {
        type: "code",
        title: "GQA 的 KV 追加：按 head 分组寻址",
        language: "cpp",
        code: `struct KVCache {
    int layers, kv_heads, head_dim, capacity;
    std::vector<int8_t> k, v;   // [L][H_kv][S][D]

    int8_t* K(int l, int h, int t) {
        return k.data() + ((l * kv_heads + h) * capacity + t) * head_dim;
    }
    int8_t* V(int l, int h, int t) {
        return v.data() + ((l * kv_heads + h) * capacity + t) * head_dim;
    }
};

// 每个 KV head 服务 group 个 query head：q_head / group 即 kv_head 索引
// QuantizePerHead 由量化模块提供，按 head 的 scale 写入 int8
void AppendToken(KVCache& c, int layer, int pos,
                 const float* k_new, const float* v_new) {
    for (int h = 0; h < c.kv_heads; ++h) {
        QuantizePerHead(k_new + h * c.head_dim,
                        c.K(layer, h, pos), c.head_dim, scale_k[h]);
        QuantizePerHead(v_new + h * c.head_dim,
                        c.V(layer, h, pos), c.head_dim, scale_v[h]);
    }
}`,
      },
      {
        type: "p",
        text: "长上下文还会带来分配问题。若按最大长度预分配 KV，短请求会浪费大量内存；若动态扩容，又会产生碎片与拷贝。PagedAttention 把 KV 切成固定大小的 block（常见 16 个 token），用 block table 做逻辑到物理的映射，按需分配，浪费不超过一个 block。它最初为服务端的多请求批处理设计，端侧同样受益：多轮对话可以共享前缀 block（copy-on-write），长文档问答可以先把文档的 KV 固化，后续问题复用。代价是寻址多了一次间接跳转，kernel 要按 block 组织访存，写 kernel 的复杂度明显上升。分页的另一个收益是可预测：无论请求多长，分配粒度都是 block，峰值内存可以按 block 数精确估算，这对需要在加载前做准入判断的端侧尤其重要。",
      },
      {
        type: "code",
        title: "分页 KV：block table 寻址",
        language: "cpp",
        code: `struct BlockTable {
    static constexpr int kBlock = 16;   // 每块 16 个 token
    std::vector<int32_t> table;         // 逻辑块 -> 物理块，-1 表示未分配

    const int8_t* K(const KVCache& c, int l, int h, int t) const {
        const int logical = t / kBlock;
        const int offset  = t % kBlock;
        const int phys    = table[logical];
        const int blocks = c.capacity / kBlock;   // 物理块数
        return c.k.data() + (((l * c.kv_heads + h) * blocks + phys)
                             * kBlock + offset) * c.head_dim;
    }
};`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "长上下文首先是内存问题",
        text: "8GB 手机上系统与 App 已占去大半，留给模型的常驻内存往往只有 1–2GB。把上下文从 4k 提到 32k，KV 会涨 8 倍，先撞墙的一定是内存而不是算力。任何长上下文方案都要先回答：KV 存在哪、峰值多少、超出时淘汰谁。",
      },
      {
        type: "p",
        text: "KV 量化是最直接的省内存手段。fp16 换成 int8 可以把 KV 减半，代价是注意力分数与 value 的量化噪声，长上下文时误差会累积。工程上通常按 head 或按 token 做 scale，保留首尾若干 token 为 fp16，中间段用 int8；再激进一点可以上 4bit，但需要离群值处理，否则困惑度明显上升。淘汰策略则要小心：直接丢最老的 token 会让模型丢失开场指令，常见做法是保留 attention sink（前几个 token）加滑动窗口，或者按累计注意力分数淘汰低贡献 token。量化粒度也有讲究：per-head 比 per-tensor 更稳，per-token 能适应不同位置的动态范围，但会多存一份 scale，抵消一部分收益。量化与淘汰叠加时，要先量化再淘汰，否则淘汰后重算 scale 会让已缓存的块整体失效。",
      },
      {
        type: "p",
        text: "端侧通常 batch=1，但“批”的思想仍然有用：多轮对话可以把上一轮的 KV 作为前缀缓存复用，避免每轮重算历史；系统提示词与工具描述是固定的，可以在会话初始化时预填并缓存。这样首 token 延迟只与新增文本有关，而不是与整段上下文成正比。代价是缓存要跨请求管理生命周期，用户切换会话或修改系统提示时要失效，否则会读到错误的上下文。缓存命中率因此成为一个值得监控的指标。前缀缓存的失效策略要保守：只要系统提示、工具列表或历史被修改，就必须整体失效，宁可多算一次 prefill，也不要把错误的 KV 带进后续生成。",
      },
      {
        type: "list",
        items: [
          "权重 4bit、KV int8，先算清内存账再谈速度",
          "prefill 用大 tile 吃满算力，decode 走 GEMV 省带宽",
          "GQA 配合滑窗与 attention sink 控制上下文增长",
          "前缀缓存复用系统提示与多轮历史",
          "按 token 统计首 token 延迟与稳态速率的 p50/p99",
        ],
      },
      {
        type: "p",
        text: "端侧 LLM 的取舍顺序和云端不同。云端可以堆 GPU、加 batch，端侧只能压内存、控功耗。经验配置是：3B 以下模型、4bit 权重、2k–4k 上下文、KV int8、单线程或双线程绑定大核；再大就要考虑分层加载或与云端协同。评测时不要只看 token/s，还要看首 token 延迟、连续生成十分钟后的降频曲线、以及内存峰值是否触发后台查杀。如果模型支持工具调用，还要把工具返回结果的 KV 一并纳入预算。另一个现实约束是模型加载时间：4bit 权重虽然小，解包与重排仍然要几百毫秒，推理框架应把加载拆成 mmap、校验、预热三步，让首帧尽快可用。",
      },
      {
        type: "p",
        text: "最后，别把“能跑”当成“能用”。一个 3B 模型在旗舰机上跑到 20 token/s，在中端机上可能只有 6 token/s，而用户对低于 10 token/s 的容忍度很低。上线前要在目标机型的最低配版本上实测，并准备好降级到更小模型或云端的开关，降级策略要和产品一起设计，而不是等线上卡顿再说。把降级做成运行时策略而不是编译期开关：内存不足时缩上下文，温度过高时降并发，网络可用时切云端，用户几乎无感，这些策略要在真机上用故障注入验证。",
      },
    ],
    interview: [
      {
        q: "prefill 和 decode 的瓶颈为什么不同？",
        level: "高频",
        a: "prefill 一次处理整段 prompt，Q 与 K 的矩阵乘规模是 S×S×d，算力需求随 S² 增长，属于 compute-bound，优化要靠更大的 tile、更高的 MAC 利用率与更少的 kernel 启动。decode 每步只处理一个 token，矩阵乘退化成矩阵向量乘，算力大量闲置，时间花在读权重与 KV 上，属于 memory-bound，优化要靠量化、GQA、KV 压缩与带宽利用率。两者要用不同的基准分别测量，不能用平均 token/s 掩盖。",
      },
      {
        q: "GQA 为什么能显著减少 KV，而精度损失通常很小？",
        level: "高频",
        a: "GQA 让多个 query head 共享同一组 K/V head，KV 内存按 H/H_kv 的比例下降，比如 32 个 query head 配 8 个 KV head 就是 4 倍。它可行的原因是注意力头的冗余度较高，多个 query 关注的特征可以用同一组键值近似表达；训练时通过 uptrain 让模型适应这种共享，损失通常很小。MQA 把共享推到极致（1 个 KV head），内存最省但质量下降明显，GQA 是两者之间的工程折中。",
      },
      {
        q: "给你层数、KV head 数、head_dim 和上下文长度，怎么估 KV 内存？",
        level: "进阶",
        a: "用 2·L·H_kv·d_head·S·B·bytes：2 表示 K 和 V，L 是层数，S 是上下文 token 数，B 是并发序列数，bytes 是每个元素的字节数。以 32 层、8 个 KV head、head_dim 128、4096 token、fp16 为例，单序列就是 512MiB。估算时要乘上分页与对齐的额外开销，通常再加 5%–10%。这个数字决定模型能不能常驻，也决定上下文上限，应该在任何优化之前先算出来。",
      },
      {
        q: "端侧要做长上下文，有哪些可行手段？",
        level: "进阶",
        a: "第一是结构层面用 GQA 或 MQA 降低 KV 增长斜率；第二是存储层面做 int8/4bit KV 量化与分页分配，避免预分配浪费；第三是算法层面用滑动窗口、attention sink 或按注意力分数淘汰，把有效上下文压到内存预算内；第四是系统层面做前缀缓存与分块 prefill，让首 token 不必等待整段历史。每种手段都会带来精度或实现复杂度，必须用长文档问答、多轮对话等真实任务验证，而不是只看困惑度。落地方案通常是几种手段的组合，按内存预算逐项启用。",
      },
      {
        q: "设计一个端侧 LLM 推理引擎，核心模块有哪些？",
        level: "系统",
        a: "自下而上包括：算子库（GEMV、attention、RoPE、LayerNorm、采样）与量化 kernel，KV 管理器（分页分配、前缀共享、量化、淘汰），调度器（prefill/decode 切换、chunked prefill、超时与降级），以及会话层（模板、停止符、工具调用）。工程上还要有模型加载与内存规划、热管理、逐 token 打点与崩溃恢复。最关键的设计约束是内存峰值与首 token 延迟，其他模块都应围绕这两个指标做取舍。",
      },
      {
        q: "KV 量化和淘汰分别有什么风险，怎么验证？",
        level: "系统",
        a: "量化会引入注意力分数与 value 的噪声，短上下文时几乎无感，长上下文会累积成明显的质量下降，表现为重复、丢指令或事实错误。淘汰的风险是丢掉关键信息，尤其是开场指令与用户约束，直接删最老的 token 最容易踩坑。验证要同时看困惑度、长文档 QA 的准确率、多轮对话的指令遵循率，并按上下文长度分桶；此外要检查极端输入，例如超长系统提示或单轮超长文档，确认不会越界或崩溃。",
      },
    ],
    quiz: [
      {
        q: "32 层、8 个 KV head、head_dim=128、上下文 2048、fp16 的 KV Cache 约为多少？",
        options: ["64MiB", "128MiB", "256MiB", "512MiB"],
        answer: 2,
        explanation: "2×32×8×128×2048×2 字节 = 268,435,456 字节 = 256MiB。把上下文翻倍到 4096 就是 512MiB，这也是长上下文在端侧最先撞到的墙。",
      },
      {
        q: "batch=1 的 decode 阶段，主要瓶颈是什么？",
        options: ["矩阵乘的算力不足", "线程调度开销", "采样器的随机数生成", "权重与 KV 的内存带宽"],
        answer: 3,
        explanation: "单 token 的矩阵乘退化为 GEMV，算力利用率很低，时间主要花在把权重和 KV 从 DRAM 搬进缓存。因此 decode 的优化方向是量化、GQA 与提高带宽利用率。",
      },
      {
        q: "MQA 的 KV head 数量是多少？",
        options: ["等于层数", "1", "等于 query head 数", "等于 head_dim"],
        answer: 1,
        explanation: "MQA 让所有 query head 共享唯一一组 K/V，KV 内存最小，但质量下降通常比 GQA 明显。GQA 则是介于 MHA 与 MQA 之间的分组共享。",
      },
    ],
  },
  {
    id: "runtime-memory",
    domainId: "edge-ai",
    module: "运行时与部署",
    title: "推理运行时的内存与线程",
    subtitle: "峰值内存决定生死，线程模型决定它能不能稳定跑满。",
    minutes: 40,
    difficulty: 3,
    tags: ["runtime", "arena", "memory planner", "thread pool", "scheduling"],
    keyPoints: [
      "推理内存由权重、激活、workspace、KV 与 I/O 五部分组成，优化手段各不相同",
      "arena 一次性分配、按生命周期复用偏移，消除碎片与 malloc 抖动",
      "峰值内存是时间轴上的最大值，取决于拓扑序与张量生命周期",
      "线程数不是越多越好，大小核异构与降频会让最优值随设备漂移",
      "PSS 与 RSS 的差异决定了系统会不会杀你，测试要用 PSS 加峰值",
    ],
    sections: [
      {
        type: "h",
        text: "内存从哪来，到哪里去",
      },
      {
        type: "p",
        text: "推理运行时的内存可以拆成五块：权重、激活、workspace、KV cache 与 I/O 缓冲。权重最大且只读，适合 mmap 共享；激活随层产生与销毁，是复用的主要对象；workspace 是 GEMM 分块、Winograd 变换、排序等算子的临时区；KV 在 LLM 场景会随上下文线性增长；I/O 缓冲则与摄像头、音频、GPU 纹理绑定。五块的峰值不一定同时出现，但 OOM 只看它们叠加后的最高点，所以优化必须按时间轴而不是按模块做。端侧还有一个隐形成分：模型加载时的临时缓冲。解包、重排、校验都可能短暂申请与权重等大的内存，若不及时释放，峰值会凭空翻倍。",
      },
      {
        type: "p",
        text: "arena 是端侧运行时的标准做法：启动时一次性申请一大块对齐内存，之后所有张量都在这块内存里按偏移切分，不再调用 malloc。好处有三：没有碎片，没有分配器锁竞争，地址稳定便于 GPU/NPU 映射。代价是要自己做事先规划——每个张量的偏移在加载时算好，运行期只做指针加法。对齐通常取 64 或 256 字节，既满足 SIMD 访存，也满足多数 NPU 的 DMA 要求；对齐会带来内部碎片，规划时要把这部分算进峰值。arena 的容量要按峰值加安全余量申请，而不是按平均；申请失败时要有降级路径，例如缩小 batch、缩短上下文或改用流式加载。对齐到 256 字节在 6MB 激活上浪费不到 1%，但对大量小张量会累积成几 MB，规划时要按张量数量估算。arena 还可以按后端拆分：CPU 与 NPU 各一块，避免跨设备映射时的缓存一致性问题。",
      },
      {
        type: "table",
        headers: ["组成", "典型占比", "生命周期", "优化手段"],
        rows: [
          ["权重", "40%–70%", "会话级，可 mmap 共享", "量化、mmap、按需加载"],
          ["激活", "20%–40%", "逐层，可复用", "arena 复用、in-place、融合"],
          ["workspace", "5%–15%", "算子级", "分块、上限约束、复用"],
          ["KV cache", "LLM 场景主导", "会话级，随上下文增长", "GQA、int8、分页、滑窗"],
          ["I/O 缓冲", "5%–10%", "帧级", "零拷贝、双缓冲、直写"],
        ],
      },
      {
        type: "p",
        text: "峰值内存不是各张量大小之和，而是时间轴上的最大值。一个张量在最后一个消费者执行完后就可以释放，它的生命周期是一个区间；把区间画出来，问题就变成区间图着色：重叠的区间不能共用同一块内存，不重叠的可以复用。ResNet 的残差连接会把早期特征的生命周期拉得很长，MobileNet 的 inverted residual 同样如此，这些“长命”张量是峰值的主要贡献者。拓扑序也会影响峰值：先执行能尽早释放大张量的分支，往往比按图顺序执行省下几十 MB。实测时可以在每个算子前后打点，画出 live bytes 曲线，峰值出现的位置往往和直觉不同：有时是 concat，有时是反卷积的 workspace。规划器最好输出每个张量的偏移表，加载时打印前十个大张量，方便人工复核。偏移表与模型哈希一起入库，线上崩溃时可以直接比对是不是同一份规划。",
      },
      {
        type: "code",
        title: "按生命周期区间复用偏移的 arena 规划",
        language: "cpp",
        code: `struct Live { size_t begin, end, bytes, offset; };

// 简化版：按开始时间排序，释放已结束的张量，再找不与活跃区间冲突的偏移
void PlanOffsets(std::vector<Live>& tensors, size_t align) {
    std::sort(tensors.begin(), tensors.end(),
              [](const Live& a, const Live& b) { return a.begin < b.begin; });

    std::vector<Live*> active;
    size_t high_water = 0;
    for (Live& t : tensors) {
        for (auto it = active.begin(); it != active.end();) {
            it = ((*it)->end <= t.begin) ? active.erase(it) : it + 1;
        }
        size_t offset = 0;
        for (;;) {
            bool conflict = false;
            for (Live* a : active) {
                const size_t a_end = a->offset + RoundUp(a->bytes, align);
                if (offset < a_end && a->offset < offset + t.bytes) {
                    offset = RoundUp(a_end, align);
                    conflict = true;
                    break;
                }
            }
            if (!conflict) break;
        }
        t.offset = offset;
        high_water = std::max(high_water, t.offset + t.bytes);
        active.push_back(&t);
    }
    // high_water 即规划后的峰值，据此一次性申请 arena
}`,
      },
      {
        type: "p",
        text: "线程模型决定了这些内存能不能被及时喂满。手机 SoC 常见 1 个超大核、3 个大核、4 个小核的三簇结构，新一代也有 1+3+2+2 的四簇布局；簇间共享 L3，但频率与缓存不同。GEMM 按输出行分块并行时，任务粒度太细会让调度开销盖过计算，太粗则出现长尾；经验是每块至少几毫秒的工作量，或者按 L2 大小反推 tile 数。线程数超过物理核会引入上下文切换与降频，通常取物理大核数或大核数加一；如果同时用 GPU/NPU，还要给驱动线程留出核心，否则 CPU 侧排队会把加速器的收益吃掉。大小核之间的数据共享也有成本：跨簇访问 L3 的延迟明显高于簇内，把同一层的分块固定在同一簇上，能减少缓存乒乓。",
      },
      {
        type: "code",
        title: "带粒度控制的并行 for（持久线程池的简化版）",
        language: "cpp",
        code: `void ParallelFor(int64_t n, int64_t grain,
                 const std::function<void(int64_t, int64_t)>& fn,
                 ThreadPool& pool) {
    const int64_t tasks = (n + grain - 1) / grain;
    std::atomic<int64_t> next{0};

    auto worker = [&] {
        for (;;) {
            const int64_t t = next.fetch_add(1, std::memory_order_relaxed);
            if (t >= tasks) return;
            fn(t * grain, std::min(n, (t + 1) * grain));
        }
    };
    // 主线程也参与，避免小任务全压在唤醒开销上
    pool.Run(worker, /*threads=*/pool.Size() - 1);
    worker();
    pool.WaitAll();
}`,
      },
      {
        type: "p",
        text: "调度不只是“按拓扑序跑”。同一个 DAG 可以有多种合法顺序，选择哪一种会影响峰值内存、缓存局部性与并行度。实用策略是：优先执行能让大张量尽早释放的分支，把独立的 elementwise 分支合并到同一段以提高缓存命中，尽量让相邻算子共享布局以避免转换。多后端时还要考虑流同步——CPU 与 GPU 交替执行时，中间张量要保留到同步点之后，生命周期会被拉长，峰值随之上升。如果图里有动态控制流，生命周期无法静态确定，就要退化成引用计数加预留缓冲，峰值会更高，设计时要留出余量。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "平均内存没有意义",
        text: "系统只看峰值：一次推理中某 50ms 的尖峰就足以触发 low memory killer。优化时要用时间序列采样加峰值统计，而不是看稳定后的平均值；同时区分 PSS 与 RSS，前者把共享页按比例分摊，更接近系统实际的回收压力。",
      },
      {
        type: "p",
        text: "Android 的内存现实比桌面苛刻。应用有 Java 堆上限，native 内存虽然不受该上限约束，但会计入整机压力；后台进程随时可能被 LMK 杀掉，前台应用也要为系统留出余量。32 位进程还有地址空间限制，大模型直接加载会失败，因此端侧推理基本要求 arm64。测试时用 dumpsys meminfo 看 PSS，用 Perfetto 看时间序列，用 heaptrack 或 malloc debug 查泄漏；不要只看一次 adb shell 的瞬时值。在低内存设备上，先释放页缓存与解压临时缓冲，再申请 arena，成功率会高很多。还要注意纹理与 ion 内存：GPU delegate 的输入输出常常需要额外的 staging buffer，这部分不计入 native heap，却计入整机 PSS。",
      },
      {
        type: "list",
        items: [
          "权重 mmap 并量化，避免启动时整块拷贝",
          "激活走 arena，按生命周期复用偏移并记录峰值",
          "elementwise 尽量 in-place，减少一次性缓冲",
          "workspace 设上限，超限时退化为分块执行",
          "按物理核数设置线程，并留出驱动线程的余量",
        ],
      },
      {
        type: "p",
        text: "测量方法决定了优化是否可信。固定输入、固定线程数、关闭后台同步，先跑几十次 warmup 让页缓存与频率稳定，再采样峰值与 p99。对比两个版本时交替运行，避免热降频把后跑的版本拖慢。内存回归要同时记录峰值、稳态与分配次数；延迟回归要同时记录 p50 与 p99。只有把测量做成可重复的基准，优化才不会变成“感觉快了”。对多线程分配还要打开 malloc 的线程缓存统计，确认没有线程在小对象上反复申请释放。",
      },
      {
        type: "p",
        text: "最后，内存与延迟经常是矛盾的：更大的 batch 提高吞吐但抬高峰值，更多的线程缩短单次延迟但增加功耗与调度抖动。端侧的正确做法是先定峰值上限与帧预算，再在这个约束里找最快配置，而不是先追求最快再想办法省内存。约束顺序反过来，通常会得到一堆无法上线的“最优解”。把约束写成配置并纳入 CI，每次模型更新自动跑峰值与 p99 回归，才能防止“优化一个模块、拖垮整机”的情况。",
      },
    ],
    interview: [
      {
        q: "arena 相比逐个 malloc 的优势是什么，代价是什么？",
        level: "高频",
        a: "arena 一次性申请大块内存，所有张量按预计算偏移切分，运行期没有分配器锁竞争、没有碎片、地址稳定，便于 GPU/NPU 映射与缓存预取。代价是必须事先做生命周期分析与偏移规划，动态 shape 或运行期才确定的尺寸处理起来更复杂，对齐也会带来内部碎片。它适合推理这种图固定、生命周期可静态推导的场景，不适合频繁变长的通用分配。",
      },
      {
        q: "推理的峰值内存怎么算，怎么降？",
        level: "高频",
        a: "把每个张量的生命周期画成区间，求时间轴上重叠区间的最大字节和，再乘上对齐与分页开销；权重、KV、workspace 要分别按各自的生命周期叠加。降低峰值的手段包括：按拓扑序优先释放大张量、把 elementwise 改成 in-place、融合减少中间张量、对 workspace 设上限并分块、权重 mmap 或量化。验证时要用时间序列采样，确认峰值出现在预期位置。",
      },
      {
        q: "线程池大小应该怎么定？",
        level: "进阶",
        a: "先看物理核与簇结构，通常取大核数，或大核数加一以覆盖主线程的调度空档；超过物理核会带来上下文切换与降频，吞吐反而下降。然后看任务粒度：粒度太细时线程唤醒与同步开销占比高，应该增大 grain 或减少线程。还要给 GPU/NPU 驱动留出核心，否则 CPU 侧排队会掩盖加速器收益。最终值要在目标机型上实测，并随热状态动态调整。",
      },
      {
        q: "为什么把推理线程绑定到大核不一定最快？",
        level: "进阶",
        a: "大核频率高但功耗也高，持续负载会更快触发降频，十分钟后的稳态性能可能不如大小核混跑；小核能效更好，适合带宽受限或轻量算子。绑核还会让调度器失去迁移能力，遇到大核被系统占用时只能排队。正确做法是按算子类型分工：计算密集的 GEMM 用大核，访存密集或后台任务用能效核，并留出迁移余量；同时用真实的长时负载验证，而不是只看短时跑分。",
      },
      {
        q: "设计一个推理内存 planner，关键步骤是什么？",
        level: "系统",
        a: "先做形状推导与生命周期分析，得到每个张量的定义点、最后使用点和字节数；再按拓扑序生成候选执行顺序，对每种顺序做区间复用分配，计算峰值；然后在峰值、并行度与缓存局部性之间选一个折中。工程上要处理对齐、in-place、动态 shape 与多后端同步点，并为每个张量记录偏移与所有者。最后用真实模型回归峰值，任何超过预算的模型在加载阶段就拒绝，而不是等运行到一半 OOM。",
      },
      {
        q: "线上偶发 OOM，你会怎么排查？",
        level: "系统",
        a: "先确认是 native 还是 Java 堆，区分 PSS 峰值与 RSS；再看 OOM 前的输入特征，是否出现了超长文本、超高分辨率或异常 batch。然后用时间序列采样复现峰值，检查是否有未释放的会话、重复加载的模型、或缓存无限增长。常见根因是 KV/特征缓存没有上限、异常路径提前 return 导致引用未释放、以及多线程竞争下的重复分配。修复后要加峰值水位告警与加载前的内存准入检查。",
      },
    ],
    quiz: [
      {
        q: "一个中间张量在什么时候可以被 arena 复用？",
        options: ["最后一个消费者执行完成后", "算子开始执行时", "整个推理结束后", "下一次 malloc 时"],
        answer: 0,
        explanation: "张量的生命周期从定义点延续到最后一个消费者；此后不再被读取，偏移即可复用。提前复用会让后续消费者读到被覆盖的数据，是典型的隐蔽错误。",
      },
      {
        q: "推理线程数超过物理核数，最可能发生什么？",
        options: ["线性加速", "内存占用减半", "上下文切换与降频，吞吐可能下降", "自动启用大小核"],
        answer: 2,
        explanation: "超额订阅会让线程争抢物理核，增加上下文切换与缓存抖动，持续负载下还可能提前触发降频。线程数应围绕物理核数与任务粒度来确定。",
      },
      {
        q: "PSS 与 RSS 的主要区别是什么？",
        options: ["PSS 只统计 native 内存", "RSS 不包含文件映射", "两者完全相同", "PSS 把共享页按比例分摊到进程"],
        answer: 3,
        explanation: "RSS 统计进程映射的全部物理页，共享库会被每个进程重复计算；PSS 按共享比例分摊，更接近该进程对系统内存的真实压力，因此 Android 的内存评估常用 PSS。两者都只统计驻留物理页，不含已被换出的部分。",
      },
    ],
  },
  {
    id: "hardware-acceleration",
    domainId: "edge-ai",
    module: "运行时与部署",
    title: "GPU、NPU 与委托分区",
    subtitle: "加速不是打开开关，而是把图切在正确的位置。",
    minutes: 41,
    difficulty: 3,
    tags: ["NNAPI", "GPU delegate", "QNN", "CoreML", "NPU"],
    keyPoints: [
      "delegate 按算子白名单切图，切得越碎，边界拷贝与同步越多",
      "GPU 适合数据并行的卷积与矩阵乘，代价是 shader 编译与布局转换",
      "NPU 能效最好但约束最多，context binary 缓存决定初始化成本",
      "NNAPI 自 Android 15 起废弃，老设备兼容与新设备选型要分开",
      "每个后端都要独立建精度基线与已知差异清单",
    ],
    sections: [
      {
        type: "h",
        text: "委托是一次图划分",
      },
      {
        type: "p",
        text: "加速后端不是“打开开关就变快”，而是把图切成若干子图，分别交给 CPU、GPU、NPU 执行。切分由 delegate 的算子白名单决定：支持的节点进加速器，不支持的留在 CPU，边界处插入拷贝与同步。子图越多，边界越多，每次边界都要把张量从一块内存搬到另一块，并等待两端完成。很多“接了 NPU 反而更慢”的案例，根因就是切得太碎，拷贝与同步吃掉了算力收益。delegate 的选择因此是一个图划分问题：在算子覆盖、边界成本与后端吞吐之间找最优，而不是简单地把所有节点推给 NPU。一个实用的起点是用 profiling 工具确认每个节点的实际后端，再逐段计时，确认边界成本是否可接受。分区报告还能暴露一个常见问题：某些节点名义上被支持，实际仍由 CPU 执行。",
      },
      {
        type: "p",
        text: "GPU delegate 适合卷积、矩阵乘、归一化这类数据并行算子，fp16 下吞吐通常是 CPU 的数倍。它的代价在别处：shader 首次编译可能几百毫秒，必须在初始化阶段完成并缓存；动态 shape 会触发重新编译；纹理布局要求 NHWC，遇到 NCHW 算子要插入转换。GPU 与 CPU 共享内存的带宽也有限，频繁往返还不如让整段留在 GPU。移动 GPU 还会与 UI 渲染争抢资源，推理期间掉帧是常见投诉。因此 GPU 更适合“整段可 offload 的视觉模型”，而不是零散算子。如果模型里混排卷积与 transformer，最好按块拆分，让 GPU 连续处理同一类算子，减少来回切换。如果模型以 NCHW 导出，先在转换阶段改成 NHWC，比在运行时插入转换更便宜。",
      },
      {
        type: "table",
        headers: ["后端", "典型精度", "优势", "主要约束", "适用"],
        rows: [
          ["CPU（XNNPACK）", "fp32 / int8", "算子最全、行为可预期", "算力与带宽有限", "小模型、控制流、兜底"],
          ["GPU delegate", "fp16 / fp32", "吞吐高，适合卷积与 attention", "shader 编译、动态 shape 弱", "视觉、实时滤镜"],
          ["NPU（QNN/HTP）", "int8 / fp16", "能效最好、算力最高", "算子白名单、布局受限", "常驻、长时间推理"],
          ["Core ML / ANE", "fp16", "Apple 平台能效最佳", "仅 Apple、需转换模型", "iOS 应用"],
          ["NNAPI", "int8 / fp16", "系统级抽象、覆盖面广", "Android 15 起废弃", "老设备兼容"],
        ],
      },
      {
        type: "p",
        text: "NPU 的算力与能效最好，但约束也最多。以 Hexagon HTP 为例，它偏好定点与 fp16、要求特定的张量布局与对齐，算子白名单之外的节点会回退；首次加载要把图编译成 context binary，耗时可达数秒，必须缓存复用。Core ML 的 ANE 类似：只接受特定算子与形状，动态维度往往直接落到 CPU。NPU 的价值在长时间、常驻的负载，例如语音唤醒、视频通话降噪；短时、偶发的推理未必能摊薄初始化成本。判断是否值得，要算初始化摊销：一次会话只推理几次，几秒的编译成本永远摊不平。缓存 context binary 时要用模型哈希加驱动版本做键，驱动升级后旧缓存可能失效甚至算错。",
      },
      {
        type: "code",
        title: "TFLite GPU delegate：失败即整图回退",
        language: "cpp",
        code: `TfLiteGpuDelegateOptionsV2 opts = TfLiteGpuDelegateOptionsV2Default();
opts.inference_preference =
    TFLITE_GPU_INFERENCE_PREFERENCE_SUSTAINED_SPEED;
opts.inference_priority1 = TFLITE_GPU_INFERENCE_PRIORITY_MIN_LATENCY;

TfLiteDelegate* gpu = TfLiteGpuDelegateV2Create(&opts);
if (interpreter->ModifyGraphWithDelegate(gpu) != kTfLiteOk) {
    // 委托失败：删掉 delegate，整图留在 CPU，并上报机型和原因
    TfLiteGpuDelegateV2Delete(gpu);
    gpu = nullptr;
    telemetry.Report(GpuDelegateFailed{soc_, driver_});
}

// 用 benchmark_model --enable_op_profiling 确认每个节点的实际后端，
// 不要只看“delegate 创建成功”就以为整图都上了 GPU`,
      },
      {
        type: "p",
        text: "算一笔边界的账。假设一个 8MB 的激活在 CPU 与 NPU 之间往返一次，写加读就是 16MB，按 50GB/s 算是 0.32ms；再加一次同步与驱动提交，实际往往 1–3ms。如果图被切成五段，光边界就可能吃掉 5–15ms，足以抵消 NPU 相对 CPU 的算力优势。反过来，如果整图能一次 offload，边界只有输入输出两处，收益才成立。所以优化顺序是：先扩算子覆盖、再减少切分、最后才调单个 kernel。更隐蔽的是同步：NPU 完成后要通过 IPC 通知 CPU，低功耗状态下的唤醒延迟可达毫秒级。边界成本还与张量大小相关：小张量吃亏在同步，大张量吃亏在拷贝，二者都没有免费午餐。把边界数量当作一项目标，比单纯追求 offload 比例更能指导优化。",
      },
      {
        type: "code",
        title: "ONNX Runtime QNN EP：把性能模式与精度写进会话",
        language: "cpp",
        code: `Ort::SessionOptions so;
so.SetGraphOptimizationLevel(GraphOptimizationLevel::ORT_ENABLE_ALL);

so.AppendExecutionProvider("QNN", {
    {"backend_path", "libQnnHtp.so"},
    {"htp_performance_mode", "burst"},
    {"enable_htp_fp16_precision", "1"},
    {"offload_graph_io_quantization", "1"},
});

// 首次运行会把图编译成 context binary；缓存它，
// 后续会话直接加载，初始化可从秒级降到百毫秒级`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "offload 比例不是唯一指标",
        text: "90% 的节点在 NPU 上，可能因为剩下 10% 造成三次边界往返而更慢；100% CPU 也未必差。评估要看子图数量、边界字节数、初始化摊销与稳态耗时，而不是只看“有多少算子被支持”。",
      },
      {
        type: "p",
        text: "NNAPI 曾是 Android 上的标准加速抽象，但 Google 已在 Android 15 将其废弃，不再新增特性，厂商也逐步转向自有 SDK。存量设备仍然大量存在，所以工程上通常保留 NNAPI 作为老设备路径，新设备优先走 QNN、Core ML 或 GPU delegate。多后端共存的代价是测试矩阵膨胀：每个后端都要有黄金集与精度基线，否则某个机型回退到 CPU 后精度或延迟异常，很难定位。另一个现实是多后端并不互斥：同一台设备可以 CPU 跑控制流、GPU 跑卷积、NPU 跑主干，关键是让切分点落在便宜的边界上。选型时把后端当成能力而不是品牌，同一颗 SoC 在不同系统版本上的表现可能完全不同。",
      },
      {
        type: "p",
        text: "不同后端的数值行为不同。GPU 的 fp16 累加、NPU 的定点 requant、CPU 的 fp32，三者对同一输入的输出可能相差 1e-3 量级；对分类任务无所谓，对回归、深度估计、音频相位可能致命。验收要按后端分别建基线，容差按任务定，而不是全用一个 cosine 阈值。遇到差异先看是否落在量化噪声预算内，再看是否某个算子被替换成了近似实现，例如把 GELU 换成查表。建议为每个后端维护一份“已知差异清单”，例如某驱动版本 fp16 溢出、某算子在特定形状下回退，排查时先查清单。容差建议用任务指标反推，而不是拍一个 cosine 数字，例如检测框偏移多少像素可以接受。",
      },
      {
        type: "list",
        items: [
          "先用 benchmark 确认整图在目标后端上的真实分区与耗时",
          "统计边界数量与每次边界搬运的字节数",
          "缓存 context binary / shader，避免每次冷启动重编译",
          "按后端分别跑黄金集，记录精度与回退原因",
          "灰度时按 SoC 与驱动版本分桶，异常可一键回退 CPU",
        ],
      },
      {
        type: "p",
        text: "可观测性决定能不能持续优化。至少要采集：每个子图的后端与耗时、边界拷贝次数与字节数、初始化时间、首帧与稳态延迟、以及失败回退的原因。TFLite 的 benchmark_model 能给出逐算子 profiling，ORT 有 profiling JSON，QNN 有 optrace；线上则用轻量打点，按机型与后端聚合。打点本身要低开销：每帧写日志会拖慢推理，应该用环形缓冲加采样上报。没有这些数据，所谓“NPU 加速”只是一句口号。如果打点发现某个子图耗时异常，先查布局转换，再查是否落到了标量回退路径。",
      },
      {
        type: "p",
        text: "最后，加速后端的选择应该由数据决定，而不是由营销决定。同一模型在 A 机型上 NPU 快 2 倍，在 B 机型上可能因为驱动版本回退到 CPU 而慢 30%；能力探测、灰度与回滚机制比选型本身更重要。把“在哪些机型、哪些负载下、用哪个后端”写成配置，让数据持续修正它。每隔一个季度重新跑一遍后端矩阵，因为系统升级、驱动更新与模型换代都会悄悄改变结论。",
      },
    ],
    interview: [
      {
        q: "为什么把图部分 offload 到 NPU 有时反而更慢？",
        level: "高频",
        a: "delegate 只能在算子白名单内切图，不支持的操作会把图切成多段，每段边界都要做布局转换、内存拷贝与跨设备同步。一次边界在大激活上可能就是 1–3ms，切三五段就把 NPU 相对 CPU 的算力优势吃光。此外 NPU 首次编译 context binary 需要数秒，短会话根本摊不平。判断要看子图数量、边界字节数与初始化摊销，而不是 offload 比例。",
      },
      {
        q: "GPU delegate 适合哪些算子，不适合哪些？",
        level: "高频",
        a: "它适合卷积、矩阵乘、LayerNorm、逐元素这类数据并行、访存规整的算子，fp16 下吞吐明显高于 CPU。不适合动态 shape、复杂控制流、稀疏索引与大量小算子，因为会触发重新编译或频繁 kernel 启动。纹理布局要求 NHWC，遇到 NCHW 需要插入转换，转换本身可能抵消收益。移动 GPU 还与 UI 渲染共享资源，实时性要求高的场景要留出余量。",
      },
      {
        q: "NPU 为什么偏好定点与固定布局？",
        level: "进阶",
        a: "NPU 的 MAC 阵列、片上 SRAM（如 HTP 的 VTCM）与 DMA 都是为固定节奏的数据流设计的，定点乘加比浮点更省面积与功耗，固定布局让 DMA 可以整块搬运而不做 gather。动态 shape 与任意 stride 会破坏这种规整性，所以厂商通常只保证白名单算子与有限形状。代价是模型必须量化、布局要转换、算子覆盖有限，工程上要用混合精度与图重写来适配。",
      },
      {
        q: "NNAPI 被废弃后，存量设备怎么办？",
        level: "进阶",
        a: "存量设备仍然有大量 Android 9–14，NNAPI 在这些系统上可用，因此通常保留它作为老设备路径，新设备优先走 QNN、Core ML 或 GPU delegate。维护两条路径的成本是测试矩阵翻倍，解决方式是按系统版本与 SoC 分桶，只对覆盖率高、差异大的组合做完整验证。同时用能力探测决定运行时走哪条路，避免在代码里硬编码机型。",
      },
      {
        q: "如何评估一个加速后端是否值得接入？",
        level: "系统",
        a: "先看整图能否一次 offload，统计子图数量与边界字节数；再测冷启动（含编译/缓存）与稳态 p50/p99；然后对比同精度下的 CPU 基线，算端到端收益而不是单算子收益。还要看功耗与热：NPU 能效通常更好，但初始化与同步可能让短任务更费电。最后评估维护成本——每个后端都需要精度基线、机型覆盖与回退策略，覆盖不了的机型不如不接。",
      },
      {
        q: "多后端同时存在时，怎么做运行时选择与回退？",
        level: "系统",
        a: "启动时做能力探测：后端是否可用、驱动版本、算子覆盖、内存与热状态，生成候选列表；再按服务端下发的策略排序，优先选收益最高的后端。运行时监控首帧延迟、失败率与回退次数，连续异常就降级到 CPU 并上报。回退要保证数值一致，因此每个后端都要有同一套黄金集基线。配置按机型与系统版本灰度，出问题能远程关闭某个后端，而不是发版。",
      },
    ],
    quiz: [
      {
        q: "delegate 把图切成多段后，边界处最主要的额外成本是什么？",
        options: ["算子编译时间", "模型体积增大", "量化精度下降", "布局转换、内存拷贝与跨设备同步"],
        answer: 3,
        explanation: "每段边界都要把张量搬到另一个后端可访问的内存，可能还要做布局转换，并等待两端完成。边界越多，这些固定成本越难摊薄，常是“接 NPU 更慢”的主因。",
      },
      {
        q: "在 Apple 设备上，Core ML 最可能把计算落到哪个单元？",
        options: ["ANE（神经网络引擎）", "DDR 控制器", "ISP", "基带"],
        answer: 0,
        explanation: "Core ML 可以把兼容的算子调度到 ANE，其次才是 GPU 与 CPU。ANE 能效最好，但对算子与形状有白名单限制，不满足时会回退。",
      },
      {
        q: "某模型 90% 的节点被 NPU 支持，能否直接断定它比纯 CPU 快？",
        options: ["能，比例足够高", "不能，还要看子图数量、边界成本与初始化摊销", "能，只要精度不变", "不能，因为 NPU 不支持 int8"],
        answer: 1,
        explanation: "10% 的不支持节点可能把图切成多段，产生多次跨设备拷贝与同步；再加上 context binary 的编译开销，短任务可能更慢。必须看端到端稳态与冷启动数据。",
      },
    ],
  },
  {
    id: "evaluation-deployment",
    domainId: "edge-ai",
    module: "运行时与部署",
    title: "评测、灰度与隐私边界",
    subtitle: "没有分位数与守门指标的“优化”，只是感觉快了。",
    minutes: 37,
    difficulty: 2,
    tags: ["benchmark", "p99", "power", "gray-release", "privacy"],
    keyPoints: [
      "延迟用 p50/p90/p99 描述，平均值会抹平长尾卡顿",
      "冷启动包含加载、delegate 初始化与首次推理，必须单独度量",
      "功耗按每次推理的毫焦计，并用稳态与热降频曲线验证",
      "灰度按机型与系统版本分桶，守门指标要包含业务负向指标",
      "隐私靠数据最小化与端侧闭环，安全还要防模型提取与篡改",
    ],
    sections: [
      {
        type: "h",
        text: "指标先定义，优化才有方向",
      },
      {
        type: "p",
        text: "延迟必须用分位数描述。平均值会把长尾抹平：一次 200ms 的卡顿混在 999 次 10ms 里，均值只涨 0.19ms，用户却实实在在感到卡了一下。端侧常用 p50 看典型体验、p90 看常见抖动、p99 看最差情况，相机与语音这类实时场景还要看“丢帧率”与“超时率”。分位数要按机型、热状态、后台负载分桶，否则一个平均值会把高端机与低端机混在一起，既不能指导优化，也不能作为发布依据。报告里同时给出样本量与置信区间，避免用几十次采样就下结论。对 LLM，还要把首 token 延迟与每 token 间隔分开，两者对体验的影响完全不同。同一份代码在冷机与热机上的 p99 可能差一倍，报告里要标注测试时的热状态。",
      },
      {
        type: "p",
        text: "冷启动与热启动要分开测。冷启动包含进程创建、模型 mmap、delegate 初始化、context binary 或 shader 编译、以及首次推理的页缺失；相机场景还叠加 Camera 打开与首帧回调。热启动只剩会话创建与推理，通常是冷启动的十分之一。很多团队只报热启动 p50，上线后用户抱怨“第一次打开很慢”，原因就在这里。冷启动预算应该按“用户点击到看到结果”来定，而不是按 Invoke() 的耗时；如果模型加载就要 1 秒，再快的单帧推理也救不了首屏体验。如果首帧必须立即可用，可以在启动阶段先加载一个小模型，再在后台替换成大模型。",
      },
      {
        type: "table",
        headers: ["指标", "采集方式", "发布门禁（示例）"],
        rows: [
          ["p50 / p99 延迟", "端侧打点 + 基准脚本", "p99 ≤ 帧预算的 0.8"],
          ["冷启动", "进程启动到首帧结果", "相机场景 ≤ 1.2s"],
          ["峰值内存", "dumpsys meminfo / Perfetto", "≤ 机型预算的 70%"],
          ["能耗", "电量计或外部功率计", "≤ 基线 1.1×"],
          ["精度", "黄金集 + 任务指标", "top-1 掉点 ≤ 0.5%"],
          ["崩溃 / ANR", "线上监控", "不高于大盘 1.2×"],
        ],
      },
      {
        type: "p",
        text: "基准测试要可复现。固定亮度、飞行模式、关闭后台同步与自动更新，先跑 50 次 warmup 让页缓存与频率稳定，再采集 1000 次；对比两个版本时交替运行，避免热降频把后跑的版本拖慢。采样要记录每次的耗时而不是只存总和，否则算不出分位数。还要标注是否锁频——手机默认的动态调频会让同一份代码在两次测试中差出 20%，不锁频就必须用交替 A/B 来抵消。如果基准脚本依赖 UI 自动化，要固定动画与分辨率，否则输入本身就会带来抖动。报告里同时给出样本量、环境温度与设备型号，缺一项就无法复现。采集端要记录时间戳与单调时钟，避免系统时间跳变把分位数算错。",
      },
      {
        type: "code",
        title: "基准汇总：分位数与单次能耗",
        language: "python",
        code: `import json
import numpy as np

def summarize(lat_ms, energy_mj=None, warmup=50):
    x = np.asarray(lat_ms[warmup:], dtype=np.float64)
    out = {
        "n": int(x.size),
        "p50": float(np.percentile(x, 50)),
        "p90": float(np.percentile(x, 90)),
        "p99": float(np.percentile(x, 99)),
        "mean": float(x.mean()),
        "std": float(x.std(ddof=1)),
    }
    if energy_mj is not None:
        out["mj_per_infer"] = float(np.mean(energy_mj))
    return out

print(json.dumps(summarize(lat, energy), indent=2))`,
      },
      {
        type: "p",
        text: "功耗要用能量而不是功率来评价。一次推理消耗多少毫焦，乘以每天调用次数，才是对续航的真实影响；瞬时功率高但持续时间短的方案，可能比低功率长时间占用更省电。测量优先用外部功率计（串在电池或 USB 供电路径上），其次用系统电量计数器，最后才是基于 CPU 占用率的估算——后者误差经常超过 50%。还要测稳态：连续跑十分钟，看机身温度、频率与延迟的变化，热降频后的 p99 才是用户真正体验到的值。锁频需要 root 或工程机，量产机上更现实的做法是记录频率并把它作为协变量。如果无法锁频，至少要在每次采样时记录当前频率，分析时按频率分桶。",
      },
      {
        type: "code",
        title: "模型卡：一次评测的完整快照",
        language: "json",
        code: `{
  "model": { "name": "detector", "version": "3.2.1", "hash": "sha256:9f2c" },
  "device": { "soc": "sm8650", "ram_mb": 12288, "os": "Android 15" },
  "backend": { "name": "qnn-htp", "offload_ratio": 0.94, "partitions": 2 },
  "latency_ms": { "cold": 1180, "p50": 9.8, "p90": 11.4, "p99": 14.2 },
  "memory": { "peak_pss_mb": 212, "weights_mb": 48 },
  "power": { "mj_per_infer": 18.6, "sustained_ratio": 0.86 },
  "accuracy": { "top1_delta": -0.003, "cosine_min": 0.9992 }
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "平均值会骗人",
        text: "把 1% 的 200ms 卡顿平均进 99% 的 10ms 里，均值几乎不变，但用户每天都会遇到那 1%。发布门禁应盯 p99 与超时率，而不是均值；同时给出样本量与分桶，避免用高端机数据代表全体用户。",
      },
      {
        type: "p",
        text: "精度验收要建立在黄金集上。黄金集按场景分层：白天与夜间、近景与远景、标准与方言、安静与嘈杂，每层几百条，总量控制在几千条，保证回归能在几分钟内跑完。指标既要有任务级（top-1、mAP、WER），也要有分布级（预测置信度分布、类别召回），还要有逐层 cosine 作为定位手段。端侧模型还要额外验证量化、后端与机型三个维度的组合，任何一维变化都可能让某个切片掉点。黄金集本身要版本化，样本增删都要记录，否则指标变化无法归因。黄金集的标注质量比数量重要，错误标注会让优化方向整体跑偏。",
      },
      {
        type: "p",
        text: "灰度发布是端侧模型唯一安全的上线方式。按 1%、5%、20%、50%、100% 分阶段，每阶段观察至少一个完整业务周期；分桶要按机型、系统版本与地域，而不是随机用户，否则低端机的问题会被高端机稀释。守门指标除了崩溃、ANR、卸载率，还要看 p99 延迟、耗电、以及业务负向指标（例如点击率、转化率）。任何一项越界就自动回滚，回滚要能只切换模型与配置，不依赖发版。灰度期间新旧模型可以同时在线，用影子流量对比预测分布，提前发现漂移。分阶段之间留出观察窗口，不要当天放量到 50%，夜间与弱网问题需要时间暴露。回滚演练要定期做，确保配置中心与客户端都真的能生效。",
      },
      {
        type: "list",
        items: [
          "模型与配置分开版本化，回滚不需要发版",
          "灰度按机型与系统版本分桶，不按纯随机",
          "守门指标包含崩溃、p99、耗电与业务负向指标",
          "保留一键关闭开关，异常时秒级回退",
          "每阶段留存样本与日志，便于事后归因",
        ],
      },
      {
        type: "p",
        text: "隐私是端侧的核心卖点，但实现不好会变成风险。原则是最小化：原始帧、语音、键盘输入只在内存中停留必要时间，落盘前脱敏或加密；日志里不记录可识别内容，调试开关默认关闭且需要用户授权。更强的做法是差分隐私或联邦学习，在不上传原始数据的前提下聚合梯度，但要接受噪声带来的精度损失与工程复杂度。安全侧还要考虑模型提取（攻击者反复查询重建模型）、对抗样本与模型文件篡改，常见防护是签名校验、关键路径混淆与查询限速。对外披露时说明数据留在设备上的范围，比笼统写“本地处理”更能建立信任。",
      },
      {
        type: "p",
        text: "最后，端侧 AI 的发布不是一次性的。模型、运行时、后端驱动、系统版本都在变，今天验证过的组合明天可能失效。把基准、黄金集与灰度指标做成持续回归，才能让“在某个机型上很快”变成“在用户手里稳定地快”。把隐私评审放进发布流程，而不是等合规团队在发版前拦一道。",
      },
    ],
    interview: [
      {
        q: "为什么端侧延迟要看 p99，而不是平均值？",
        level: "高频",
        a: "平均值会被绝大多数快样本稀释，1% 的 200ms 卡顿混进 99% 的 10ms 里，均值几乎不变，但用户每天都会遇到那 1%。p99 直接描述最差体验，适合作为发布门禁；p50 描述典型体验，p90 描述常见抖动，三个一起看才能区分“整体慢”与“偶发卡”。分位数还要按机型与热状态分桶，否则高端机的数据会掩盖低端机的问题。",
      },
      {
        q: "冷启动包含哪些阶段，怎么优化？",
        level: "高频",
        a: "包括进程创建、模型文件 mmap 或解压、运行时初始化、delegate 创建、context binary 或 shader 编译、首次推理的页缺失，以及相机等外设的打开。优化手段是：权重 mmap 避免拷贝、delegate 与编译结果缓存到磁盘、把初始化拆成必须与可延后两部分、首帧用较小模型预热。度量要从用户点击开始，而不是从 Invoke() 开始，否则会漏掉大半耗时。",
      },
      {
        q: "端侧功耗怎么测才可信？",
        level: "进阶",
        a: "优先用外部功率计串在供电通路上，采样率高、不受系统估算影响；其次是系统电量计数器，适合长时间平均；基于 CPU 占用率的模型误差太大，只能做粗筛。测试要固定亮度、网络与后台，跑够十分钟看稳态，并同时记录机身温度与频率。指标用每次推理的毫焦，再乘以调用频次估算日耗电；只报瞬时功率会忽略占空比，结论容易反。",
      },
      {
        q: "灰度发布应该看哪些指标，怎么分桶？",
        level: "进阶",
        a: "守门指标分四类：稳定性（崩溃、ANR）、性能（p99、冷启动、耗电）、业务（点击、转化、留存）与模型质量（置信度分布、误判率）。分桶按机型、SoC、系统版本与地域，而不是纯随机，否则低端机的问题会被高端机的样本稀释。每阶段至少观察一个完整业务周期，任何一项越界自动回滚，回滚只切模型与配置，不发版。",
      },
      {
        q: "如何建立端侧模型的质量保障体系？",
        level: "系统",
        a: "分三层：离线层用黄金集与逐层基线做精度、性能、内存回归；设备层在机型矩阵上跑冷启动、稳态、功耗与热降频；线上层用灰度、影子流量与守门指标监控真实分布。所有结果沉淀成模型卡，记录模型哈希、后端、配置与环境。任何一层失败都阻断发布，且能定位到是模型、转换、后端还是机型的问题。体系的目标是让“换一个模型”变成可重复的流程，而不是一次冒险。",
      },
      {
        q: "端侧 AI 面临哪些隐私与安全威胁？",
        level: "系统",
        a: "隐私侧包括原始数据意外落盘、日志泄露、以及通过模型输出反推输入；防护靠数据最小化、端侧闭环、日志脱敏与差分隐私。安全侧包括模型提取（大量查询重建参数）、对抗样本诱导误判、模型文件被替换或注入，以及调试接口被滥用；防护靠签名校验、完整性检查、查询限速与关键逻辑混淆。要注意端侧模型本身就是攻击者可触达的资产，不能假设设备可信。",
      },
    ],
    quiz: [
      {
        q: "某接口 p99 延迟为 120ms，正确的解释是？",
        options: ["平均延迟 120ms", "最慢一次是 120ms", "99% 的请求快于 120ms，1% 慢于它", "99% 的请求等于 120ms"],
        answer: 2,
        explanation: "p99 是第 99 百分位：99% 的样本不超过该值，剩下 1% 更慢。它描述长尾，不是平均，也不是最大值；最大值会比 p99 更极端。",
      },
      {
        q: "以下哪种功耗测量方式通常最可信？",
        options: ["按 CPU 占用率估算", "读取系统电量计数器", "外部功率计串在供电通路", "看电池温度变化"],
        answer: 2,
        explanation: "外部功率计直接测量供电通路的电压与电流，采样率高、不受系统估算模型影响；电量计数器适合长时间平均，CPU 占用率估算误差可达数倍。报告中应标明测量位置与采样率，否则数字无法横向比较。",
      },
      {
        q: "端侧模型灰度发布的第一步通常是什么？",
        options: ["1% 小流量并监控守门指标", "直接全量，回滚很快", "只在内测群验证", "先发 iOS 再发 Android"],
        answer: 0,
        explanation: "先用小流量验证稳定性、性能与业务指标，确认无异常再逐级放量。全量后再回滚代价大，内测群覆盖不到真实机型分布，按平台分批也不能替代流量灰度。",
      },
    ],
  },
];
