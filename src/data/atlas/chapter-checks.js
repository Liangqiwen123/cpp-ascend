import { ANDROID_APP_CHAPTER_CHECKS } from "./chapter-checks-android-app.js";
import { JETPACK_CHAPTER_CHECKS } from "./chapter-checks-jetpack.js";
import { FRAMEWORK_CHAPTER_CHECKS_A } from "./chapter-checks-framework-a.js";
import { FRAMEWORK_CHAPTER_CHECKS_B } from "./chapter-checks-framework-b.js";
import { KOTLIN_NETWORK_CHAPTER_CHECKS } from "./chapter-checks-kotlin-network.js";
import { STORAGE_EDGE_CHAPTER_CHECKS } from "./chapter-checks-storage-edge.js";

const groups = [
  ANDROID_APP_CHAPTER_CHECKS,
  JETPACK_CHAPTER_CHECKS,
  FRAMEWORK_CHAPTER_CHECKS_A,
  FRAMEWORK_CHAPTER_CHECKS_B,
  KOTLIN_NETWORK_CHAPTER_CHECKS,
  STORAGE_EDGE_CHAPTER_CHECKS,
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
