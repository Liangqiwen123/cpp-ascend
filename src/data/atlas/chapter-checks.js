import { ANDROID_APP_CHAPTER_CHECKS } from "./chapter-checks-android-app.js";
import { JETPACK_CHAPTER_CHECKS } from "./chapter-checks-jetpack.js";
import { FRAMEWORK_CHAPTER_CHECKS_A } from "./chapter-checks-framework-a.js";
import { FRAMEWORK_CHAPTER_CHECKS_B } from "./chapter-checks-framework-b.js";
import { KOTLIN_NETWORK_CHAPTER_CHECKS } from "./chapter-checks-kotlin-network.js";
import { STORAGE_EDGE_CHAPTER_CHECKS } from "./chapter-checks-storage-edge.js";
import { ANDROID_APP_PLUS_CHECKS } from "./android-app-plus.js";
import { JETPACK_PLUS_CHECKS } from "./jetpack-plus.js";
import { FRAMEWORK_PLUS_A_CHECKS } from "./framework-plus-a.js";
import { FRAMEWORK_PLUS_B_CHECKS } from "./framework-plus-b.js";
import { KOTLIN_CROSS_PLUS_CHECKS } from "./kotlin-cross-plus.js";
import { NETWORK_PLUS_CHECKS } from "./network-plus.js";
import { STORAGE_DB_PLUS_CHECKS } from "./storage-db-plus.js";
import { EDGE_AI_PLUS_CHECKS } from "./edge-ai-plus.js";

const groups = [
  ANDROID_APP_CHAPTER_CHECKS,
  JETPACK_CHAPTER_CHECKS,
  FRAMEWORK_CHAPTER_CHECKS_A,
  FRAMEWORK_CHAPTER_CHECKS_B,
  KOTLIN_NETWORK_CHAPTER_CHECKS,
  STORAGE_EDGE_CHAPTER_CHECKS,
  ANDROID_APP_PLUS_CHECKS,
  JETPACK_PLUS_CHECKS,
  FRAMEWORK_PLUS_A_CHECKS,
  FRAMEWORK_PLUS_B_CHECKS,
  KOTLIN_CROSS_PLUS_CHECKS,
  NETWORK_PLUS_CHECKS,
  STORAGE_DB_PLUS_CHECKS,
  EDGE_AI_PLUS_CHECKS,
];

export const CHAPTER_CHECKS = {};

for (const group of groups) {
  for (const [topicId, checks] of Object.entries(group || {})) {
    if (CHAPTER_CHECKS[topicId]) throw new Error(`Duplicate chapter checks: ${topicId}`);
    CHAPTER_CHECKS[topicId] = checks;
  }
}

export const TOTAL_CHAPTER_CHECKS = Object.values(CHAPTER_CHECKS).reduce(
  (sum, checks) => sum + checks.length,
  0,
);

export function getChapterChecks(topicId) {
  return CHAPTER_CHECKS[topicId] || [];
}
