#!/usr/bin/env node
import {
  LESSONS,
  TRACKS,
  MODULES_BY_TRACK,
  TOTAL_TESTS,
  TOTAL_QUIZZES,
  TOTAL_INTERVIEWS,
  TOTAL_MINUTES,
} from "../src/data/index.js";
import {
  ATLAS_DOMAINS,
  ATLAS_TOPICS,
  ATLAS_MODULES_BY_DOMAIN,
  TOTAL_ATLAS_INTERVIEWS,
  TOTAL_ATLAS_MINUTES,
  TOTAL_ATLAS_QUIZZES,
} from "../src/data/atlas/index.js";

const errors = [];
const expectedTracks = 6;
const expectedPerTrack = 12;

if (TRACKS.length !== expectedTracks) errors.push(`expected ${expectedTracks} tracks, got ${TRACKS.length}`);
if (LESSONS.length !== expectedTracks * expectedPerTrack) {
  errors.push(`expected ${expectedTracks * expectedPerTrack} lessons, got ${LESSONS.length}`);
}

for (const track of TRACKS) {
  const modules = MODULES_BY_TRACK.get(track.id) || [];
  const lessons = modules.flatMap((module) => module.lessons);
  if (modules.length !== 3) errors.push(`${track.id}: expected 3 modules, got ${modules.length}`);
  if (lessons.length !== expectedPerTrack) errors.push(`${track.id}: expected ${expectedPerTrack} lessons, got ${lessons.length}`);
  for (const module of modules) {
    if (module.lessons.length !== 4) errors.push(`${track.id}/${module.id}: expected 4 lessons, got ${module.lessons.length}`);
  }
}

const ids = new Set();
for (const lesson of LESSONS) {
  if (ids.has(lesson.id)) errors.push(`duplicate id ${lesson.id}`);
  ids.add(lesson.id);
  if (!lesson.title || !lesson.subtitle) errors.push(`${lesson.id}: missing title/subtitle`);
  if (!lesson.objectives?.length) errors.push(`${lesson.id}: missing objectives`);
  if (!lesson.concepts || lesson.concepts.length < 4) errors.push(`${lesson.id}: concepts < 4`);
  if (!lesson.deepDive || lesson.deepDive.length < 3) errors.push(`${lesson.id}: deepDive < 3`);
  if (lesson.concepts.length + lesson.deepDive.length < 8) errors.push(`${lesson.id}: total knowledge blocks < 8`);
  if (!lesson.quiz || lesson.quiz.length !== 2) errors.push(`${lesson.id}: quiz != 2`);
  if (lesson.quiz?.some((q) => !q.options || q.options.length !== 4 || q.answer < 0 || q.answer > 3)) {
    errors.push(`${lesson.id}: invalid quiz`);
  }
  if (!lesson.exercise?.tests?.length) errors.push(`${lesson.id}: no tests`);
  if (lesson.exercise?.tests?.length > 5) errors.push(`${lesson.id}: too many tests`);
  if (!lesson.exercise?.solution || !lesson.exercise?.starter) errors.push(`${lesson.id}: missing code`);
  if (!lesson.interview?.length && !lesson.quiz?.length) errors.push(`${lesson.id}: no interview fallback`);
  if (!lesson.interview?.length) {
    // Existing lessons fall back to the two quiz questions in the UI.
    if (lesson.quiz.length !== 2) errors.push(`${lesson.id}: expected 2 quiz interview fallbacks`);
  }
  if (!lesson.moduleTitle) errors.push(`${lesson.id}: no moduleTitle`);
}

if (ATLAS_DOMAINS.length !== 7) errors.push(`expected 7 atlas domains, got ${ATLAS_DOMAINS.length}`);
if (ATLAS_TOPICS.length !== 84) errors.push(`expected 84 atlas topics, got ${ATLAS_TOPICS.length}`);
if (TOTAL_ATLAS_INTERVIEWS !== 504) errors.push(`expected 504 atlas interview questions, got ${TOTAL_ATLAS_INTERVIEWS}`);
if (TOTAL_ATLAS_QUIZZES !== 252) errors.push(`expected 252 atlas quizzes, got ${TOTAL_ATLAS_QUIZZES}`);
const EXPECTED_DOMAIN_TOPICS = {
  "android-app": 16,
  jetpack: 12,
  framework: 24,
  "kotlin-cross": 8,
  network: 8,
  "storage-db": 8,
  "edge-ai": 8,
};
const EXPECTED_DOMAIN_MODULES = {
  "android-app": 4,
  jetpack: 3,
  framework: 6,
  "kotlin-cross": 2,
  network: 2,
  "storage-db": 2,
  "edge-ai": 2,
};
for (const domain of ATLAS_DOMAINS) {
  const modules = ATLAS_MODULES_BY_DOMAIN.get(domain.id) || [];
  const topics = modules.flatMap((module) => module.topics);
  if (modules.length !== EXPECTED_DOMAIN_MODULES[domain.id]) {
    errors.push(`${domain.id}: expected ${EXPECTED_DOMAIN_MODULES[domain.id]} atlas modules, got ${modules.length}`);
  }
  if (topics.length !== EXPECTED_DOMAIN_TOPICS[domain.id]) {
    errors.push(`${domain.id}: expected ${EXPECTED_DOMAIN_TOPICS[domain.id]} atlas topics, got ${topics.length}`);
  }
  for (const module of modules) {
    if (module.topics.length !== 4) errors.push(`${domain.id}/${module.id}: expected 4 topics, got ${module.topics.length}`);
  }
}
const atlasIds = new Set();
for (const topic of ATLAS_TOPICS) {
  if (atlasIds.has(topic.id)) errors.push(`duplicate atlas topic ${topic.id}`);
  atlasIds.add(topic.id);
  if (!topic.title || !topic.subtitle) errors.push(`${topic.id}: missing title/subtitle`);
  if (!topic.keyPoints || topic.keyPoints.length !== 5) errors.push(`${topic.id}: keyPoints != 5`);
  if (!topic.sections || topic.sections.length < 6) errors.push(`${topic.id}: sections < 6`);
  if (!topic.interview || topic.interview.length !== 6) errors.push(`${topic.id}: interview != 6`);
  if (!topic.quiz || topic.quiz.length !== 3) errors.push(`${topic.id}: quiz != 3`);
  if (topic.quiz?.some((q) => !q.options || q.options.length !== 4 || q.answer < 0 || q.answer > 3)) {
    errors.push(`${topic.id}: invalid quiz`);
  }
}

console.log(
  JSON.stringify(
    {
      atlasTopics: ATLAS_TOPICS.length,
      atlasDomains: ATLAS_DOMAINS.length,
      atlasInterviews: TOTAL_ATLAS_INTERVIEWS,
      atlasQuizzes: TOTAL_ATLAS_QUIZZES,
      atlasMinutes: TOTAL_ATLAS_MINUTES,
      lessons: LESSONS.length,
      tracks: TRACKS.length,
      modules: [...MODULES_BY_TRACK.values()].reduce((n, list) => n + list.length, 0),
      tests: TOTAL_TESTS,
      quizzes: TOTAL_QUIZZES,
      interviews: TOTAL_INTERVIEWS,
      totalInterviews: TOTAL_INTERVIEWS + TOTAL_ATLAS_INTERVIEWS,
      totalQuizzes: TOTAL_QUIZZES + TOTAL_ATLAS_QUIZZES,
      minutes: TOTAL_MINUTES,
      hours: Math.round(TOTAL_MINUTES / 60),
      totalHours: Math.round((TOTAL_MINUTES + TOTAL_ATLAS_MINUTES) / 60),
      errors,
    },
    null,
    2,
  ),
);
process.exit(errors.length ? 1 : 0);
