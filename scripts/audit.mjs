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

console.log(
  JSON.stringify(
    {
      lessons: LESSONS.length,
      tracks: TRACKS.length,
      modules: [...MODULES_BY_TRACK.values()].reduce((n, list) => n + list.length, 0),
      tests: TOTAL_TESTS,
      quizzes: TOTAL_QUIZZES,
      interviews: TOTAL_INTERVIEWS,
      minutes: TOTAL_MINUTES,
      hours: Math.round(TOTAL_MINUTES / 60),
      errors,
    },
    null,
    2,
  ),
);
process.exit(errors.length ? 1 : 0);
