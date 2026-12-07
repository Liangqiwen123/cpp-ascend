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
import { CHAPTER_CHECKS, TOTAL_CHAPTER_CHECKS } from "../src/data/atlas/chapter-checks.js";
import { MODULE_PROJECTS, TOTAL_PROJECT_TESTS } from "../src/data/module-projects.js";
import {
  ATLAS_CAPSTONES,
  TOTAL_ATLAS_CAPSTONES,
  TOTAL_CAPSTONE_QUESTIONS,
} from "../src/data/atlas/capstones.js";

const errors = [];
const expectedTracks = 6;
const expectedTrackLessons = { core: 60, modern: 60, android: 60, inference: 60, systems: 60, capstone: 60 };
const fullNativeModules = new Set(["core-language", "core-data", "core-engineering", "modern-objects", "modern-generics", "modern-errors", "android-performance", "android-jni", "android-native", "inference-operators", "inference-graph", "inference-systems", "systems-compile", "systems-load", "systems-abi", "capstone-language", "capstone-systems", "capstone-end"]);

if (TRACKS.length !== expectedTracks) errors.push(`expected ${expectedTracks} tracks, got ${TRACKS.length}`);
if (LESSONS.length !== 360) errors.push(`expected 360 lessons, got ${LESSONS.length}`);

for (const track of TRACKS) {
  const modules = MODULES_BY_TRACK.get(track.id) || [];
  const lessons = modules.flatMap((module) => module.lessons);
  if (modules.length !== 3) errors.push(`${track.id}: expected 3 modules, got ${modules.length}`);
  if (lessons.length !== expectedTrackLessons[track.id]) errors.push(`${track.id}: expected ${expectedTrackLessons[track.id]} lessons, got ${lessons.length}`);
  for (const module of modules) {
    const target = fullNativeModules.has(module.id) ? 20 : 8;
    if (module.lessons.length !== target) errors.push(`${track.id}/${module.id}: expected ${target} lessons, got ${module.lessons.length}`);
  }
}

if (TOTAL_TESTS !== 1510) errors.push(`expected 1510 tests, got ${TOTAL_TESTS}`);
if (TOTAL_QUIZZES !== 720) errors.push(`expected 720 quizzes, got ${TOTAL_QUIZZES}`);
if (TOTAL_INTERVIEWS !== 720) errors.push(`expected 720 interviews, got ${TOTAL_INTERVIEWS}`);

const moduleIds = new Set(MODULES_BY_TRACK.values().flatMap((modules) => modules.map((module) => module.id)));
if (MODULE_PROJECTS.length !== 18) errors.push(`expected 18 module projects, got ${MODULE_PROJECTS.length}`);
const projectIds = new Set();
const projectModules = new Set();
for (const project of MODULE_PROJECTS) {
  if (projectIds.has(project.id)) errors.push(`duplicate project id: ${project.id}`);
  projectIds.add(project.id);
  if (!moduleIds.has(project.moduleId)) errors.push(`${project.id}: unknown module ${project.moduleId}`);
  if (projectModules.has(project.moduleId)) errors.push(`multiple projects for ${project.moduleId}`);
  projectModules.add(project.moduleId);
  if (!project.title || !project.subtitle || !project.overview?.length) errors.push(`${project.id}: incomplete project metadata`);
  if (!project.objectives || project.objectives.length < 3) errors.push(`${project.id}: insufficient objectives`);
  if (!project.exercise?.starter || !project.exercise?.solution) errors.push(`${project.id}: missing code`);
  if (project.exercise?.tests?.length !== 5) errors.push(`${project.id}: expected 5 tests, got ${project.exercise?.tests?.length}`);
  for (const test of project.exercise?.tests || []) {
    if (!test.name || !test.stdin || typeof test.expected !== "string") errors.push(`${project.id}: invalid test`);
  }
}
if (projectModules.size !== moduleIds.size) errors.push(`module projects do not cover all ${moduleIds.size} modules`);
if (TOTAL_PROJECT_TESTS !== 90) errors.push(`expected 90 module project tests, got ${TOTAL_PROJECT_TESTS}`);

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
if (ATLAS_TOPICS.length !== 420) errors.push(`expected 420 atlas topics, got ${ATLAS_TOPICS.length}`);
if (TOTAL_ATLAS_INTERVIEWS !== 2520) errors.push(`expected 2520 atlas interview questions, got ${TOTAL_ATLAS_INTERVIEWS}`);
if (TOTAL_ATLAS_QUIZZES !== 1260) errors.push(`expected 1260 atlas quizzes, got ${TOTAL_ATLAS_QUIZZES}`);
if (TOTAL_CHAPTER_CHECKS !== 2940) errors.push(`expected 2940 chapter checks, got ${TOTAL_CHAPTER_CHECKS}`);
if (TOTAL_ATLAS_CAPSTONES !== 420) errors.push(`expected 420 atlas capstones, got ${TOTAL_ATLAS_CAPSTONES}`);
if (TOTAL_CAPSTONE_QUESTIONS !== 1260) errors.push(`expected 1260 capstone questions, got ${TOTAL_CAPSTONE_QUESTIONS}`);
const EXPECTED_DOMAIN_TOPICS = {
  "android-app": 80,
  jetpack: 60,
  framework: 120,
  "kotlin-cross": 40,
  network: 40,
  "storage-db": 40,
  "edge-ai": 40,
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
    const expectedModuleTopics = 20;
    if (module.topics.length !== expectedModuleTopics) errors.push(`${domain.id}/${module.id}: expected ${expectedModuleTopics} topics, got ${module.topics.length}`);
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


const CHAPTER_CHECK_MINIMUMS = {
  "android-app": 560,
  jetpack: 420,
  framework: 840,
  "kotlin-cross": 280,
  network: 280,
  "storage-db": 280,
  "edge-ai": 280,
};
const checksByDomain = new Map();
for (const topic of ATLAS_TOPICS) {
  const checks = CHAPTER_CHECKS[topic.id] || [];
  const expectedChecks = 7;
  if (checks.length !== expectedChecks) errors.push(`${topic.id}: expected ${expectedChecks} chapter checks, got ${checks.length}`);
  const chapterCount = topic.sections.filter((block) => block.type === "h" && !block.sub).length || 1;
  const keyPoints = new Set();
  const chapters = new Set();
  for (const check of checks) {
    const maxKeyPoint = expectedChecks - 1;
    if (check.keyPoint < 0 || check.keyPoint > maxKeyPoint || keyPoints.has(check.keyPoint)) {
      errors.push(`${topic.id}: invalid/duplicate chapter check keyPoint ${check.keyPoint}`);
    }
    keyPoints.add(check.keyPoint);
    if (check.chapter < 0 || check.chapter >= chapterCount) {
      errors.push(`${topic.id}: chapter check chapter ${check.chapter} out of range ${chapterCount}`);
    }
    chapters.add(check.chapter);
    if (!check.q || !Array.isArray(check.options) || check.options.length !== 4) {
      errors.push(`${topic.id}: invalid chapter check ${check.keyPoint}`);
    } else if (new Set(check.options).size !== 4 || check.answer < 0 || check.answer > 3) {
      errors.push(`${topic.id}: invalid chapter check options/answer ${check.keyPoint}`);
    }
    if (!check.explanation) errors.push(`${topic.id}: missing chapter check explanation ${check.keyPoint}`);
  }
  if (keyPoints.size !== expectedChecks) errors.push(`${topic.id}: chapter checks do not cover all ${expectedChecks} check points`);
  for (let index = 0; index < chapterCount; index += 1) {
    if (!chapters.has(index)) errors.push(`${topic.id}: chapter ${index} has no checkpoint`);
  }
  checksByDomain.set(topic.domainId, (checksByDomain.get(topic.domainId) || 0) + checks.length);
}
for (const [domainId, minimum] of Object.entries(CHAPTER_CHECK_MINIMUMS)) {
  const actual = checksByDomain.get(domainId) || 0;
  if (actual < minimum) errors.push(`${domainId}: expected at least ${minimum} chapter checks, got ${actual}`);
}



for (const topic of ATLAS_TOPICS) {
  const capstone = ATLAS_CAPSTONES[topic.id];
  if (!capstone) {
    errors.push(`${topic.id}: missing comprehensive scenario`);
    continue;
  }
  if (!capstone.title || !capstone.scenario || capstone.scenario.length < 60) {
    errors.push(`${topic.id}: invalid scenario text`);
  }
  if (!Array.isArray(capstone.questions) || capstone.questions.length !== 3) {
    errors.push(`${topic.id}: expected 3 capstone questions`);
    continue;
  }
  for (const [index, question] of capstone.questions.entries()) {
    if (!question.q || !Array.isArray(question.options) || question.options.length !== 4) {
      errors.push(`${topic.id}: invalid capstone question ${index}`);
    } else if (new Set(question.options).size !== 4 || question.answer < 0 || question.answer > 3) {
      errors.push(`${topic.id}: invalid capstone options/answer ${index}`);
    }
    if (!question.explanation) errors.push(`${topic.id}: missing capstone explanation ${index}`);
  }
}

console.log(
  JSON.stringify(
    {
      atlasTopics: ATLAS_TOPICS.length,
      atlasDomains: ATLAS_DOMAINS.length,
      atlasInterviews: TOTAL_ATLAS_INTERVIEWS,
      atlasQuizzes: TOTAL_ATLAS_QUIZZES,
      chapterChecks: TOTAL_CHAPTER_CHECKS,
      capstones: TOTAL_ATLAS_CAPSTONES,
      capstoneQuestions: TOTAL_CAPSTONE_QUESTIONS,
      atlasMinutes: TOTAL_ATLAS_MINUTES,
      lessons: LESSONS.length,
      tracks: TRACKS.length,
      modules: [...MODULES_BY_TRACK.values()].reduce((n, list) => n + list.length, 0),
      tests: TOTAL_TESTS,
      projects: MODULE_PROJECTS.length,
      projectTests: TOTAL_PROJECT_TESTS,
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
