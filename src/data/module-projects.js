import { PROJECTS_CORE } from "./projects-core.js";
import { PROJECTS_MODERN } from "./projects-modern.js";
import { PROJECTS_ANDROID } from "./projects-android.js";
import { PROJECTS_INFERENCE } from "./projects-inference.js";
import { PROJECTS_SYSTEMS } from "./projects-systems.js";
import { PROJECTS_CAPSTONE } from "./projects-capstone.js";

export const MODULE_PROJECTS = [
  ...PROJECTS_CORE,
  ...PROJECTS_MODERN,
  ...PROJECTS_ANDROID,
  ...PROJECTS_INFERENCE,
  ...PROJECTS_SYSTEMS,
  ...PROJECTS_CAPSTONE,
];

export const MODULE_PROJECT_MAP = new Map(MODULE_PROJECTS.map((project) => [project.id, project]));
export const PROJECT_BY_MODULE = new Map(MODULE_PROJECTS.map((project) => [project.moduleId, project]));
export const TOTAL_PROJECTS = MODULE_PROJECTS.length;
export const TOTAL_PROJECT_TESTS = MODULE_PROJECTS.reduce(
  (sum, project) => sum + project.exercise.tests.length,
  0,
);
