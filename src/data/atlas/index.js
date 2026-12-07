import { ANDROID_APP_TOPICS } from "./android-app.js";
import { JETPACK_TOPICS } from "./jetpack.js";
import { FRAMEWORK_TOPICS } from "./framework.js";
import { KOTLIN_CROSS_TOPICS } from "./kotlin-cross.js";
import { NETWORK_TOPICS } from "./network.js";
import { STORAGE_DB_TOPICS } from "./storage-db.js";
import { EDGE_AI_TOPICS } from "./edge-ai.js";
import { JETPACK_EXTRA } from "./jetpack-extra.js";

export const ATLAS_DOMAINS = [
  {
    id: "android-app",
    code: "ANDROID APP",
    title: "Android 应用与架构",
    tagline: "从组件生命周期到生产级架构",
    description:
      "Activity/Fragment、View、RecyclerView、Compose、MVVM/MVI、协程、Jetpack 数据层、性能与 ANR，覆盖应用层面试的主战场。",
    icon: "smartphone",
    accent: "blue",
    range: "01—08",
  },
  {
    id: "jetpack",
    code: "JETPACK",
    title: "Jetpack 与 Compose",
    tagline: "把 Compose 的运行时讲透",
    description:
      "Composition、Snapshot、Modifier、副作用、Navigation、Hilt、性能与互操作，深入到可解释重组与测量行为。",
    icon: "layers",
    accent: "mint",
    range: "09—16",
  },
  {
    id: "framework",
    code: "FRAMEWORK",
    title: "Android Framework",
    tagline: "从 Zygote 到 SurfaceFlinger",
    description:
      "启动链路、Binder、AMS、WMS、输入、渲染、PMS、ART、HAL、SELinux，建立系统层的因果链。",
    icon: "settings",
    accent: "rose",
    range: "17—24",
  },
  {
    id: "kotlin-cross",
    code: "KOTLIN / KMP",
    title: "Kotlin、KMP 与跨端",
    tagline: "共享代码，不共享混乱",
    description:
      "Kotlin 语言细节、协程、KMP 架构与内存模型、Ktor/SQLDelight、Compose Multiplatform、Flutter/RN 与跨端工程。",
    icon: "puzzle",
    accent: "violet",
    range: "25—32",
  },
  {
    id: "network",
    code: "NETWORK",
    title: "网络与协议",
    tagline: "从 TCP 到 HTTP/3，再到弱网治理",
    description:
      "TCP/IP、HTTP/2/3、QUIC、TLS、DNS/CDN、OkHttp、弱网、WebView 与线上故障定位。",
    icon: "globe",
    accent: "cyan",
    range: "33—40",
  },
  {
    id: "storage-db",
    code: "IO / DATA",
    title: "IO、存储与数据库",
    tagline: "数据落在磁盘上之后",
    description:
      "Page Cache、mmap、Scoped Storage、原子写、SQLite/WAL、Room、事务索引、DataStore、媒体与 Bitmap。",
    icon: "database",
    accent: "amber",
    range: "41—48",
  },
  {
    id: "edge-ai",
    code: "EDGE AI",
    title: "端侧 AI 与推理",
    tagline: "让模型真正跑在设备上",
    description:
      "TFLite/ONNX/ExecuTorch、量化校准、卷积与 GEMM、Transformer/KV Cache、内存规划、NNAPI/QNN/CoreML 与部署评测。",
    icon: "cpu",
    accent: "green",
    range: "49—56",
  },
];

const RAW_TOPICS = [
  ...ANDROID_APP_TOPICS,
  ...JETPACK_TOPICS,
  ...FRAMEWORK_TOPICS,
  ...KOTLIN_CROSS_TOPICS,
  ...NETWORK_TOPICS,
  ...STORAGE_DB_TOPICS,
  ...EDGE_AI_TOPICS,
];

const DOMAIN_MAP = new Map(ATLAS_DOMAINS.map((domain) => [domain.id, domain]));
const seen = new Set();

export const ATLAS_TOPICS = RAW_TOPICS.map((topic, index) => {
  if (seen.has(topic.id)) throw new Error(`Duplicate atlas topic: ${topic.id}`);
  seen.add(topic.id);
  const domain = DOMAIN_MAP.get(topic.domainId);
  if (!domain) throw new Error(`Unknown atlas domain: ${topic.domainId}`);
  return {
    ...topic,
    sections: [...topic.sections, ...(JETPACK_EXTRA[topic.id] || [])],
    order: index + 1,
    domainCode: domain.code,
    domainTitle: domain.title,
  };
});

export const ATLAS_TOPIC_MAP = new Map(ATLAS_TOPICS.map((topic) => [topic.id, topic]));

export const ATLAS_TOPICS_BY_DOMAIN = new Map(
  ATLAS_DOMAINS.map((domain) => [
    domain.id,
    ATLAS_TOPICS.filter((topic) => topic.domainId === domain.id),
  ]),
);

export const ATLAS_MODULES_BY_DOMAIN = new Map(
  ATLAS_DOMAINS.map((domain) => {
    const topics = ATLAS_TOPICS_BY_DOMAIN.get(domain.id);
    const modules = [];
    for (const topic of topics) {
      let module = modules.find((item) => item.title === topic.module);
      if (!module) {
        module = { id: `${domain.id}-${modules.length + 1}`, title: topic.module, topics: [] };
        modules.push(module);
      }
      module.topics.push(topic);
    }
    return [domain.id, modules];
  }),
);

export const TOTAL_ATLAS_TOPICS = ATLAS_TOPICS.length;

export const TOTAL_ATLAS_INTERVIEWS = ATLAS_TOPICS.reduce(
  (sum, topic) => sum + (topic.interview?.length || 0),
  0,
);

export const TOTAL_ATLAS_QUIZZES = ATLAS_TOPICS.reduce(
  (sum, topic) => sum + (topic.quiz?.length || 0),
  0,
);

export const TOTAL_ATLAS_MINUTES = ATLAS_TOPICS.reduce(
  (sum, topic) => sum + (topic.minutes || 0),
  0,
);

export function getAtlasDomain(domainId) {
  return DOMAIN_MAP.get(domainId) || null;
}

export function getAtlasTopic(topicId) {
  return ATLAS_TOPIC_MAP.get(topicId) || null;
}

export function getAtlasNeighbors(topicId) {
  const index = ATLAS_TOPICS.findIndex((topic) => topic.id === topicId);
  return {
    index,
    previous: index > 0 ? ATLAS_TOPICS[index - 1] : null,
    next: index >= 0 && index < ATLAS_TOPICS.length - 1 ? ATLAS_TOPICS[index + 1] : null,
  };
}
