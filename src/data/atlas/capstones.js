import { ANDROID_APP_CAPSTONES } from "./capstones-android-app.js";
import { JETPACK_CAPSTONES } from "./capstones-jetpack.js";
import { FRAMEWORK_CAPSTONES } from "./capstones-framework.js";
import { KOTLIN_CROSS_CAPSTONES } from "./capstones-kotlin-cross.js";
import { KOTLIN_PLUS2_A_CAPSTONES } from "./kotlin-plus2-a.js";
import { KOTLIN_PLUS2_B_CAPSTONES } from "./kotlin-plus2-b.js";
import { KOTLIN_PLUS2_C_CAPSTONES } from "./kotlin-plus2-c.js";
import { KOTLIN_PLUS2_D_CAPSTONES } from "./kotlin-plus2-d.js";
import { NETWORK_CAPSTONES } from "./capstones-network.js";
import { NETWORK_PLUS2_A_CAPSTONES } from "./network-plus2-a.js";
import { NETWORK_PLUS2_B_CAPSTONES } from "./network-plus2-b.js";
import { NETWORK_PLUS2_C_CAPSTONES } from "./network-plus2-c.js";
import { NETWORK_PLUS2_D_CAPSTONES } from "./network-plus2-d.js";
import { STORAGE_DB_CAPSTONES } from "./capstones-storage-db.js";
import { STORAGE_PLUS2_IO_A_CAPSTONES } from "./storage-plus2-io-a.js";
import { STORAGE_PLUS2_IO_B_CAPSTONES } from "./storage-plus2-io-b.js";
import { STORAGE_PLUS2_DB_A_CAPSTONES } from "./storage-plus2-db-a.js";
import { STORAGE_PLUS2_DB_B_CAPSTONES } from "./storage-plus2-db-b.js";
import { EDGE_AI_CAPSTONES } from "./capstones-edge-ai.js";
import { EDGE_PLUS2_MODEL_A_CAPSTONES } from "./edge-plus2-model-a.js";
import { EDGE_PLUS2_MODEL_B_CAPSTONES } from "./edge-plus2-model-b.js";
import { EDGE_PLUS2_RUNTIME_A_CAPSTONES } from "./edge-plus2-runtime-a.js";
import { EDGE_PLUS2_RUNTIME_B_CAPSTONES } from "./edge-plus2-runtime-b.js";
import { ANDROID_APP_PLUS2_A_CAPSTONES } from "./android-app-plus2-a.js";
import { ANDROID_APP_PLUS2_B_CAPSTONES } from "./android-app-plus2-b.js";
import { ANDROID_APP_PLUS2_C_CAPSTONES } from "./android-app-plus2-c.js";
import { ANDROID_APP_PLUS2_D_CAPSTONES } from "./android-app-plus2-d.js";
import { ANDROID_APP_PLUS2_E_CAPSTONES } from "./android-app-plus2-e.js";
import { ANDROID_APP_PLUS2_F_CAPSTONES } from "./android-app-plus2-f.js";
import { ANDROID_APP_PLUS2_G_CAPSTONES } from "./android-app-plus2-g.js";
import { ANDROID_APP_PLUS2_H_CAPSTONES } from "./android-app-plus2-h.js";
import { JETPACK_PLUS2_A_CAPSTONES } from "./jetpack-plus2-a.js";
import { JETPACK_PLUS2_B_CAPSTONES } from "./jetpack-plus2-b.js";
import { JETPACK_PLUS2_C_CAPSTONES } from "./jetpack-plus2-c.js";
import { JETPACK_PLUS2_D_CAPSTONES } from "./jetpack-plus2-d.js";
import { JETPACK_PLUS2_E_CAPSTONES } from "./jetpack-plus2-e.js";
import { JETPACK_PLUS2_F_CAPSTONES } from "./jetpack-plus2-f.js";
import { FRAMEWORK_PLUS2_BOOT_A_CAPSTONES } from "./framework-plus2-boot-a.js";
import { FRAMEWORK_PLUS2_BOOT_B_CAPSTONES } from "./framework-plus2-boot-b.js";
import { FRAMEWORK_PLUS2_IPC_A_CAPSTONES } from "./framework-plus2-ipc-a.js";
import { FRAMEWORK_PLUS2_IPC_B_CAPSTONES } from "./framework-plus2-ipc-b.js";
import { FRAMEWORK_PLUS2_WMS_A_CAPSTONES } from "./framework-plus2-wms-a.js";
import { FRAMEWORK_PLUS2_WMS_B_CAPSTONES } from "./framework-plus2-wms-b.js";
import { FRAMEWORK_PLUS2_PMS_A_CAPSTONES } from "./framework-plus2-pms-a.js";
import { FRAMEWORK_PLUS2_PMS_B_CAPSTONES } from "./framework-plus2-pms-b.js";
import { FRAMEWORK_PLUS2_RENDER_A_CAPSTONES } from "./framework-plus2-render-a.js";
import { FRAMEWORK_PLUS2_RENDER_B_CAPSTONES } from "./framework-plus2-render-b.js";
import { FRAMEWORK_PLUS2_RUNTIME_A_CAPSTONES } from "./framework-plus2-runtime-a.js";
import { FRAMEWORK_PLUS2_RUNTIME_B_CAPSTONES } from "./framework-plus2-runtime-b.js";

const groups = [
  ANDROID_APP_CAPSTONES,
  JETPACK_CAPSTONES,
  FRAMEWORK_CAPSTONES,
  KOTLIN_CROSS_CAPSTONES,
  KOTLIN_PLUS2_A_CAPSTONES,
  KOTLIN_PLUS2_B_CAPSTONES,
  KOTLIN_PLUS2_C_CAPSTONES,
  KOTLIN_PLUS2_D_CAPSTONES,
  NETWORK_CAPSTONES,
  NETWORK_PLUS2_A_CAPSTONES,
  NETWORK_PLUS2_B_CAPSTONES,
  NETWORK_PLUS2_C_CAPSTONES,
  NETWORK_PLUS2_D_CAPSTONES,
  STORAGE_DB_CAPSTONES,
  STORAGE_PLUS2_IO_A_CAPSTONES,
  STORAGE_PLUS2_IO_B_CAPSTONES,
  STORAGE_PLUS2_DB_A_CAPSTONES,
  STORAGE_PLUS2_DB_B_CAPSTONES,
  EDGE_AI_CAPSTONES,
  EDGE_PLUS2_MODEL_A_CAPSTONES,
  EDGE_PLUS2_MODEL_B_CAPSTONES,
  EDGE_PLUS2_RUNTIME_A_CAPSTONES,
  EDGE_PLUS2_RUNTIME_B_CAPSTONES,
  ANDROID_APP_PLUS2_A_CAPSTONES,
  ANDROID_APP_PLUS2_B_CAPSTONES,
  ANDROID_APP_PLUS2_C_CAPSTONES,
  ANDROID_APP_PLUS2_D_CAPSTONES,
  ANDROID_APP_PLUS2_E_CAPSTONES,
  ANDROID_APP_PLUS2_F_CAPSTONES,
  ANDROID_APP_PLUS2_G_CAPSTONES,
  ANDROID_APP_PLUS2_H_CAPSTONES,
  JETPACK_PLUS2_A_CAPSTONES,
  JETPACK_PLUS2_B_CAPSTONES,
  JETPACK_PLUS2_C_CAPSTONES,
  JETPACK_PLUS2_D_CAPSTONES,
  JETPACK_PLUS2_E_CAPSTONES,
  JETPACK_PLUS2_F_CAPSTONES,
  FRAMEWORK_PLUS2_BOOT_A_CAPSTONES,
  FRAMEWORK_PLUS2_BOOT_B_CAPSTONES,
  FRAMEWORK_PLUS2_IPC_A_CAPSTONES,
  FRAMEWORK_PLUS2_IPC_B_CAPSTONES,
  FRAMEWORK_PLUS2_WMS_A_CAPSTONES,
  FRAMEWORK_PLUS2_WMS_B_CAPSTONES,
  FRAMEWORK_PLUS2_PMS_A_CAPSTONES,
  FRAMEWORK_PLUS2_PMS_B_CAPSTONES,
  FRAMEWORK_PLUS2_RENDER_A_CAPSTONES,
  FRAMEWORK_PLUS2_RENDER_B_CAPSTONES,
  FRAMEWORK_PLUS2_RUNTIME_A_CAPSTONES,
  FRAMEWORK_PLUS2_RUNTIME_B_CAPSTONES,
];

export const ATLAS_CAPSTONES = {};
for (const group of groups) {
  for (const [topicId, capstone] of Object.entries(group || {})) {
    if (ATLAS_CAPSTONES[topicId]) throw new Error(`Duplicate atlas capstone: ${topicId}`);
    ATLAS_CAPSTONES[topicId] = capstone;
  }
}

export const TOTAL_ATLAS_CAPSTONES = Object.keys(ATLAS_CAPSTONES).length;
export const TOTAL_CAPSTONE_QUESTIONS = Object.values(ATLAS_CAPSTONES).reduce(
  (sum, capstone) => sum + (capstone.questions?.length || 0),
  0,
);

export function getAtlasCapstone(topicId) {
  return ATLAS_CAPSTONES[topicId] || null;
}
