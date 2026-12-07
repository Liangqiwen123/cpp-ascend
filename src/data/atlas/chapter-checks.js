import { ANDROID_APP_CHAPTER_CHECKS } from "./chapter-checks-android-app.js";
import { JETPACK_CHAPTER_CHECKS } from "./chapter-checks-jetpack.js";
import { FRAMEWORK_CHAPTER_CHECKS_A } from "./chapter-checks-framework-a.js";
import { FRAMEWORK_CHAPTER_CHECKS_B } from "./chapter-checks-framework-b.js";
import { KOTLIN_NETWORK_CHAPTER_CHECKS } from "./chapter-checks-kotlin-network.js";
import { STORAGE_EDGE_CHAPTER_CHECKS } from "./chapter-checks-storage-edge.js";
import { STORAGE_PLUS2_IO_A_CHECKS } from "./storage-plus2-io-a.js";
import { STORAGE_PLUS2_IO_B_CHECKS } from "./storage-plus2-io-b.js";
import { STORAGE_PLUS2_DB_A_CHECKS } from "./storage-plus2-db-a.js";
import { STORAGE_PLUS2_DB_B_CHECKS } from "./storage-plus2-db-b.js";
import { EDGE_PLUS2_MODEL_A_CHECKS } from "./edge-plus2-model-a.js";
import { EDGE_PLUS2_MODEL_B_CHECKS } from "./edge-plus2-model-b.js";
import { EDGE_PLUS2_RUNTIME_A_CHECKS } from "./edge-plus2-runtime-a.js";
import { EDGE_PLUS2_RUNTIME_B_CHECKS } from "./edge-plus2-runtime-b.js";
import { ANDROID_APP_PLUS_CHECKS } from "./android-app-plus.js";
import { JETPACK_PLUS_CHECKS } from "./jetpack-plus.js";
import { FRAMEWORK_PLUS_A_CHECKS } from "./framework-plus-a.js";
import { FRAMEWORK_PLUS_B_CHECKS } from "./framework-plus-b.js";
import { KOTLIN_CROSS_PLUS_CHECKS } from "./kotlin-cross-plus.js";
import { KOTLIN_PLUS2_A_CHECKS } from "./kotlin-plus2-a.js";
import { KOTLIN_PLUS2_B_CHECKS } from "./kotlin-plus2-b.js";
import { KOTLIN_PLUS2_C_CHECKS } from "./kotlin-plus2-c.js";
import { KOTLIN_PLUS2_D_CHECKS } from "./kotlin-plus2-d.js";
import { NETWORK_PLUS_CHECKS } from "./network-plus.js";
import { NETWORK_PLUS2_A_CHECKS } from "./network-plus2-a.js";
import { NETWORK_PLUS2_B_CHECKS } from "./network-plus2-b.js";
import { NETWORK_PLUS2_C_CHECKS } from "./network-plus2-c.js";
import { NETWORK_PLUS2_D_CHECKS } from "./network-plus2-d.js";
import { STORAGE_DB_PLUS_CHECKS } from "./storage-db-plus.js";
import { EDGE_AI_PLUS_CHECKS } from "./edge-ai-plus.js";
import { ANDROID_APP_PLUS2_A_CHECKS } from "./android-app-plus2-a.js";
import { ANDROID_APP_PLUS2_B_CHECKS } from "./android-app-plus2-b.js";
import { ANDROID_APP_PLUS2_C_CHECKS } from "./android-app-plus2-c.js";
import { ANDROID_APP_PLUS2_D_CHECKS } from "./android-app-plus2-d.js";
import { ANDROID_APP_PLUS2_E_CHECKS } from "./android-app-plus2-e.js";
import { ANDROID_APP_PLUS2_F_CHECKS } from "./android-app-plus2-f.js";
import { ANDROID_APP_PLUS2_G_CHECKS } from "./android-app-plus2-g.js";
import { ANDROID_APP_PLUS2_H_CHECKS } from "./android-app-plus2-h.js";
import { ANDROID_CHAPTER_CHECKS_EXTRA } from "./chapter-checks-android-extra.js";
import { JETPACK_CHAPTER_CHECKS_EXTRA } from "./chapter-checks-jetpack-extra.js";
import { FRAMEWORK_CHAPTER_CHECKS_EXTRA } from "./chapter-checks-framework-extra.js";
import { KOTLIN_CHAPTER_CHECKS_EXTRA } from "./chapter-checks-kotlin-extra.js";
import { NETWORK_CHAPTER_CHECKS_EXTRA } from "./chapter-checks-network-extra.js";
import { STORAGE_CHAPTER_CHECKS_EXTRA } from "./chapter-checks-storage-extra.js";
import { EDGE_CHAPTER_CHECKS_EXTRA } from "./chapter-checks-edge-extra.js";
import { JETPACK_PLUS2_A_CHECKS } from "./jetpack-plus2-a.js";
import { JETPACK_PLUS2_B_CHECKS } from "./jetpack-plus2-b.js";
import { JETPACK_PLUS2_C_CHECKS } from "./jetpack-plus2-c.js";
import { JETPACK_PLUS2_D_CHECKS } from "./jetpack-plus2-d.js";
import { JETPACK_PLUS2_E_CHECKS } from "./jetpack-plus2-e.js";
import { JETPACK_PLUS2_F_CHECKS } from "./jetpack-plus2-f.js";
import { FRAMEWORK_PLUS2_BOOT_A_CHECKS } from "./framework-plus2-boot-a.js";
import { FRAMEWORK_PLUS2_BOOT_B_CHECKS } from "./framework-plus2-boot-b.js";
import { FRAMEWORK_PLUS2_IPC_A_CHECKS } from "./framework-plus2-ipc-a.js";
import { FRAMEWORK_PLUS2_IPC_B_CHECKS } from "./framework-plus2-ipc-b.js";
import { FRAMEWORK_PLUS2_WMS_A_CHECKS } from "./framework-plus2-wms-a.js";
import { FRAMEWORK_PLUS2_WMS_B_CHECKS } from "./framework-plus2-wms-b.js";
import { FRAMEWORK_PLUS2_PMS_A_CHECKS } from "./framework-plus2-pms-a.js";
import { FRAMEWORK_PLUS2_PMS_B_CHECKS } from "./framework-plus2-pms-b.js";
import { FRAMEWORK_PLUS2_RENDER_A_CHECKS } from "./framework-plus2-render-a.js";
import { FRAMEWORK_PLUS2_RENDER_B_CHECKS } from "./framework-plus2-render-b.js";
import { FRAMEWORK_PLUS2_RUNTIME_A_CHECKS } from "./framework-plus2-runtime-a.js";
import { FRAMEWORK_PLUS2_RUNTIME_B_CHECKS } from "./framework-plus2-runtime-b.js";

const groups = [
  ANDROID_APP_CHAPTER_CHECKS,
  JETPACK_CHAPTER_CHECKS,
  FRAMEWORK_CHAPTER_CHECKS_A,
  FRAMEWORK_CHAPTER_CHECKS_B,
  KOTLIN_NETWORK_CHAPTER_CHECKS,
  STORAGE_EDGE_CHAPTER_CHECKS,
  STORAGE_PLUS2_IO_A_CHECKS,
  STORAGE_PLUS2_IO_B_CHECKS,
  STORAGE_PLUS2_DB_A_CHECKS,
  STORAGE_PLUS2_DB_B_CHECKS,
  EDGE_PLUS2_MODEL_A_CHECKS,
  EDGE_PLUS2_MODEL_B_CHECKS,
  EDGE_PLUS2_RUNTIME_A_CHECKS,
  EDGE_PLUS2_RUNTIME_B_CHECKS,
  ANDROID_APP_PLUS_CHECKS,
  JETPACK_PLUS_CHECKS,
  FRAMEWORK_PLUS_A_CHECKS,
  FRAMEWORK_PLUS_B_CHECKS,
  KOTLIN_CROSS_PLUS_CHECKS,
  KOTLIN_PLUS2_A_CHECKS,
  KOTLIN_PLUS2_B_CHECKS,
  KOTLIN_PLUS2_C_CHECKS,
  KOTLIN_PLUS2_D_CHECKS,
  NETWORK_PLUS_CHECKS,
  NETWORK_PLUS2_A_CHECKS,
  NETWORK_PLUS2_B_CHECKS,
  NETWORK_PLUS2_C_CHECKS,
  NETWORK_PLUS2_D_CHECKS,
  STORAGE_DB_PLUS_CHECKS,
  EDGE_AI_PLUS_CHECKS,
  ANDROID_APP_PLUS2_A_CHECKS,
  ANDROID_APP_PLUS2_B_CHECKS,
  ANDROID_APP_PLUS2_C_CHECKS,
  ANDROID_APP_PLUS2_D_CHECKS,
  ANDROID_APP_PLUS2_E_CHECKS,
  ANDROID_APP_PLUS2_F_CHECKS,
  ANDROID_APP_PLUS2_G_CHECKS,
  ANDROID_APP_PLUS2_H_CHECKS,
  JETPACK_PLUS2_A_CHECKS,
  JETPACK_PLUS2_B_CHECKS,
  JETPACK_PLUS2_C_CHECKS,
  JETPACK_PLUS2_D_CHECKS,
  JETPACK_PLUS2_E_CHECKS,
  JETPACK_PLUS2_F_CHECKS,
  FRAMEWORK_PLUS2_BOOT_A_CHECKS,
  FRAMEWORK_PLUS2_BOOT_B_CHECKS,
  FRAMEWORK_PLUS2_IPC_A_CHECKS,
  FRAMEWORK_PLUS2_IPC_B_CHECKS,
  FRAMEWORK_PLUS2_WMS_A_CHECKS,
  FRAMEWORK_PLUS2_WMS_B_CHECKS,
  FRAMEWORK_PLUS2_PMS_A_CHECKS,
  FRAMEWORK_PLUS2_PMS_B_CHECKS,
  FRAMEWORK_PLUS2_RENDER_A_CHECKS,
  FRAMEWORK_PLUS2_RENDER_B_CHECKS,
  FRAMEWORK_PLUS2_RUNTIME_A_CHECKS,
  FRAMEWORK_PLUS2_RUNTIME_B_CHECKS,
];

export const CHAPTER_CHECKS = {};

for (const group of groups) {
  for (const [topicId, checks] of Object.entries(group || {})) {
    if (CHAPTER_CHECKS[topicId]) throw new Error(`Duplicate chapter checks: ${topicId}`);
    CHAPTER_CHECKS[topicId] = checks;
  }
}

const EXTRA_GROUPS = {
  ...ANDROID_CHAPTER_CHECKS_EXTRA,
  ...JETPACK_CHAPTER_CHECKS_EXTRA,
  ...FRAMEWORK_CHAPTER_CHECKS_EXTRA,
  ...KOTLIN_CHAPTER_CHECKS_EXTRA,
  ...NETWORK_CHAPTER_CHECKS_EXTRA,
  ...STORAGE_CHAPTER_CHECKS_EXTRA,
  ...EDGE_CHAPTER_CHECKS_EXTRA,
};

for (const [topicId, extras] of Object.entries(EXTRA_GROUPS)) {
  if (!CHAPTER_CHECKS[topicId]) throw new Error(`Missing base chapter checks: ${topicId}`);
  CHAPTER_CHECKS[topicId] = [...CHAPTER_CHECKS[topicId], ...extras];
}

export const TOTAL_CHAPTER_CHECKS = Object.values(CHAPTER_CHECKS).reduce(
  (sum, checks) => sum + checks.length,
  0,
);

export function getChapterChecks(topicId) {
  return CHAPTER_CHECKS[topicId] || [];
}
