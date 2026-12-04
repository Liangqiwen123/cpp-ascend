import { CORE_LESSONS } from "./core.js";
import { MODERN_LESSONS } from "./modern.js";
import { ANDROID_LESSONS } from "./performance.js";
import { INFERENCE_LESSONS } from "./inference.js";
import { SYSTEMS_LESSONS } from "./systems.js";
import { CAPSTONE_LESSONS } from "./capstones.js";
import { DEEP_DIVES } from "./deep-dives.js";
import { QUIZZES } from "./quizzes.js";
import { TRACKS } from "./tracks.js";

export { TRACKS, DIFFICULTY, COMPILERS, SITE } from "./tracks.js";

const RAW_LESSONS = [
  ...CORE_LESSONS,
  ...MODERN_LESSONS,
  ...ANDROID_LESSONS,
  ...INFERENCE_LESSONS,
  ...SYSTEMS_LESSONS,
  ...CAPSTONE_LESSONS,
];

export const LESSONS = RAW_LESSONS.map((lesson) => ({
  ...lesson,
  deepDive: DEEP_DIVES[lesson.id] || [],
  quiz: QUIZZES[lesson.id] || [],
})).sort((a, b) => a.order - b.order);

export const LESSON_MAP = new Map(LESSONS.map((lesson) => [lesson.id, lesson]));

export const LESSONS_BY_TRACK = new Map(
  TRACKS.map((track) => [
    track.id,
    LESSONS.filter((lesson) => lesson.trackId === track.id),
  ]),
);

export const TOTAL_TESTS = LESSONS.reduce(
  (sum, lesson) => sum + lesson.exercise.tests.length,
  0,
);

export const TOTAL_MINUTES = LESSONS.reduce((sum, lesson) => sum + lesson.minutes, 0);

export const TOTAL_QUIZZES = LESSONS.reduce((sum, lesson) => sum + lesson.quiz.length, 0);

export function getLessonNeighbors(lessonId) {
  const index = LESSONS.findIndex((lesson) => lesson.id === lessonId);
  return {
    index,
    previous: index > 0 ? LESSONS[index - 1] : null,
    next: index >= 0 && index < LESSONS.length - 1 ? LESSONS[index + 1] : null,
  };
}

export function getTrack(trackId) {
  return TRACKS.find((track) => track.id === trackId);
}

export const FEATURED_CODE = `#include <vector>
#include <algorithm>
#include <cstdint>

// 把量化点积写成缓存友好的内核
std::int32_t dot_i8(const std::int8_t* a,
                    const std::int8_t* b,
                    int n, int zero_point) {
    std::int32_t acc = 0;
    for (int i = 0; i < n; ++i) {
        acc += a[i] * (b[i] - zero_point);
    }
    return acc;
}`;
