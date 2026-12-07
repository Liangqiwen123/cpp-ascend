import { ANDROID_APP_TOPICS } from "./android-app.js";
import { ANDROID_APP_EXTENDED_TOPICS } from "./android-app-extended.js";
import { ANDROID_APP_PLUS_TOPICS } from "./android-app-plus.js";
import { ANDROID_APP_PLUS2_A_TOPICS } from "./android-app-plus2-a.js";
import { ANDROID_APP_PLUS2_B_TOPICS } from "./android-app-plus2-b.js";
import { ANDROID_APP_PLUS2_C_TOPICS } from "./android-app-plus2-c.js";
import { ANDROID_APP_PLUS2_D_TOPICS } from "./android-app-plus2-d.js";
import { ANDROID_APP_PLUS2_E_TOPICS } from "./android-app-plus2-e.js";
import { ANDROID_APP_PLUS2_F_TOPICS } from "./android-app-plus2-f.js";
import { ANDROID_APP_PLUS2_G_TOPICS } from "./android-app-plus2-g.js";
import { ANDROID_APP_PLUS2_H_TOPICS } from "./android-app-plus2-h.js";
import { JETPACK_PLUS2_A_TOPICS } from "./jetpack-plus2-a.js";
import { JETPACK_PLUS2_B_TOPICS } from "./jetpack-plus2-b.js";
import { JETPACK_PLUS2_C_TOPICS } from "./jetpack-plus2-c.js";
import { JETPACK_PLUS2_D_TOPICS } from "./jetpack-plus2-d.js";
import { JETPACK_PLUS2_E_TOPICS } from "./jetpack-plus2-e.js";
import { JETPACK_PLUS2_F_TOPICS } from "./jetpack-plus2-f.js";
import { JETPACK_TOPICS } from "./jetpack.js";
import { JETPACK_EXTENDED_TOPICS } from "./jetpack-extended.js";
import { JETPACK_PLUS_TOPICS } from "./jetpack-plus.js";
import { FRAMEWORK_TOPICS } from "./framework.js";
import { FRAMEWORK_BOOT_AMS_TOPICS } from "./framework-boot-ams.js";
import { FRAMEWORK_WMS_PMS_TOPICS } from "./framework-wms-pms.js";
import { FRAMEWORK_RENDER_RUNTIME_TOPICS } from "./framework-render-runtime.js";
import { FRAMEWORK_PLUS_A_TOPICS } from "./framework-plus-a.js";
import { FRAMEWORK_PLUS_B_TOPICS } from "./framework-plus-b.js";
import { FRAMEWORK_PLUS2_BOOT_A_TOPICS } from "./framework-plus2-boot-a.js";
import { FRAMEWORK_PLUS2_BOOT_B_TOPICS } from "./framework-plus2-boot-b.js";
import { FRAMEWORK_PLUS2_IPC_A_TOPICS } from "./framework-plus2-ipc-a.js";
import { FRAMEWORK_PLUS2_IPC_B_TOPICS } from "./framework-plus2-ipc-b.js";
import { FRAMEWORK_PLUS2_WMS_A_TOPICS } from "./framework-plus2-wms-a.js";
import { FRAMEWORK_PLUS2_WMS_B_TOPICS } from "./framework-plus2-wms-b.js";
import { FRAMEWORK_PLUS2_PMS_A_TOPICS } from "./framework-plus2-pms-a.js";
import { FRAMEWORK_PLUS2_PMS_B_TOPICS } from "./framework-plus2-pms-b.js";
import { FRAMEWORK_PLUS2_RENDER_A_TOPICS } from "./framework-plus2-render-a.js";
import { FRAMEWORK_PLUS2_RENDER_B_TOPICS } from "./framework-plus2-render-b.js";
import { FRAMEWORK_PLUS2_RUNTIME_A_TOPICS } from "./framework-plus2-runtime-a.js";
import { FRAMEWORK_PLUS2_RUNTIME_B_TOPICS } from "./framework-plus2-runtime-b.js";
import { KOTLIN_CROSS_TOPICS } from "./kotlin-cross.js";
import { KOTLIN_CROSS_PLUS_TOPICS } from "./kotlin-cross-plus.js";
import { KOTLIN_PLUS2_A_TOPICS } from "./kotlin-plus2-a.js";
import { KOTLIN_PLUS2_B_TOPICS } from "./kotlin-plus2-b.js";
import { KOTLIN_PLUS2_C_TOPICS } from "./kotlin-plus2-c.js";
import { KOTLIN_PLUS2_D_TOPICS } from "./kotlin-plus2-d.js";
import { NETWORK_TOPICS } from "./network.js";
import { NETWORK_PLUS_TOPICS } from "./network-plus.js";
import { NETWORK_PLUS2_A_TOPICS } from "./network-plus2-a.js";
import { NETWORK_PLUS2_B_TOPICS } from "./network-plus2-b.js";
import { NETWORK_PLUS2_C_TOPICS } from "./network-plus2-c.js";
import { NETWORK_PLUS2_D_TOPICS } from "./network-plus2-d.js";
import { STORAGE_DB_TOPICS } from "./storage-db.js";
import { STORAGE_DB_PLUS_TOPICS } from "./storage-db-plus.js";
import { STORAGE_PLUS2_IO_A_TOPICS } from "./storage-plus2-io-a.js";
import { STORAGE_PLUS2_IO_B_TOPICS } from "./storage-plus2-io-b.js";
import { STORAGE_PLUS2_DB_A_TOPICS } from "./storage-plus2-db-a.js";
import { STORAGE_PLUS2_DB_B_TOPICS } from "./storage-plus2-db-b.js";
import { EDGE_AI_TOPICS } from "./edge-ai.js";
import { EDGE_AI_PLUS_TOPICS } from "./edge-ai-plus.js";
import { EDGE_PLUS2_MODEL_A_TOPICS } from "./edge-plus2-model-a.js";
import { EDGE_PLUS2_MODEL_B_TOPICS } from "./edge-plus2-model-b.js";
import { EDGE_PLUS2_RUNTIME_A_TOPICS } from "./edge-plus2-runtime-a.js";
import { EDGE_PLUS2_RUNTIME_B_TOPICS } from "./edge-plus2-runtime-b.js";
import { JETPACK_EXTRA } from "./jetpack-extra.js";

export const ATLAS_DOMAINS = [
  {
    id: "android-app",
    code: "ANDROID APP",
    title: "Android 应用与架构",
    tagline: "从组件生命周期到生产级架构",
    description:
      "80 个章节：Activity/Fragment、View、RecyclerView、Compose、MVVM/MVI、协程、Jetpack 数据层、性能与 ANR、权限隐私、后台任务、网络离线、相机媒体、大屏适配、无障碍、测试与安全。",
    icon: "smartphone",
    accent: "blue",
    range: "01—80",
  },
  {
    id: "jetpack",
    code: "JETPACK",
    title: "Jetpack 与 Compose",
    tagline: "把 Compose 的运行时讲透",
    description:
      "60 个章节：Composition、Snapshot、Modifier、副作用、Navigation、Hilt、性能、互操作、动画、测试、无障碍与自适应布局。",
    icon: "layers",
    accent: "mint",
    range: "81—140",
  },
  {
    id: "framework",
    code: "FRAMEWORK",
    title: "Android Framework",
    tagline: "从 Zygote 到 SurfaceFlinger",
    description:
      "120 个章节：启动/Zygote/SystemServer、Binder、AMS/ATMS/进程/task、WMS/Surface/Insets、PMS/安装/权限/多用户、输入、SurfaceFlinger/渲染、ART/GC、HAL/SELinux 与 Framework 安全。",
    icon: "settings",
    accent: "rose",
    range: "141—260",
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
    range: "381—420",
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
    range: "301—340",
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
    range: "341—380",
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
    range: "381—420",
  },
];

const RAW_TOPICS = [
  ...ANDROID_APP_TOPICS,
  ...ANDROID_APP_EXTENDED_TOPICS,
  ...ANDROID_APP_PLUS_TOPICS,
  ...ANDROID_APP_PLUS2_A_TOPICS,
  ...ANDROID_APP_PLUS2_B_TOPICS,
  ...ANDROID_APP_PLUS2_C_TOPICS,
  ...ANDROID_APP_PLUS2_D_TOPICS,
  ...ANDROID_APP_PLUS2_E_TOPICS,
  ...ANDROID_APP_PLUS2_F_TOPICS,
  ...ANDROID_APP_PLUS2_G_TOPICS,
  ...ANDROID_APP_PLUS2_H_TOPICS,
  ...JETPACK_TOPICS,
  ...JETPACK_EXTENDED_TOPICS,
  ...JETPACK_PLUS_TOPICS,
  ...JETPACK_PLUS2_A_TOPICS,
  ...JETPACK_PLUS2_B_TOPICS,
  ...JETPACK_PLUS2_C_TOPICS,
  ...JETPACK_PLUS2_D_TOPICS,
  ...JETPACK_PLUS2_E_TOPICS,
  ...JETPACK_PLUS2_F_TOPICS,
  ...FRAMEWORK_TOPICS,
  ...FRAMEWORK_BOOT_AMS_TOPICS,
  ...FRAMEWORK_WMS_PMS_TOPICS,
  ...FRAMEWORK_RENDER_RUNTIME_TOPICS,
  ...FRAMEWORK_PLUS_A_TOPICS,
  ...FRAMEWORK_PLUS_B_TOPICS,
  ...FRAMEWORK_PLUS2_BOOT_A_TOPICS,
  ...FRAMEWORK_PLUS2_BOOT_B_TOPICS,
  ...FRAMEWORK_PLUS2_IPC_A_TOPICS,
  ...FRAMEWORK_PLUS2_IPC_B_TOPICS,
  ...FRAMEWORK_PLUS2_WMS_A_TOPICS,
  ...FRAMEWORK_PLUS2_WMS_B_TOPICS,
  ...FRAMEWORK_PLUS2_PMS_A_TOPICS,
  ...FRAMEWORK_PLUS2_PMS_B_TOPICS,
  ...FRAMEWORK_PLUS2_RENDER_A_TOPICS,
  ...FRAMEWORK_PLUS2_RENDER_B_TOPICS,
  ...FRAMEWORK_PLUS2_RUNTIME_A_TOPICS,
  ...FRAMEWORK_PLUS2_RUNTIME_B_TOPICS,
  ...KOTLIN_CROSS_TOPICS,
  ...KOTLIN_CROSS_PLUS_TOPICS,
  ...KOTLIN_PLUS2_A_TOPICS,
  ...KOTLIN_PLUS2_B_TOPICS,
  ...KOTLIN_PLUS2_C_TOPICS,
  ...KOTLIN_PLUS2_D_TOPICS,
  ...NETWORK_TOPICS,
  ...NETWORK_PLUS_TOPICS,
  ...NETWORK_PLUS2_A_TOPICS,
  ...NETWORK_PLUS2_B_TOPICS,
  ...NETWORK_PLUS2_C_TOPICS,
  ...NETWORK_PLUS2_D_TOPICS,
  ...STORAGE_DB_TOPICS,
  ...STORAGE_DB_PLUS_TOPICS,
  ...STORAGE_PLUS2_IO_A_TOPICS,
  ...STORAGE_PLUS2_IO_B_TOPICS,
  ...STORAGE_PLUS2_DB_A_TOPICS,
  ...STORAGE_PLUS2_DB_B_TOPICS,
  ...EDGE_AI_TOPICS,
  ...EDGE_AI_PLUS_TOPICS,
  ...EDGE_PLUS2_MODEL_A_TOPICS,
  ...EDGE_PLUS2_MODEL_B_TOPICS,
  ...EDGE_PLUS2_RUNTIME_A_TOPICS,
  ...EDGE_PLUS2_RUNTIME_B_TOPICS,
];

const FRAMEWORK_MODULES = {
  "启动与进程": ["android-boot", "zygote-systemserver", "ams-process", "process-priority-oom", "init-rc-service", "systemserver-watchdog", "process-fork-exec", "app-zygote-usap"],
  "IPC 与组件": ["binder-ipc", "ams-activity", "activity-task-stack", "component-launch", "binder-thread-pool", "aidl-oneway", "atms-result", "activity-embedding"],
  "WMS 与显示": ["wms-surface-input", "wms-window", "wms-surface-control", "wms-insets-multiwindow", "wms-relayout", "wms-token-permission", "displaymanager", "window-transition"],
  "PMS 与安装": ["pms-install-sign", "pms-package-scan", "pms-permissions", "app-data-multiuser", "pms-scan-order", "apk-signature-v4", "split-apk", "incremental-install"],
  "渲染与输入": ["choreographer-render", "surfaceflinger-buffer", "input-system", "frame-jank", "hwui-renderthread", "vsync-doframe", "input-anr", "display-pipeline"],
  "运行时与安全": ["art-gc-native-crash", "art-classloading-jit", "hal-treble-selinux", "framework-security", "art-heap-gc", "art-jit-codecache", "selinux-domain", "parcel-security"],
};

const FRAMEWORK_ORDER = Object.values(FRAMEWORK_MODULES).flat();

const FRAMEWORK_MODULE_BY_ID = Object.fromEntries(
  Object.entries(FRAMEWORK_MODULES).flatMap(([module, ids]) => ids.map((id) => [id, module])),
);
const RAW_BY_DOMAIN = new Map(ATLAS_DOMAINS.map((domain) => [domain.id, []]));
for (const topic of RAW_TOPICS) {
  const list = RAW_BY_DOMAIN.get(topic.domainId);
  if (!list) throw new Error(`Unknown atlas domain: ${topic.domainId}`);
  list.push(topic);
}

const ORDERED_RAW = ATLAS_DOMAINS.flatMap((domain) => {
  const list = RAW_BY_DOMAIN.get(domain.id) || [];
  if (domain.id !== "framework") return list;
  const byId = new Map(list.map((topic) => [topic.id, topic]));
  const base = FRAMEWORK_ORDER.map((id) => {
    const topic = byId.get(id);
    if (!topic) throw new Error(`Missing framework topic: ${id}`);
    return { ...topic, module: FRAMEWORK_MODULE_BY_ID[id] };
  });
  const baseIds = new Set(FRAMEWORK_ORDER);
  const moduleOrder = Object.keys(FRAMEWORK_MODULES);
  const extras = list
    .filter((topic) => !baseIds.has(topic.id))
    .sort((a, b) => {
      const ma = moduleOrder.indexOf(a.module);
      const mb = moduleOrder.indexOf(b.module);
      if (ma !== mb) return ma - mb;
      return (a.moduleOrder || 99) - (b.moduleOrder || 99);
    });
  return [...base, ...extras];
});
const DOMAIN_MAP = new Map(ATLAS_DOMAINS.map((domain) => [domain.id, domain]));
const seen = new Set();

export const ATLAS_TOPICS = ORDERED_RAW.map((topic, index) => {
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
