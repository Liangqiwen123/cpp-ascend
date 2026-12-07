import { ANDROID_APP_CAPSTONES } from "./capstones-android-app.js";
import { JETPACK_CAPSTONES } from "./capstones-jetpack.js";
import { FRAMEWORK_CAPSTONES } from "./capstones-framework.js";
import { KOTLIN_CROSS_CAPSTONES } from "./capstones-kotlin-cross.js";
import { NETWORK_CAPSTONES } from "./capstones-network.js";
import { STORAGE_DB_CAPSTONES } from "./capstones-storage-db.js";
import { EDGE_AI_CAPSTONES } from "./capstones-edge-ai.js";

const groups = [
  ANDROID_APP_CAPSTONES,
  JETPACK_CAPSTONES,
  FRAMEWORK_CAPSTONES,
  KOTLIN_CROSS_CAPSTONES,
  NETWORK_CAPSTONES,
  STORAGE_DB_CAPSTONES,
  EDGE_AI_CAPSTONES,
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
