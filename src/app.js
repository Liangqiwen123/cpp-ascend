import {
  COMPILERS,
  DIFFICULTY,
  FEATURED_CODE,
  LESSONS,
  LESSON_MAP,
  LESSONS_BY_TRACK,
  MODULES_BY_TRACK,
  SITE,
  TOTAL_INTERVIEWS,
  TOTAL_MINUTES,
  TOTAL_QUIZZES,
  TOTAL_TESTS,
  TRACKS,
  getLessonNeighbors,
  getTrack,
} from "./data/index.js";
import {
  ATLAS_DOMAINS,
  ATLAS_MODULES_BY_DOMAIN,
  ATLAS_TOPIC_MAP,
  ATLAS_TOPICS,
  ATLAS_TOPICS_BY_DOMAIN,
  TOTAL_ATLAS_INTERVIEWS,
  TOTAL_ATLAS_MINUTES,
  TOTAL_ATLAS_QUIZZES,
  TOTAL_ATLAS_TOPICS,
  getAtlasDomain,
  getAtlasNeighbors,
  getAtlasTopic,
} from "./data/atlas/index.js";
import { getChapterChecks, TOTAL_CHAPTER_CHECKS } from "./data/atlas/chapter-checks.js";
import { getTopicDiagram } from "./data/atlas/diagrams.js";
import { getAtlasCapstone, TOTAL_ATLAS_CAPSTONES } from "./data/atlas/capstones.js";
import { CodeEditor } from "./editor.js";
import { CompilerServiceError, runCpp, runExercise } from "./compiler.js";
import { brandMark, icon } from "./icons.js";
import * as store from "./store.js";
import {
  clamp,
  debounce,
  escapeAttr,
  escapeHtml,
  formatDuration,
  formatMinutes,
  formatTimeAgo,
  lineDiff,
  normalizeOutput,
  percent,
} from "./utils.js";
import { highlightCpp } from "./highlight.js";
import { getLessonDiagram } from "./data/lesson-diagrams.js";
import { MODULE_PROJECTS, MODULE_PROJECT_MAP, TOTAL_PROJECT_TESTS } from "./data/module-projects.js";

const app = document.getElementById("app");
const toastRoot = document.getElementById("toast-root");
const modalRoot = document.createElement("div");
modalRoot.id = "modal-root";
document.body.append(modalRoot);

const PLAYGROUND_KEY = "__playground__";

const ATLAS_HERO_CODE = `{
  "android": ["app", "jetpack", "framework"],
  "cross":   ["kotlin", "kmp", "flutter"],
  "systems": ["network", "io", "database"],
  "ai":      ["quant", "kv_cache", "npu"]
}`;

const DEFAULT_PLAYGROUND = `#include <iostream>
#include <vector>
#include <numeric>
#include <cmath>

int main() {
    std::vector<double> logits{1.0, 2.0, 3.0};

    const double max_logit = *std::max_element(logits.begin(), logits.end());
    std::vector<double> exps(logits.size());
    double sum = 0.0;
    for (std::size_t i = 0; i < logits.size(); ++i) {
        exps[i] = std::exp(logits[i] - max_logit);
        sum += exps[i];
    }

    std::cout << "softmax:";
    std::cout.precision(4);
    for (double value : exps) {
        std::cout << ' ' << value / sum;
    }
    std::cout << '\\n';
    return 0;
}`;

const PLAYGROUND_SAMPLES = [
  {
    id: "softmax",
    name: "stable_softmax.cpp",
    label: "稳定 Softmax",
    code: DEFAULT_PLAYGROUND,
  },
  {
    id: "quant",
    name: "quant_dot.cpp",
    label: "int8 量化点积",
    code: `#include <iostream>
#include <vector>
#include <cstdint>

int main() {
    std::vector<int> a{1, 2, 3, 4};
    std::vector<int> b{10, 20, 30, 40};
    const int zero_point = 10;
    const double scale = 0.5;

    std::int32_t acc = 0;
    for (std::size_t i = 0; i < a.size(); ++i) {
        acc += a[i] * (b[i] - zero_point);
    }

    std::cout << "acc: " << acc << "\\n";
    std::cout << "result: " << acc * scale << "\\n";
    return 0;
}`,
  },
  {
    id: "parallel",
    name: "parallel_sum.cpp",
    label: "四线程归约",
    code: `#include <iostream>
#include <thread>
#include <vector>
#include <numeric>

int main() {
    constexpr int N = 100000;
    constexpr int T = 4;
    std::vector<long long> partial(T, 0);
    std::vector<std::thread> workers;

    for (int t = 0; t < T; ++t) {
        const int begin = t * N / T + 1;
        const int end = (t + 1) * N / T;
        workers.emplace_back([&, t, begin, end] {
            for (int i = begin; i <= end; ++i) {
                partial[t] += static_cast<long long>(i) * i;
            }
        });
    }
    for (auto& worker : workers) worker.join();

    std::cout << "sum: "
              << std::accumulate(partial.begin(), partial.end(), 0LL)
              << "\\n";
    return 0;
}`,
  },
  {
    id: "layout",
    name: "tensor_layout.cpp",
    label: "NCHW / NHWC",
    code: `#include <iostream>
#include <cstddef>

int main() {
    const int N = 2, C = 3, H = 4, W = 5;
    const int n = 1, c = 2, h = 1, w = 3;

    const std::size_t nchw = ((n * C + c) * H + h) * W + w;
    const std::size_t nhwc = ((n * H + h) * W + w) * C + c;

    std::cout << "nchw: " << nchw << "\\n";
    std::cout << "nhwc: " << nhwc << "\\n";
    return 0;
}`,
  },
];

const MODULE_INDEX = new Map();
for (const track of TRACKS) {
  for (const module of MODULES_BY_TRACK.get(track.id) || []) {
    MODULE_INDEX.set(module.id, { ...module, trackId: track.id, track });
  }
}
const MODULE_BY_LESSON = new Map();
for (const module of MODULE_INDEX.values()) {
  for (const lesson of module.lessons) MODULE_BY_LESSON.set(lesson.id, module);
}
const PROJECT_BY_MODULE = new Map(MODULE_PROJECTS.map((project) => [project.moduleId, project]));

const state = {
  route: parseRoute(),
  editor: null,
  lesson: null,
  project: null,
  running: false,
  runToken: 0,
  online: navigator.onLine,
  sidebarOpen: false,
  quizAnswers: new Map(),
};

applyTheme(store.getTheme());
ensureHash();

function ensureHash() {
  if (!window.location.hash) {
    history.replaceState(null, "", "#/");
  }
}

function parseRoute() {
  const raw = (window.location.hash || "#/").replace(/^#/, "");
  const [pathPart, queryPart = ""] = raw.split("?");
  const path = pathPart || "/";
  const params = new URLSearchParams(queryPart);
  if (path === "/" || path === "") return { name: "home" };
  if (path === "/path") return { name: "path" };
  if (path === "/projects") return { name: "projects" };
  if (path === "/atlas") return { name: "atlas", domain: params.get("domain") };
  const atlasMatch = path.match(/^\/atlas\/([a-z0-9-]+)$/);
  if (atlasMatch && ATLAS_TOPIC_MAP.has(atlasMatch[1])) {
    return { name: "atlas-topic", id: atlasMatch[1] };
  }
  if (path === "/playground") return { name: "playground" };
  if (path === "/progress") return { name: "progress" };
  if (path === "/interview") return { name: "interview" };
  const match = path.match(/^\/learn\/([a-z0-9-]+)$/);
  if (match && LESSON_MAP.has(match[1])) return { name: "lesson", id: match[1] };
  const projectMatch = path.match(/^\/project\/([a-z0-9-]+)$/);
  if (projectMatch && MODULE_PROJECT_MAP.has(projectMatch[1])) return { name: "project", id: projectMatch[1] };
  return { name: "not-found" };
}

function completionStats() {
  const completed = LESSONS.filter((lesson) => store.isCompleted(lesson.id)).length;
  return { completed, total: LESSONS.length, pct: percent(completed, LESSONS.length) };
}

function getResumeLesson() {
  return LESSONS.find((lesson) => !store.isCompleted(lesson.id)) || LESSONS[0];
}

function atlasTopicKey(topicId) {
  return `topic:${topicId}`;
}

function isTopicCompleted(topicId) {
  return store.isCompleted(atlasTopicKey(topicId));
}

function atlasStats() {
  const completed = ATLAS_TOPICS.filter((topic) => isTopicCompleted(topic.id)).length;
  return { completed, total: ATLAS_TOPICS.length, pct: percent(completed, ATLAS_TOPICS.length) };
}

function atlasDomainStats(domainId) {
  const topics = ATLAS_TOPICS_BY_DOMAIN.get(domainId) || [];
  const completed = topics.filter((topic) => isTopicCompleted(topic.id)).length;
  return { completed, total: topics.length, pct: percent(completed, topics.length) };
}

function moduleCheckCount(module) {
  return module.topics.reduce((sum, topic) => sum + getChapterChecks(topic.id).length, 0);
}

function atlasDomainCheckCount(domainId) {
  return (ATLAS_TOPICS_BY_DOMAIN.get(domainId) || []).reduce(
    (sum, topic) => sum + getChapterChecks(topic.id).length,
    0,
  );
}

function getResumeTopic() {
  return ATLAS_TOPICS.find((topic) => !isTopicCompleted(topic.id)) || ATLAS_TOPICS[0];
}

function trackStats(track) {
  const lessons = LESSONS_BY_TRACK.get(track.id);
  const completed = lessons.filter((lesson) => store.isCompleted(lesson.id)).length;
  return { completed, total: lessons.length, pct: percent(completed, lessons.length) };
}

function difficultyMeta(level) {
  return DIFFICULTY[level] || DIFFICULTY[1];
}

function pad(number) {
  return String(number).padStart(2, "0");
}

function renderApp({ preserveScroll = false } = {}) {
  if (state.editor && state.lesson) {
    store.saveDraft(state.lesson.id, state.editor.getValue());
  }
  state.runToken += 1;
  state.running = false;
  state.editor = null;
  state.lesson = null;
  state.project = null;
  state.quizAnswers.clear();
  document.body.classList.remove("sidebar-open", "modal-open");

  const route = state.route;
  let content = "";
  if (route.name === "home") content = renderHome();
  else if (route.name === "path") content = renderPathPage();
  else if (route.name === "projects") content = renderProjectsPage();
  else if (route.name === "atlas") content = renderAtlasPage();
  else if (route.name === "atlas-topic") content = renderAtlasTopicPage(ATLAS_TOPIC_MAP.get(route.id));
  else if (route.name === "lesson") content = renderLessonPage(LESSON_MAP.get(route.id));
  else if (route.name === "project") content = renderProjectPage(MODULE_PROJECT_MAP.get(route.id));
  else if (route.name === "playground") content = renderPlayground();
  else if (route.name === "progress") content = renderProgress();
  else if (route.name === "interview") content = renderInterviewBank();
  else content = renderNotFound();

  app.innerHTML = `
    <a class="skip-link" href="#main">跳到主要内容</a>
    ${renderHeader()}
    <main id="main">${content}</main>
    ${renderFooter()}
    <div class="reading-progress" id="reading-progress"></div>
  `;

  updateDocumentTitle();
  updateReadingProgress();

  if (route.name === "lesson") mountLessonPage();
  if (route.name === "project") mountProjectPage();
  if (route.name === "atlas") mountAtlasPage();
  if (route.name === "atlas-topic") mountAtlasTopicPage();
  if (route.name === "playground") mountPlayground();
  if (!preserveScroll) window.scrollTo(0, 0);

  requestAnimationFrame(() => {
    document.getElementById("boot")?.setAttribute("data-ready", "true");
  });
}

function updateDocumentTitle() {
  const route = state.route;
  if (route.name === "lesson") {
    const lesson = LESSON_MAP.get(route.id);
    document.title = `${lesson.title} · Native Lab · Native Atlas`;
  } else if (route.name === "project") {
    const project = MODULE_PROJECT_MAP.get(route.id);
    document.title = `${project.title} · 模块综合 · Native Lab`;
  } else if (route.name === "projects") {
    document.title = "模块综合练习 · Native Lab";
  } else if (route.name === "playground") {
    document.title = "自由编译训练场 · Native Atlas";
  } else if (route.name === "progress") {
    document.title = "学习进度 · Native Atlas";
  } else if (route.name === "interview") {
    document.title = "面试题库 · Native Atlas";
  } else if (route.name === "atlas") {
    document.title = "知识图谱 · Native Atlas";
  } else if (route.name === "atlas-topic") {
    const topic = ATLAS_TOPIC_MAP.get(route.id);
    document.title = `${topic.title} · Native Atlas`;
  } else if (route.name === "path") {
    document.title = "Native Lab · Native Atlas";
  } else {
    document.title = "Native Atlas · 客户端与原生技术面试图谱";
  }
}

function renderHeader() {
  const route = state.route;
  const active = (name) =>
    route.name === name ||
    (name === "atlas" && route.name === "atlas-topic") ||
    (name === "path" && route.name === "lesson") ||
    (name === "projects" && route.name === "project")
      ? "is-active"
      : "";
  const resume = getResumeLesson();
  const resumeLabel =
    completionStats().completed === 0
      ? "开始学习"
      : completionStats().completed === LESSONS.length
        ? "复习第一节"
        : "继续学习";

  return `
    <header class="site-header" id="site-header">
      <div class="header-inner">
        <a href="#/" class="brand" aria-label="Native Atlas 首页">
          ${brandMark(38)}
          <span class="brand-copy">
            <span class="brand-word">NATIVE <b>ATLAS</b></span>
            <span class="brand-sub">ANDROID · C++ · KMP · EDGE AI</span>
          </span>
        </a>

        <nav class="desktop-nav" aria-label="主导航">
          <a href="#/atlas" class="${active("atlas")}">知识图谱</a>
          <a href="#/path" class="${active("path")}">Native Lab</a>
          <a href="#/projects" class="${active("projects")}">综合练习</a>
          <a href="#/interview" class="${active("interview")}">面试题库</a>
          <a href="#/progress" class="${active("progress")}">学习进度</a>
        </nav>

        <div class="header-actions">
          <span class="status-pill ${state.online ? "" : "is-offline"}" id="online-pill" title="在线编译服务状态">
            <span class="status-dot"></span>
            <span>${state.online ? "在线沙箱" : "当前离线"}</span>
          </span>
          <button class="icon-btn" data-action="toggle-theme" aria-label="切换主题" title="切换主题">
            ${icon(store.getTheme() === "dark" ? "sun" : "moon", 17)}
          </button>
          <a class="icon-btn hide-mobile" href="${SITE.repo}" target="_blank" rel="noopener noreferrer" aria-label="GitHub 仓库" title="GitHub 仓库">
            ${icon("github", 17)}
          </a>
          <a class="btn btn-primary btn-sm header-cta" href="#/learn/${resume.id}">
            ${resumeLabel}
            ${icon("arrow-right", 15)}
          </a>
          <button class="icon-btn mobile-menu-btn" data-action="toggle-menu" aria-label="打开菜单" aria-expanded="false">
            ${icon("menu", 19)}
          </button>
        </div>
      </div>

      <div class="mobile-panel" id="mobile-panel">
        <a href="#/" class="${active("home")}">首页</a>
        <a href="#/atlas" class="${active("atlas")}">知识图谱</a>
        <a href="#/path" class="${active("path")}">Native Lab</a>
        <a href="#/projects" class="${active("projects")}">综合练习</a>
        <a href="#/playground" class="${active("playground")}">自由编译</a>
        <a href="#/interview" class="${active("interview")}">面试题库</a>
        <a href="#/progress" class="${active("progress")}">学习进度</a>
        <a href="${SITE.repo}" target="_blank" rel="noopener noreferrer">GitHub ${icon("arrow-up-right", 14)}</a>
        <div class="mobile-panel-foot">
          <span class="status-pill ${state.online ? "" : "is-offline"}"><span class="status-dot"></span>${state.online ? "在线沙箱可用" : "当前离线"}</span>
          <a class="btn btn-primary btn-sm" href="#/learn/${resume.id}">${resumeLabel}</a>
        </div>
      </div>
    </header>
  `;
}

function renderFooter() {
  return `
    <footer class="site-footer">
      <div class="footer-main">
        <div class="footer-brand">
          <a href="#/" class="brand">
            ${brandMark(34)}
            <span class="brand-copy">
              <span class="brand-word">NATIVE <b>ATLAS</b></span>
              <span class="brand-sub">CLIENT · NATIVE · EDGE AI</span>
            </span>
          </a>
          <p>从 C++ 与 Android Framework，到 KMP 与端侧 AI。<br />不是零散面经，而是一张可深入学习的技术地图。</p>
        </div>
        <div class="footer-column">
          <span class="footer-title">图谱</span>
          <a href="#/atlas">知识图谱</a>
          <a href="#/atlas?domain=android-app">Android App</a>
          <a href="#/atlas?domain=framework">Framework</a>
          <a href="#/atlas?domain=kotlin-cross">KMP / 跨端</a>
        </div>
        <div class="footer-column">
          <span class="footer-title">Native Lab</span>
          <a href="#/path">学习地图</a>
          <a href="#/playground">自由编译训练场</a>
          <a href="#/interview">面试题库</a>
          <a href="${SITE.repo}" target="_blank" rel="noopener noreferrer">GitHub 仓库</a>
        </div>
        <div class="footer-column">
          <span class="footer-title">运行环境</span>
          <span class="footer-muted">GCC 13.2 / Clang 17</span>
          <span class="footer-muted">C++20 · Wandbox</span>
          <span class="footer-muted">Android / KMP / Edge AI</span>
          <a href="${SITE.repo}/issues" target="_blank" rel="noopener noreferrer">反馈问题</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© ${new Date().getFullYear()} Native Atlas · Built for client engineers who want the whole map.</span>
        <span class="footer-local">${icon("lock", 13)} 进度与代码仅保存在你的浏览器</span>
      </div>
    </footer>
  `;
}

function renderHome() {
  const lab = completionStats();
  const atlas = atlasStats();
  const totalHours = Math.round((TOTAL_MINUTES + TOTAL_ATLAS_MINUTES) / 60);
  const totalInterviews = TOTAL_INTERVIEWS + TOTAL_ATLAS_INTERVIEWS;
  const resumeLab = getResumeLesson();
  const resumeTopic = getResumeTopic();
  const codeLines = ATLAS_HERO_CODE.split("\n");

  return `
    <div class="page home-page">
      <section class="hero atlas-home-hero">
        <div class="hero-grid-overlay" aria-hidden="true"></div>
        <div class="container hero-inner">
          <div class="hero-copy">
            <div class="eyebrow">
              <span class="live-dot"></span>
              <span>${TOTAL_ATLAS_TOPICS} 个 Atlas 章节 · ${LESSONS.length} 个 Native Lab · ${totalInterviews} 道面试题</span>
            </div>
            <h1>
              把客户端技术<br />
              <span class="gradient-text">连成一张地图</span>
            </h1>
            <p class="hero-lead">
              从 C++、Android App、Jetpack Compose、Android Framework，到网络、IO/数据库、
              KMP/跨端与端侧 AI。不是零散面经，而是按招聘考察链路组织的知识图谱，
              每一块都能深入到原理、取舍和生产故障。
            </p>
            <div class="hero-actions">
              <a class="btn btn-primary btn-lg" href="#/atlas">
                探索知识图谱
                ${icon("arrow-right", 18)}
              </a>
              <a class="btn btn-ghost btn-lg" href="#/path">
                ${icon("code", 17)}
                进入 Native Lab
              </a>
            </div>
            <div class="hero-note">
              ${icon("check-circle", 15)}
              Native Lab 真实编译 · Atlas 章节化 · ${TOTAL_CHAPTER_CHECKS} 个知识点检查 · ${TOTAL_ATLAS_CAPSTONES} 个场景测试
            </div>
            <div class="hero-metrics">
              <div class="hero-metric">
                <strong>${TOTAL_ATLAS_TOPICS}</strong>
                <small>Atlas 章节</small>
              </div>
              <div class="hero-metric">
                <strong>${LESSONS.length}</strong>
                <small>Native Lab 关卡</small>
              </div>
              <div class="hero-metric">
                <strong>${totalInterviews}</strong>
                <small>面试追问</small>
              </div>
              <div class="hero-metric">
                <strong>${totalHours}<span>h</span></strong>
                <small>内容学习量</small>
              </div>
            </div>
          </div>

          <div class="hero-visual" aria-label="Native Atlas 知识地图示意">
            <div class="orbit-chip chip-cpp">ANDROID</div>
            <div class="orbit-chip chip-ndk">JETPACK</div>
            <div class="orbit-chip chip-neon">KMP</div>
            <div class="orbit-chip chip-int8">EDGE AI</div>
            <div class="terminal-window">
              <div class="terminal-bar">
                <span class="window-dots"><i></i><i></i><i></i></span>
                <span class="terminal-file">atlas.map</span>
                <span class="terminal-lang">ATLAS</span>
              </div>
              <div class="terminal-code">
                <div class="code-lines">
                  ${codeLines
                    .map(
                      (line, index) => `
                    <div class="code-line">
                      <span class="line-no">${String(index + 1).padStart(2, "0")}</span>
                      <span class="line-code">${highlightCpp(line)}</span>
                    </div>`,
                    )
                    .join("")}
                </div>
              </div>
              <div class="terminal-output">
                <div class="terminal-output-head">
                  <span><span class="status-dot"></span> map compiled</span>
                  <span>7 domains</span>
                </div>
                <div class="terminal-output-code">
                  <span class="prompt">$</span> atlas --summary<br />
                  <span class="out">atlas topics: ${TOTAL_ATLAS_TOPICS}</span><br />
                  <span class="out">native labs: ${LESSONS.length}</span><br />
                  <span class="out">interview Qs: ${totalInterviews}</span>
                </div>
                <div class="terminal-test-row">
                  <span class="test-passed">${icon("check", 13)} 7 domains connected</span>
                  <span class="terminal-pulse"></span>
                </div>
              </div>
            </div>
            <div class="hero-float-card">
              <span class="float-icon">${icon("globe", 15)}</span>
              <span><strong>不是单科站点</strong><small>客户端技术全景</small></span>
            </div>
          </div>
        </div>
        <div class="container skill-strip">
          <span class="skill-strip-label">COVERAGE</span>
          <div class="skill-tags">
            <span>C++</span><span>Android App</span><span>Jetpack Compose</span><span>Framework</span>
            <span>Binder</span><span>WMS</span><span>Network</span><span>HTTP/3</span>
            <span>SQLite</span><span>KMP</span><span>Compose Multiplatform</span><span>Edge AI</span>
          </div>
        </div>
      </section>

      <section class="section atlas-section" id="atlas">
        <div class="container">
          <div class="section-heading split-heading">
            <div>
              <div class="section-label"><span>01</span> KNOWLEDGE ATLAS</div>
              <h2>七个领域，一张面试地图</h2>
              <p>
                ${TOTAL_ATLAS_TOPICS} 个章节、${TOTAL_ATLAS_INTERVIEWS} 道面试追问。
                从应用层、Jetpack 到 Framework，从协议、数据库到 KMP 与端侧推理。
              </p>
            </div>
            <div class="section-side-note">
              <span class="big-number">${atlas.pct}%</span>
              <span>Atlas 掌握进度</span>
              <div class="mini-progress"><i style="width:${atlas.pct}%"></i></div>
            </div>
          </div>
          <div class="atlas-domain-grid home-domain-grid">
            ${ATLAS_DOMAINS.map((domain) => renderAtlasDomainCard(domain, true)).join("")}
          </div>
          <div class="atlas-section-foot">
            <span>${icon("book-open", 15)} Android 相关章节：5 个知识点检查 + 6 道面试追问 + 综合自测。</span>
            <a class="text-link" href="#/atlas">打开完整图谱 ${icon("arrow-right", 15)}</a>
          </div>
        </div>
      </section>

      <section class="section curriculum-section" id="native-lab">
        <div class="container">
          <div class="section-heading split-heading">
            <div>
              <div class="section-label"><span>02</span> NATIVE LAB</div>
              <h2>${LESSONS.length} 个能编译的 Native 关卡</h2>
              <p>
                C++ Primer 的语言深度 × 《程序员的自我修养》的系统视角。
                每关都有真实编译器、自动测试、逐行 diff、自测和面试口述。
              </p>
            </div>
            <div class="section-side-note">
              <span class="big-number">${lab.pct}%</span>
              <span>Native Lab 进度</span>
              <div class="mini-progress"><i style="width:${lab.pct}%"></i></div>
            </div>
          </div>
          <div class="track-grid compact-track-grid">
            ${TRACKS.map((track) => renderTrackCard(track, true)).join("")}
          </div>
          <div class="path-footer">
            <div class="path-footer-line"></div>
            <div class="path-footer-copy">
              <span class="mono">LAB END STATE</span>
              <strong>能写、能编译、能定位瓶颈、能解释每一次优化。</strong>
            </div>
            <a href="#/path" class="text-link">打开完整 Native Lab ${icon("arrow-right", 15)}</a>
          </div>
        </div>
      </section>

      <section class="section interview-promo-section">
        <div class="container">
          <div class="interview-promo">
            <div class="interview-promo-copy">
              <div class="section-label"><span>03</span> INTERVIEW BANK</div>
              <h2>${totalInterviews} 道面试追问，先口述再展开</h2>
              <p>按领域筛选、关键词搜索。覆盖 C++、Android、Framework、网络、数据库、KMP 与端侧 AI。</p>
              <a class="btn btn-primary" href="#/interview">打开面试题库 ${icon("arrow-up-right", 16)}</a>
            </div>
            <div class="interview-promo-list">
              <span>Binder 线程池 / AMS 启动 / WMS 渲染</span>
              <span>Compose 重组 / Snapshot / 稳定性</span>
              <span>HTTP/3 / QUIC / TLS 1.3 / 弱网</span>
              <span>SQLite WAL / 索引 / Room 迁移</span>
              <span>KMP expect/actual / iOS interop</span>
              <span>量化 / KV Cache / NNAPI / NPU</span>
            </div>
          </div>
        </div>
      </section>

      <section class="section loop-section">
        <div class="container">
          <div class="section-heading">
            <div class="section-label"><span>04</span> THE LOOP</div>
            <h2>学习闭环，不是看完就算</h2>
            <p>每个章节都遵循同一个节奏：理解、自测、口述、动手、对照、复盘。</p>
          </div>
          <div class="loop-grid">
            <article class="loop-card">
              <span class="loop-index">01</span>
              <span class="loop-icon">${icon("book-open", 22)}</span>
              <h3>读得懂</h3>
              <p>机制、边界、失败模式、工程取舍一次讲清，再进入面试追问。</p>
              <span class="loop-tag">CONCEPT</span>
            </article>
            <article class="loop-card">
              <span class="loop-index">02</span>
              <span class="loop-icon">${icon("code", 22)}</span>
              <h3>写得出</h3>
              <p>Native Lab 提供真实编译器和自动测试；Atlas 提供代码阅读与系统推理。</p>
              <span class="loop-tag">PRACTICE</span>
            </article>
            <article class="loop-card">
              <span class="loop-index">03</span>
              <span class="loop-icon">${icon("diff", 22)}</span>
              <h3>讲得清</h3>
              <p>合上答案口述面试题，再用预期/实际输出 diff 验证代码行为。</p>
              <span class="loop-tag">INTERVIEW</span>
            </article>
          </div>
        </div>
      </section>

      <section class="section final-cta-section">
        <div class="container">
          <div class="final-cta">
            <div class="final-cta-orbit" aria-hidden="true"></div>
            <span class="section-label centered"><span>05</span> START HERE</span>
            <h2>下一步，<br /><span class="gradient-text">选一张地图。</span></h2>
            <p>想补系统知识就进 Atlas；想写代码、跑测试就进 Native Lab。</p>
            <div class="hero-actions centered">
              <a class="btn btn-primary btn-lg" href="#/atlas/${resumeTopic.id}">继续 Atlas ${icon("arrow-right", 17)}</a>
              <a class="btn btn-ghost btn-lg" href="#/learn/${resumeLab.id}">继续 Native Lab ${icon("code", 16)}</a>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}


function projectStats() {
  const completed = MODULE_PROJECTS.filter((project) => store.isCompleted(project.id)).length;
  return { completed, total: MODULE_PROJECTS.length, pct: percent(completed, MODULE_PROJECTS.length) };
}

function renderProjectCard(project) {
  const module = MODULE_INDEX.get(project.moduleId);
  const track = module?.track || getTrack(project.trackId);
  const done = store.isCompleted(project.id);
  return `
    <a class="project-card track-${track.id} ${done ? "is-done" : ""}" href="#/project/${project.id}">
      <div class="project-card-top">
        <span class="project-track">${track.code}</span>
        <span class="project-state">${done ? "已完成" : `${project.exercise.tests.length} tests`}</span>
      </div>
      <h3>${escapeHtml(project.title)}</h3>
      <p>${escapeHtml(project.subtitle)}</p>
      <div class="project-card-foot">
        <span>${escapeHtml(module?.title || "模块综合")}</span>
        <span>${project.minutes} min ${icon("arrow-right", 13)}</span>
      </div>
    </a>
  `;
}

function renderProjectsPage() {
  const stats = projectStats();
  return `
    <div class="page projects-page">
      <section class="compact-hero projects-hero">
        <div class="container">
          <div class="section-label"><span>MODULE PROJECTS</span> ${MODULE_PROJECTS.length} PROJECTS</div>
          <h1>把一个大章节，做成一个完整程序</h1>
          <p>
            每个 Native Lab 模块结束后的综合大练习。不是单点语法，而是把该模块的多章知识组合起来：
            读入、建模、算法、边界、错误处理、输出，一次交付。
          </p>
          <div class="bank-stats">
            <span><strong>${stats.completed}</strong> / ${stats.total} 已完成</span>
            <span><strong>${MODULE_PROJECTS.length}</strong> 模块项目</span>
            <span><strong>${TOTAL_PROJECT_TESTS}</strong> 项目综合测试</span>
          </div>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#/project/project-core-language">从语言基础开始 ${icon("arrow-right", 15)}</a>
            <a class="btn btn-ghost" href="#/path">${icon("compass", 15)} 返回课程地图</a>
          </div>
        </div>
      </section>
      <div class="container projects-content">
        <div class="project-grid">
          ${MODULE_PROJECTS.map(renderProjectCard).join("")}
        </div>
      </div>
    </div>
  `;
}

function renderPathPage() {
  const stats = completionStats();
  const resume = getResumeLesson();
  return `
    <div class="page lab-page">
      <section class="compact-hero lab-hero">
        <div class="container">
          <div class="section-label"><span>NATIVE LAB</span> ${LESSONS.length} CHAPTERS</div>
          <h1>把 C++ 与 Native 写进手里</h1>
          <p>
            ${LESSONS.length} 个可编译关卡，${TOTAL_TESTS} 个自动测试，${TOTAL_QUIZZES} 道自测，
            ${TOTAL_INTERVIEWS} 道面试追问。覆盖 C++ Primer 语义、ELF/链接加载、
            Android NDK/JNI 与端侧推理。
          </p>
          <div class="bank-stats">
            <span><strong>${stats.completed}</strong> / ${stats.total} 已完成</span>
            <span><strong>${TOTAL_TESTS}</strong> 自动测试</span>
            <span><strong>${TOTAL_INTERVIEWS}</strong> 面试题</span>
            <span><strong>${MODULE_PROJECTS.length}</strong> 模块综合项目</span>
            <span><strong>${TOTAL_PROJECT_TESTS}</strong> 项目综合测试</span>
            <span><strong>${Math.round(TOTAL_MINUTES / 60)}</strong> 小时</span>
          </div>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#/learn/${resume.id}">${stats.completed ? "继续学习" : "从第一章开始"} ${icon("arrow-right", 16)}</a>
            <a class="btn btn-ghost" href="#/projects">${icon("trophy", 15)} 18 个模块综合练习</a>
            <a class="btn btn-ghost" href="#/playground">${icon("terminal", 15)} 自由编译</a>
          </div>
        </div>
      </section>
      <div class="container lab-content">
        <div class="track-grid">
          ${TRACKS.map((track) => renderTrackCard(track, false)).join("")}
        </div>
      </div>
    </div>
  `;
}

function renderAtlasDomainCard(domain, compact) {
  const stats = atlasDomainStats(domain.id);
  const modules = ATLAS_MODULES_BY_DOMAIN.get(domain.id) || [];
  const topics = ATLAS_TOPICS_BY_DOMAIN.get(domain.id) || [];
  return `
    <article class="atlas-domain-card atlas-${domain.id}">
      <div class="atlas-domain-top">
        <span class="atlas-domain-icon">${icon(domain.icon, 21)}</span>
        <span class="atlas-domain-code">${domain.code}</span>
        <span class="atlas-domain-range">${domain.range}</span>
      </div>
      <h3>${domain.title}</h3>
      <p class="atlas-domain-tagline">${domain.tagline}</p>
      <p class="atlas-domain-description">${domain.description}</p>
      <div class="atlas-domain-progress">
        <div class="track-progress-head"><span>${stats.completed} / ${stats.total} mastered</span><strong>${stats.pct}%</strong></div>
        <div class="progress-track"><i style="width:${stats.pct}%"></i></div>
      </div>
      <div class="atlas-domain-checkline"><span>${icon("target", 12)} ${atlasDomainCheckCount(domain.id)} 个知识点检查</span><span>${modules.length} 个模块</span></div>
      <div class="atlas-domain-modules">
        ${modules.map((module) => `<div><span>${module.title}</span><span>${module.topics.length} 章节</span></div>`).join("")}
      </div>
      ${compact ? "" : `<div class="atlas-domain-topics">${topics.map((topic) => `<a href="#/atlas/${topic.id}">${topic.title}</a>`).join("")}</div>`}
      <a class="atlas-domain-link" href="#/atlas/${topics[0]?.id || ""}">进入领域 ${icon("arrow-right", 14)}</a>
    </article>
  `;
}

function renderAtlasPage() {
  const stats = atlasStats();
  const resume = getResumeTopic();
  const totalQuestions = TOTAL_ATLAS_INTERVIEWS;
  return `
    <div class="page atlas-page">
      <section class="compact-hero atlas-hero">
        <div class="container">
          <div class="section-label"><span>KNOWLEDGE ATLAS</span> ${ATLAS_DOMAINS.length} DOMAINS</div>
          <h1>客户端技术，一张图讲透</h1>
          <p>
            ${TOTAL_ATLAS_TOPICS} 个面试级章节，覆盖 Android App、Jetpack Compose、Framework、
            网络、IO/数据库、Kotlin/KMP/跨端与端侧 AI。每个章节都有机制、取舍、故障与面试追问。
          </p>
          <div class="bank-stats">
            <span><strong>${TOTAL_ATLAS_TOPICS}</strong> 章节</span>
            <span><strong>${totalQuestions}</strong> 面试题</span>
            <span><strong>${TOTAL_ATLAS_QUIZZES}</strong> 综合自测</span>
            <span><strong>${TOTAL_CHAPTER_CHECKS}</strong> 知识点检查</span>
            <span><strong>${TOTAL_ATLAS_CAPSTONES}</strong> 场景测试</span>
            <span><strong>${Math.round(TOTAL_ATLAS_MINUTES / 60)}</strong> 小时</span>
          </div>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#/atlas/${resume.id}">${stats.completed ? "继续 Atlas" : "从第一个章节开始"} ${icon("arrow-right", 16)}</a>
            <a class="btn btn-ghost" href="#/interview">${icon("terminal", 15)} 面试题库</a>
          </div>
        </div>
      </section>

      <div class="container atlas-container">
        <div class="atlas-toolbar">
          <div class="atlas-filters" role="group" aria-label="按领域筛选">
            <button class="atlas-filter is-active" data-action="filter-atlas" data-domain="all">全部</button>
            ${ATLAS_DOMAINS.map((domain) => `<button class="atlas-filter" data-action="filter-atlas" data-domain="${domain.id}">${domain.title}</button>`).join("")}
          </div>
          <label class="bank-search atlas-search">
            ${icon("search", 15)}
            <input id="atlas-search" type="search" placeholder="搜索章节、机制或面试题..." autocomplete="off" aria-label="搜索 Atlas 章节" />
          </label>
        </div>
        <div class="bank-meta"><span id="atlas-visible-count">${TOTAL_ATLAS_TOPICS}</span> 个章节</div>
        <div class="atlas-sections" id="atlas-sections">
          ${ATLAS_DOMAINS.map((domain) => renderAtlasDomainSection(domain)).join("")}
        </div>
        <div class="empty-state bank-empty" id="atlas-empty" hidden>
          <div class="empty-icon">${icon("search", 22)}</div>
          <strong>没有匹配的章节</strong>
          <p>换一个关键词，或切换到其他领域。</p>
        </div>
        <div class="atlas-sources">
          <div><span class="mono">面经与资料参考</span><p>内容为基于公开面经主题的原创整理，不复制原文；具体 API 与版本行为以官方文档和源码为准。</p></div>
          <div class="atlas-source-links">
            <a href="https://developer.android.com/courses?hl=zh-cn" target="_blank" rel="noopener noreferrer">Android 官方课程 ↗</a>
            <a href="https://developer.android.com/courses/android-basics-compose/course?hl=zh-cn" target="_blank" rel="noopener noreferrer">Compose 基础课程 ↗</a>
            <a href="https://juejin.cn/post/7517945367796138047" target="_blank" rel="noopener noreferrer">Android 面试总结 ↗</a>
            <a href="https://cloud.tencent.com.cn/developer/article/2498543" target="_blank" rel="noopener noreferrer">Framework 高频题 ↗</a>
            <a href="https://developer.cloud.tencent.com/article/2495792" target="_blank" rel="noopener noreferrer">渲染/Binder 面经 ↗</a>
            <a href="https://developer.android.com/topic/performance/sqlite-performance-best-practices" target="_blank" rel="noopener noreferrer">SQLite 最佳实践 ↗</a>
            <a href="https://kotlinlang.org/docs/multiplatform.html" target="_blank" rel="noopener noreferrer">KMP 文档 ↗</a>
            <a href="https://ai.google.dev/edge/litert" target="_blank" rel="noopener noreferrer">LiteRT / 端侧 AI ↗</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderAtlasDomainSection(domain) {
  const modules = ATLAS_MODULES_BY_DOMAIN.get(domain.id) || [];
  const stats = atlasDomainStats(domain.id);
  return `
    <section class="atlas-domain-section atlas-${domain.id}" data-domain="${domain.id}">
      <div class="atlas-domain-section-head">
        <span class="atlas-domain-icon">${icon(domain.icon, 22)}</span>
        <div>
          <div class="atlas-domain-code">${domain.code} · ${domain.range}</div>
          <h2>${domain.title}</h2>
          <p>${domain.description}</p>
        </div>
        <div class="atlas-domain-section-progress">
          <strong>${stats.pct}%</strong>
          <span>${stats.completed} / ${stats.total} 已掌握</span>
          <span>${atlasDomainCheckCount(domain.id)} 个知识点检查</span>
        </div>
      </div>
      <div class="atlas-module-grid">
        ${modules
          .map(
            (module) => `
          <div class="atlas-module-card">
            <div class="atlas-module-head"><span>${module.title}</span><span>${module.topics.length} 章 · ${moduleCheckCount(module)} 检查</span></div>
            ${module.topics
              .map(
                (topic) => `
              <a class="atlas-topic-row ${isTopicCompleted(topic.id) ? "is-done" : ""}" href="#/atlas/${topic.id}" data-domain="${domain.id}" data-text="${escapeAttr(`${topic.title} ${topic.subtitle} ${topic.tags.join(" ")}`.toLowerCase())}">
                <span class="atlas-topic-order">${pad(topic.order)}</span>
                <span class="atlas-topic-copy"><strong>${topic.title}</strong><small>${topic.subtitle}</small></span>
                <span class="atlas-topic-minutes">${topic.minutes}m</span>
                ${isTopicCompleted(topic.id) ? icon("check", 13) : icon("chevron-right", 13)}
              </a>`,
              )
              .join("")}
          </div>`,
          )
          .join("")}
      </div>
    </section>
  `;
}

function filterAtlasTopics() {
  const active = document.querySelector(".atlas-filter.is-active")?.dataset.domain || "all";
  const query = (document.getElementById("atlas-search")?.value || "").trim().toLowerCase();
  let visible = 0;
  document.querySelectorAll(".atlas-domain-section").forEach((section) => {
    let sectionVisible = 0;
    section.querySelectorAll(".atlas-topic-row").forEach((row) => {
      const matchDomain = active === "all" || row.dataset.domain === active;
      const matchText = !query || (row.dataset.text || "").includes(query);
      const show = matchDomain && matchText;
      row.hidden = !show;
      if (show) {
        sectionVisible += 1;
        visible += 1;
      }
    });
    section.hidden = sectionVisible === 0;
  });
  const count = document.getElementById("atlas-visible-count");
  if (count) count.textContent = String(visible);
  const empty = document.getElementById("atlas-empty");
  if (empty) empty.hidden = visible !== 0;
}

function chapterLevel(index, total) {
  if (total <= 1) return "基础 → 深入";
  if (total === 2) return index === 0 ? "基础" : "深入";
  if (total === 3) return ["基础", "机制", "故障"][index] || "深入";
  return ["基础", "机制", "故障", "取舍"][index] || "深入";
}

function renderAtlasDiagram(topic) {
  const diagram = getTopicDiagram(topic);
  return `
    <figure class="atlas-diagram" aria-label="${escapeAttr(diagram.title)}">
      <div class="atlas-diagram-head">
        <span class="mono">DIAGRAM · ${escapeHtml(diagram.label)}</span>
        <span>${escapeHtml(diagram.title)}</span>
      </div>
      <div class="diagram-flow">
        ${diagram.nodes
          .map(
            (node, index) => `
          <div class="diagram-node"><span>${pad(index + 1)}</span><strong>${escapeHtml(node)}</strong></div>
          ${index < diagram.nodes.length - 1 ? `<span class="diagram-arrow" aria-hidden="true">→</span>` : ""}`,
          )
          .join("")}
      </div>
      <figcaption><strong>${escapeHtml(diagram.title)}</strong><span>${escapeHtml(diagram.note)}</span></figcaption>
    </figure>
  `;
}

function renderLearningLadder(chapterCount, checkCount) {
  return `
    <div class="learning-ladder">
      <span class="learning-ladder-label">由浅入深</span>
      <span class="learning-step"><b>01</b> 建立模型</span>
      <span class="learning-arrow">→</span>
      <span class="learning-step"><b>02</b> 看运行机制</span>
      <span class="learning-arrow">→</span>
      <span class="learning-step"><b>03</b> 找故障点</span>
      <span class="learning-arrow">→</span>
      <span class="learning-step"><b>04</b> 做工程取舍</span>
      <span class="learning-count">${chapterCount} 节 · ${checkCount} 个检查</span>
    </div>
  `;
}

function capstoneQuestionKey(topicId, index) {
  return `capstone:${topicId}:${index}`;
}

function isCapstoneQuestionDone(topicId, index) {
  return store.isCompleted(capstoneQuestionKey(topicId, index));
}

function capstoneScore(topicId) {
  const capstone = getAtlasCapstone(topicId);
  if (!capstone) return { done: 0, total: 0 };
  return {
    done: capstone.questions.filter((_, index) => isCapstoneQuestionDone(topicId, index)).length,
    total: capstone.questions.length,
  };
}

function completedCapstoneCount() {
  return Object.keys(store.getState().completed).filter((key) => /^capstone:[^:]+$/.test(key)).length;
}

function renderAtlasCapstone(topic) {
  const capstone = getAtlasCapstone(topic.id);
  if (!capstone) return "";
  const score = capstoneScore(topic.id);
  return `
    <section class="capstone-section" id="capstone">
      <div class="capstone-topline">
        <div class="section-label"><span>04</span> CAPSTONE · SCENARIO</div>
        <div class="capstone-score" id="capstone-score">${score.done} / ${score.total}</div>
      </div>
      <div class="capstone-heading">
        <div>
          <h2>把本章知识放进一个真实场景</h2>
          <p>不是复述概念，而是让你判断现场、做取舍、给出验证指标。三题都答对，才算通过综合测试。</p>
        </div>
        <span class="quiz-progress">${score.total} QUESTIONS</span>
      </div>
      <div class="capstone-scenario">
        <div class="capstone-scenario-label">SCENARIO</div>
        <h3>${escapeHtml(capstone.title)}</h3>
        <p>${escapeHtml(capstone.scenario)}</p>
      </div>
      <div class="capstone-questions">
        ${capstone.questions
          .map((question, questionIndex) => {
            const done = isCapstoneQuestionDone(topic.id, questionIndex);
            return `
          <article class="capstone-question ${done ? "is-done" : ""}" data-capstone-card="${topic.id}-${questionIndex}">
            <div class="capstone-question-head"><span>QUESTION ${pad(questionIndex + 1)}</span><span>${done ? "已通过" : "综合判断"}</span></div>
            <p class="capstone-question-q">${escapeHtml(question.q)}</p>
            <div class="capstone-options">
              ${question.options
                .map(
                  (option, optionIndex) => `
                <button class="capstone-option ${done && optionIndex === question.answer ? "is-correct" : ""}" data-action="answer-capstone" data-topic="${topic.id}" data-question="${questionIndex}" data-option="${optionIndex}" ${done ? "disabled" : ""}>
                  <span class="option-key">${String.fromCharCode(65 + optionIndex)}</span>
                  <span>${escapeHtml(option)}</span>
                </button>`,
                )
                .join("")}
            </div>
            <div class="capstone-feedback ${done ? "is-visible" : ""}" id="capstone-feedback-${topic.id}-${questionIndex}">
              ${done ? `<strong>${icon("check-circle", 14)} 通过</strong><p>${escapeHtml(question.explanation)}</p>` : ""}
            </div>
          </article>`;
          })
          .join("")}
      </div>
    </section>
  `;
}

function answerCapstone(topicId, questionIndex, optionIndex) {
  const topic = getAtlasTopic(topicId);
  const capstone = getAtlasCapstone(topicId);
  if (!topic || !capstone) return;
  const question = capstone.questions[questionIndex];
  if (!question || isCapstoneQuestionDone(topicId, questionIndex)) return;
  const card = document.querySelector(`[data-capstone-card="${topicId}-${questionIndex}"]`);
  const feedback = document.getElementById(`capstone-feedback-${topicId}-${questionIndex}`);
  if (!card) return;
  if (optionIndex !== question.answer) {
    const chosen = card.querySelector(`[data-option="${optionIndex}"]`);
    if (chosen) chosen.classList.add("is-wrong");
    if (feedback) {
      feedback.classList.add("is-visible", "is-error");
      feedback.innerHTML = `<strong>${icon("x", 14)} 再想一步</strong><p>${escapeHtml(question.explanation)}</p>`;
    }
    return;
  }
  store.markCompleted(capstoneQuestionKey(topicId, questionIndex));
  card.classList.add("is-done");
  card.querySelectorAll(".capstone-option").forEach((button, index) => {
    button.disabled = true;
    if (index === question.answer) button.classList.add("is-correct");
  });
  if (feedback) {
    feedback.classList.remove("is-error");
    feedback.classList.add("is-visible");
    feedback.innerHTML = `<strong>${icon("check-circle", 14)} 通过</strong><p>${escapeHtml(question.explanation)}</p>`;
  }
  const score = capstoneScore(topicId);
  const scoreNode = document.getElementById("capstone-score");
  if (scoreNode) scoreNode.textContent = `${score.done} / ${score.total}`;
  if (score.done === score.total) {
    store.markCompleted(`capstone:${topicId}`);
    showToast("综合能力测试通过。", "success", 2200);
  }
}

function buildAtlasChapters(topic) {
  const chapters = [];
  let current = null;
  const intro = [];
  for (const block of topic.sections) {
    if (block.type === "h" && !block.sub) {
      current = { title: block.text, blocks: [] };
      chapters.push(current);
    } else if (current) {
      current.blocks.push(block);
    } else {
      intro.push(block);
    }
  }
  if (!chapters.length) {
    chapters.push({ title: "核心知识", blocks: intro });
  } else if (intro.length) {
    chapters[0].blocks = [...intro, ...chapters[0].blocks];
  }
  return chapters;
}

function chapterCheckKey(topicId, keyPoint) {
  return `check:${topicId}:${keyPoint}`;
}

function isChapterCheckDone(topicId, keyPoint) {
  return store.isCompleted(chapterCheckKey(topicId, keyPoint));
}

function completedChapterCheckCount() {
  return Object.keys(store.getState().completed).filter((key) => key.startsWith("check:")).length;
}

function chapterChecksFor(topicId, chapterIndex) {
  return getChapterChecks(topicId)
    .filter((check) => check.chapter === chapterIndex)
    .sort((a, b) => a.keyPoint - b.keyPoint);
}

function chapterCheckProgress(topicId, chapterIndex) {
  const checks = chapterChecksFor(topicId, chapterIndex);
  return {
    total: checks.length,
    done: checks.filter((check) => isChapterCheckDone(topicId, check.keyPoint)).length,
  };
}

function renderChapterCheck(topic, check) {
  const done = isChapterCheckDone(topic.id, check.keyPoint);
  const feedbackId = `check-feedback-${topic.id}-${check.keyPoint}`;
  const code = check.code
    ? `<pre class="chapter-check-code"><code>${escapeHtml(check.code)}</code></pre>`
    : "";
  return `
    <div class="chapter-check ${done ? "is-done" : ""}" id="check-${topic.id}-${check.keyPoint}" data-check-card="${topic.id}-${check.keyPoint}">
      <div class="chapter-check-head">
        <span>${check.kind === "integration" ? `CHECK ${pad(check.keyPoint + 1)}` : `CHECK ${pad(check.keyPoint + 1)}`}</span>
        <span>${check.kind === "integration" ? `综合检查 ${check.keyPoint - 4} / ${Math.max(1, getChapterChecks(topic.id).length - 5)}` : `KEY POINT ${check.keyPoint + 1} / 5`}</span>
      </div>
      <p class="chapter-check-q">${escapeHtml(check.q)}</p>
      ${code}
      <div class="chapter-check-options">
        ${check.options
          .map(
            (option, index) => `
          <button class="chapter-check-option ${done && index === check.answer ? "is-correct" : ""}" data-action="answer-chapter-check" data-topic="${topic.id}" data-keypoint="${check.keyPoint}" data-option="${index}" ${done ? "disabled" : ""}>
            <span class="option-key">${String.fromCharCode(65 + index)}</span>
            <span>${escapeHtml(option)}</span>
          </button>`,
          )
          .join("")}
      </div>
      <div class="chapter-check-feedback ${done ? "is-visible" : ""}" id="${feedbackId}">
        ${done ? `<strong>${icon("check-circle", 14)} 已答对</strong><p>${escapeHtml(check.explanation)}</p>` : ""}
      </div>
    </div>
  `;
}

function splitChapterBlocks(blocks, count) {
  if (!count) return [blocks];
  const size = Math.ceil(blocks.length / count);
  return Array.from({ length: count }, (_, index) => blocks.slice(index * size, (index + 1) * size));
}

function renderAtlasChapter(topic, chapter, index, total) {
  const checks = chapterChecksFor(topic.id, index);
  const progress = chapterCheckProgress(topic.id, index);
  const complete = checks.length > 0 && progress.done === checks.length;
  return `
    <details class="chapter-card ${complete ? "is-complete" : ""}" id="chapter-${topic.id}-${index}" data-chapter-card="${topic.id}-${index}" ${index === 0 ? "open" : ""}>
      <summary class="chapter-summary">
        <span class="chapter-number">${pad(index + 1)}</span>
        <span class="chapter-summary-copy">
          <strong>${escapeHtml(chapter.title)}</strong>
          <small>${chapterLevel(index, total)} · ${checks.length ? `${progress.done} / ${checks.length} 个知识点检查` : "本章知识块"}</small>
        </span>
        <span class="chapter-summary-state">
          ${checks.length ? `<span data-chapter-progress="${topic.id}-${index}">${progress.done}/${checks.length}</span>` : ""}
          ${icon(complete ? "check-circle" : "chevron-down", 15)}
        </span>
      </summary>
      <div class="chapter-content">
        ${
          checks.length
            ? `<div class="chapter-practice-head">
                <span>${icon("target", 14)} 边读边检查</span>
                <span>${checks.length} 个知识点 · 即时反馈</span>
              </div>
              ${splitChapterBlocks(chapter.blocks, checks.length)
                .map(
                  (blocks, segmentIndex) => `
                <div class="chapter-segment">
                  ${renderConcepts({ id: `${topic.id}-chapter-${index}-${segmentIndex}`, concepts: blocks, deepDive: [] })}
                </div>
                ${checks[segmentIndex] ? renderChapterCheck(topic, checks[segmentIndex]) : ""}`,
                )
                .join("")}`
            : `<div class="chapter-prose">${renderConcepts({ id: `${topic.id}-chapter-${index}`, concepts: chapter.blocks, deepDive: [] })}</div>`
        }
      </div>
    </details>
  `;
}

function renderAtlasChapterNav(topic, chapters) {
  return `
    <nav class="chapter-toc" aria-label="本章目录">
      <div class="chapter-toc-head">
        <span>${icon("book-open", 14)} 本章目录</span>
        <span>${chapters.length} 节 · ${getChapterChecks(topic.id).length} 个知识点检查</span>
      </div>
      <div class="chapter-toc-list">
        ${chapters
          .map((chapter, index) => {
            const progress = chapterCheckProgress(topic.id, index);
            return `<button class="chapter-toc-item" data-action="open-chapter" data-topic="${topic.id}" data-chapter="${index}">
              <span class="chapter-toc-index">${pad(index + 1)}</span>
              <span class="chapter-toc-title">${escapeHtml(chapter.title)}</span>
              <span class="chapter-toc-progress" data-toc-progress="${topic.id}-${index}">${progress.total ? `${progress.done}/${progress.total}` : "—"}</span>
            </button>`;
          })
          .join("")}
      </div>
    </nav>
  `;
}

function updateChapterProgress(topicId, chapterIndex) {
  const progress = chapterCheckProgress(topicId, chapterIndex);
  document.querySelectorAll(`[data-chapter-progress="${topicId}-${chapterIndex}"]`).forEach((node) => {
    node.textContent = `${progress.done}/${progress.total}`;
  });
  document.querySelectorAll(`[data-toc-progress="${topicId}-${chapterIndex}"]`).forEach((node) => {
    node.textContent = progress.total ? `${progress.done}/${progress.total}` : "—";
  });
  const card = document.querySelector(`[data-chapter-card="${topicId}-${chapterIndex}"]`);
  if (card && progress.total && progress.done === progress.total) {
    card.classList.add("is-complete");
    const state = card.querySelector(".chapter-summary-state .icon");
    if (state) state.outerHTML = icon("check-circle", 15);
    store.markCompleted(`chapter:${topicId}:${chapterIndex}`);
  }
  const all = getChapterChecks(topicId);
  const done = all.filter((check) => isChapterCheckDone(topicId, check.keyPoint)).length;
  document.querySelectorAll("[data-topic-check-progress]").forEach((node) => {
    node.textContent = `${done}/${all.length}`;
  });
}

function answerChapterCheck(topicId, keyPoint, option) {
  const topic = getAtlasTopic(topicId);
  if (!topic) return;
  const check = getChapterChecks(topicId).find((item) => item.keyPoint === keyPoint);
  if (!check || isChapterCheckDone(topicId, keyPoint)) return;
  const card = document.querySelector(`[data-check-card="${topicId}-${keyPoint}"]`);
  if (!card) return;
  const feedback = document.getElementById(`check-feedback-${topicId}-${keyPoint}`);
  if (option !== check.answer) {
    const chosen = card.querySelector(`[data-option="${option}"]`);
    if (chosen) chosen.classList.add("is-wrong");
    if (feedback) {
      feedback.classList.add("is-visible", "is-error");
      feedback.innerHTML = `<strong>${icon("x", 14)} 再想一步</strong><p>${escapeHtml(check.explanation)}</p>`;
    }
    return;
  }
  store.markCompleted(chapterCheckKey(topicId, keyPoint));
  card.classList.add("is-done");
  card.querySelectorAll(".chapter-check-option").forEach((button, index) => {
    button.disabled = true;
    if (index === check.answer) button.classList.add("is-correct");
  });
  if (feedback) {
    feedback.classList.remove("is-error");
    feedback.classList.add("is-visible");
    feedback.innerHTML = `<strong>${icon("check-circle", 14)} 答对了</strong><p>${escapeHtml(check.explanation)}</p>`;
  }
  const keypointState = document.querySelector(`[data-keypoint-state="${topicId}-${keyPoint}"]`);
  if (keypointState) keypointState.textContent = "已检查";
  updateChapterProgress(topicId, check.chapter);
  showToast("知识点检查通过。", "success", 1500);
}

function openAtlasChapter(topicId, chapterIndex) {
  const card = document.getElementById(`chapter-${topicId}-${chapterIndex}`);
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderAtlasTopicPage(topic) {
  const domain = getAtlasDomain(topic.domainId);
  const neighbors = getAtlasNeighbors(topic.id);
  const completed = isTopicCompleted(topic.id);
  const diff = difficultyMeta(topic.difficulty);
  const chapters = buildAtlasChapters(topic);
  const checks = getChapterChecks(topic.id);
  const checksDone = checks.filter((check) => isChapterCheckDone(topic.id, check.keyPoint)).length;
  const capstone = getAtlasCapstone(topic.id);

  return `
    <div class="page atlas-topic-page">
      <div class="container atlas-topic-layout">
        <article class="lesson-article atlas-topic-article">
          <div class="lesson-breadcrumb">
            <a href="#/">首页</a>${icon("chevron-right", 12)}
            <a href="#/atlas">${domain.title}</a>${icon("chevron-right", 12)}
            <span>${topic.module}</span>
          </div>
          <header class="lesson-hero">
            <div class="lesson-kicker">${domain.code} · ${topic.module} · CHAPTER ${pad(topic.order)}</div>
            <h1>${topic.title}</h1>
            <p class="lesson-subtitle">${topic.subtitle}</p>
            <div class="lesson-meta">
              <span class="difficulty ${diff.className}"><i></i>${diff.label}</span>
              <span>${icon("clock", 14)} ${topic.minutes} 分钟</span>
              <span>${icon("book-open", 14)} ${chapters.length} 节</span>
              ${checks.length ? `<span>${icon("target", 14)} ${checks.length} 个知识点检查</span>` : ""}
              <span>${icon("lightbulb", 14)} ${topic.quiz.length} 道综合自测</span>
              <span>${icon("terminal", 14)} ${topic.interview.length} 道面试</span>
              ${capstone ? `<span>${icon("target", 14)} ${capstone.questions.length} 道场景题</span>` : ""}
              <span class="lesson-state ${completed ? "is-done" : ""}" id="topic-state">${icon(completed ? "check-circle" : "flag", 14)}${completed ? "已掌握" : "待掌握"}</span>
            </div>
            <div class="lesson-tags">${topic.tags.map((tag) => `<span>${tag}</span>`).join("")}</div>
            <div class="keypoints-card">
              <div class="keypoints-icon">${icon("target", 20)}</div>
              <div><div class="objectives-eyebrow">KEY TAKEAWAYS · 5</div><h2>学完本章，必须能讲清</h2>
                <ul>${topic.keyPoints.map((point, index) => `<li><span class="keypoint-number">${pad(index + 1)}</span><span>${escapeHtml(point)}</span>${checks.length ? `<span class="keypoint-check-state" data-keypoint-state="${topic.id}-${index}">${isChapterCheckDone(topic.id, index) ? "已检查" : ""}</span>` : ""}</li>`).join("")}</ul>
              </div>
            </div>
          </header>

          ${renderAtlasDiagram(topic)}
          ${renderLearningLadder(chapters.length, checks.length)}

          <section class="chapter-section">
            <div class="section-heading split-heading compact chapter-section-head">
              <div>
                <div class="section-label"><span>01</span> CHAPTERS</div>
                <h2>按章节学，按知识点检查</h2>
                <p>每一节先讲机制，再用一道题确认自己真的理解了。答案与进度都会保存在本地。</p>
              </div>
              ${checks.length ? `<div class="chapter-total-progress"><strong data-topic-check-progress>${checksDone}/${checks.length}</strong><span>知识点检查</span></div>` : ""}
            </div>
            ${renderAtlasChapterNav(topic, chapters)}
            <div class="chapter-list">
              ${chapters.map((chapter, index) => renderAtlasChapter(topic, chapter, index, chapters.length)).join("")}
            </div>
          </section>

          ${renderQuiz(topic)}
          ${renderInterview(topic)}
          ${renderAtlasCapstone(topic)}

          <section class="mastery-section">
            <div><div class="section-label"><span>05</span> MASTERY</div><h2>能讲清每个知识点，才算掌握</h2><p>做完章节检查、综合自测、场景测试，再合上答案口述面试题，最后标记本章。</p></div>
            <button class="btn ${completed ? "btn-ghost" : "btn-primary"}" data-action="complete-topic" data-topic="${topic.id}">${completed ? "已掌握" : "标记本章已掌握"} ${icon(completed ? "check-circle" : "check", 16)}</button>
          </section>

          <nav class="lesson-pager" aria-label="章节翻页">
            ${neighbors.previous ? `<a class="pager-card previous" href="#/atlas/${neighbors.previous.id}"><span class="pager-label">${icon("arrow-left", 13)} PREVIOUS</span><strong>${neighbors.previous.title}</strong><small>${neighbors.previous.domainTitle} · ${neighbors.previous.module}</small></a>` : `<a class="pager-card previous" href="#/atlas"><span class="pager-label">${icon("arrow-left", 13)} BACK TO</span><strong>知识图谱</strong><small>选择其他领域</small></a>`}
            ${neighbors.next ? `<a class="pager-card next" href="#/atlas/${neighbors.next.id}"><span class="pager-label">NEXT ${icon("arrow-right", 13)}</span><strong>${neighbors.next.title}</strong><small>${neighbors.next.domainTitle} · ${neighbors.next.module}</small></a>` : `<a class="pager-card next" href="#/interview"><span class="pager-label">FINISH ${icon("arrow-right", 13)}</span><strong>去面试题库</strong><small>用口述检验掌握</small></a>`}
          </nav>
        </article>
      </div>
    </div>
  `;
}

function mountAtlasPage() {
  const domainId = state.route.domain;
  if (!domainId) return;
  const button = document.querySelector(`.atlas-filter[data-domain="${domainId}"]`);
  if (!button) return;
  document.querySelectorAll(".atlas-filter").forEach((item) => item.classList.remove("is-active"));
  button.classList.add("is-active");
  filterAtlasTopics();
}

function mountAtlasTopicPage() {
  const topic = ATLAS_TOPIC_MAP.get(state.route.id);
  if (!topic) return;
  state.lesson = topic;
}

function completeTopic(topicId) {
  const topic = getAtlasTopic(topicId);
  if (!topic) return;
  const key = atlasTopicKey(topicId);
  const already = store.isCompleted(key);
  if (!already) {
    store.markCompleted(key);
    celebrate();
    showToast("本章已标记为掌握。", "success", 2200);
  }
  const button = document.querySelector("[data-action='complete-topic']");
  if (button) {
    button.className = "btn btn-ghost";
    button.innerHTML = `已掌握 ${icon("check-circle", 16)}`;
  }
  const badge = document.getElementById("topic-state");
  if (badge) {
    badge.classList.add("is-done");
    badge.innerHTML = `${icon("check-circle", 14)} 已掌握`;
  }
}


function renderTrackCard(track, compact = false) {
  const lessons = LESSONS_BY_TRACK.get(track.id);
  const stats = trackStats(track);
  return `
    <article class="track-card track-${track.id}">
      <div class="track-top">
        <div class="track-icon">${icon(track.icon, 24)}</div>
        <div class="track-code">${track.code}</div>
        <span class="track-range">${track.range}</span>
      </div>
      <h3>${track.title}</h3>
      <p class="track-tagline">${track.tagline}</p>
      <p class="track-description">${track.description}</p>
      <div class="track-progress">
        <div class="track-progress-head">
          <span>${stats.completed} / ${stats.total} completed</span>
          <strong>${stats.pct}%</strong>
        </div>
        <div class="progress-track"><i style="width:${stats.pct}%"></i></div>
      </div>
      ${compact
        ? `<div class="track-compact-modules">
            ${(MODULES_BY_TRACK.get(track.id) || [])
              .map(
                (module) => `<div class="track-compact-module">
                  <span>${module.title}</span>
                  <span>${module.lessons.filter((item) => store.isCompleted(item.id)).length}/${module.lessons.length} 章</span>
                </div>`,
              )
              .join("")}
          </div>`
        : `<div class="track-modules">
            ${(MODULES_BY_TRACK.get(track.id) || [])
              .map(
                (module) => `
              <div class="track-module">
                <div class="track-module-head">
                  <span>${module.title}</span>
                  <span>${module.lessons.filter((item) => store.isCompleted(item.id)).length}/${module.lessons.length}</span>
                </div>
                ${module.lessons
                  .map((lesson) => {
                    const done = store.isCompleted(lesson.id);
                    return `
                      <a href="#/learn/${lesson.id}" class="track-lesson ${done ? "is-done" : ""}">
                        <span class="lesson-marker">${done ? icon("check", 12) : pad(lesson.order)}</span>
                        <span class="track-lesson-title">${lesson.title}</span>
                        <span class="track-lesson-time">${lesson.minutes}m</span>
                        ${icon("chevron-right", 13, "track-chevron")}
                      </a>
                    `;
                  })
                  .join("")}
                ${renderModuleProjectLink(module)}
              </div>`,
              )
              .join("")}
          </div>`}
      <div class="track-foot">
        <span>${formatMinutes(lessons.reduce((sum, l) => sum + l.minutes, 0))}</span>
        <a href="#/learn/${(lessons.find((l) => !store.isCompleted(l.id)) || lessons[0]).id}" class="text-link">
          进入阶段 ${icon("arrow-right", 14)}
        </a>
      </div>
    </article>
  `;
}

function renderLessonDiagram(lesson) {
  const diagram = getLessonDiagram(lesson);
  return `
    <figure class="atlas-diagram lesson-diagram" aria-label="${escapeAttr(diagram.title)}">
      <div class="atlas-diagram-head">
        <span class="mono">DIAGRAM · ${escapeHtml(diagram.label)}</span>
        <span>${escapeHtml(diagram.title)}</span>
      </div>
      <div class="diagram-flow">
        ${diagram.nodes
          .map(
            (node, index) => `
          <div class="diagram-node"><span>${pad(index + 1)}</span><strong>${escapeHtml(node)}</strong></div>
          ${index < diagram.nodes.length - 1 ? `<span class="diagram-arrow" aria-hidden="true">→</span>` : ""}`,
          )
          .join("")}
      </div>
      <figcaption><strong>${escapeHtml(diagram.title)}</strong><span>${escapeHtml(diagram.note)}</span></figcaption>
    </figure>
  `;
}

function renderLessonLadder(lesson) {
  const module = (MODULES_BY_TRACK.get(lesson.trackId) || []).find((item) => item.id === lesson.moduleId);
  const index = module ? module.lessons.findIndex((item) => item.id === lesson.id) + 1 : 0;
  const total = module?.lessons.length || 0;
  return `
    <div class="learning-ladder lesson-ladder">
      <span class="learning-ladder-label">本关闭环</span>
      <span class="learning-step"><b>01</b> 读概念</span>
      <span class="learning-arrow">→</span>
      <span class="learning-step"><b>02</b> 写代码</span>
      <span class="learning-arrow">→</span>
      <span class="learning-step"><b>03</b> 跑测试</span>
      <span class="learning-arrow">→</span>
      <span class="learning-step"><b>04</b> 讲原理</span>
      <span class="learning-count">${module?.title || "Native Lab"} · 第 ${index}/${total} 关</span>
    </div>
  `;
}


function renderModuleProjectLink(module) {
  const project = PROJECT_BY_MODULE.get(module.id);
  if (!project) return "";
  const done = store.isCompleted(project.id);
  return `
    <a class="module-project-link ${done ? "is-done" : ""}" href="#/project/${project.id}">
      <span class="module-project-icon">${icon(done ? "trophy" : "target", 17)}</span>
      <span class="module-project-copy">
        <strong>模块综合大练习</strong>
        <span>${escapeHtml(project.title)}</span>
      </span>
      <span class="module-project-meta">${project.exercise.tests.length} tests ${icon("arrow-right", 14)}</span>
    </a>
  `;
}

function renderModuleProjectCTA(lesson) {
  const module = MODULE_BY_LESSON.get(lesson.id);
  if (!module || module.lessons[module.lessons.length - 1]?.id !== lesson.id) return "";
  const project = PROJECT_BY_MODULE.get(module.id);
  if (!project) return "";
  const done = store.isCompleted(project.id);
  return `
    <section class="module-project-cta ${done ? "is-done" : ""}">
      <div class="module-project-cta-icon">${icon(done ? "check-circle" : "trophy", 24)}</div>
      <div>
        <div class="section-label"><span>MODULE PROJECT</span> ${module.title}</div>
        <h2>${done ? "模块综合项目已完成" : "最后一道关卡：模块综合大练习"}</h2>
        <p>${escapeHtml(project.subtitle)} 把本模块的知识点串成一个完整程序，测试会同时检查边界、结构与行为。</p>
      </div>
      <a class="btn ${done ? "btn-ghost" : "btn-primary"}" href="#/project/${project.id}">
        ${done ? "再次挑战" : "进入综合项目"} ${icon("arrow-right", 15)}
      </a>
    </section>
  `;
}

function renderProjectPage(project) {
  const module = MODULE_INDEX.get(project.moduleId);
  const track = module?.track || getTrack(project.trackId);
  const completed = store.isCompleted(project.id);
  const diff = difficultyMeta(project.difficulty);
  const pseudo = {
    ...project,
    order: (module?.lessons.length || 0) + 1,
    moduleTitle: module?.title || "模块综合",
    concepts: [],
    deepDive: [],
    quiz: [],
    interview: [],
  };
  return `
    <div class="page project-page">
      <div class="container">
        <div class="lesson-breadcrumb project-breadcrumb">
          <a href="#/">首页</a>${icon("chevron-right", 12)}
          <a href="#/path">${track.title}</a>${icon("chevron-right", 12)}
          <a href="#/path">${module?.title || "模块"}</a>${icon("chevron-right", 12)}
          <span>模块综合</span>
        </div>
        <header class="project-hero">
          <div class="project-kicker">MODULE PROJECT · ${track.code} · ${module?.title || ""}</div>
          <h1>${escapeHtml(project.title)}</h1>
          <p class="lesson-subtitle">${escapeHtml(project.subtitle)}</p>
          <div class="lesson-meta">
            <span class="difficulty ${diff.className}"><i></i>${diff.label}</span>
            <span>${icon("clock", 14)} ${project.minutes} 分钟</span>
            <span>${icon("target", 14)} ${project.exercise.tests.length} 个综合测试</span>
            <span>${icon("layers", 14)} 整合 ${module?.lessons.length || 0} 个关卡</span>
            <span class="lesson-state ${completed ? "is-done" : ""}" id="lesson-state">${icon(completed ? "check-circle" : "flag", 14)} ${completed ? "已完成" : "待完成"}</span>
          </div>
          <div class="lesson-tags">${(project.tags || []).map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
          <div class="objectives-card">
            <div class="objectives-icon">${icon("target", 21)}</div>
            <div>
              <div class="objectives-eyebrow">AFTER THIS PROJECT</div>
              <h2>这道题会逼你整合</h2>
              <ul>${(project.objectives || []).map((item) => `<li>${icon("check", 14)}<span>${escapeHtml(item)}</span></li>`).join("")}</ul>
            </div>
          </div>
        </header>
        <section class="project-overview">
          <div class="section-label"><span>00</span> PROJECT BRIEF</div>
          <h2>从模块知识到一个可运行程序</h2>
          ${(project.overview || []).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
        </section>
        ${renderExercise(pseudo, completed)}
        <div class="lesson-bottom-note">
          <span>${icon("info", 14)} 这是模块级综合题，不替代前面的课时；它检查你能否把知识组合起来。</span>
          <a href="#/path">${icon("arrow-left", 13)} 返回学习地图</a>
        </div>
      </div>
    </div>
  `;
}

function renderLessonPage(lesson) {
  const track = getTrack(lesson.trackId);
  const neighbors = getLessonNeighbors(lesson.id);
  const stats = completionStats();
  const completed = store.isCompleted(lesson.id);
  const diff = difficultyMeta(lesson.difficulty);

  return `
    <div class="page lesson-page">
      <div class="lesson-layout container-wide">
        ${renderLessonSidebar(lesson, stats)}
        <article class="lesson-article">
          <header class="lesson-hero">
            <div class="lesson-mobile-bar">
              <button class="btn btn-ghost btn-sm" data-action="open-sidebar">
                ${icon("book", 15)} 课程目录
              </button>
              <span>${stats.completed} / ${stats.total} 已完成</span>
            </div>
            <div class="lesson-breadcrumb">
              <a href="#/">首页</a>
              ${icon("chevron-right", 12)}
              <a href="#/path">${track.title}</a>
              ${icon("chevron-right", 12)}
              <span>${lesson.moduleTitle}</span>
              ${icon("chevron-right", 12)}
              <span>Lesson ${pad(lesson.order)}</span>
            </div>
            <div class="lesson-kicker">${track.code} · ${lesson.moduleTitle} · LESSON ${pad(lesson.order)}</div>
            <h1>${lesson.title}</h1>
            <p class="lesson-subtitle">${lesson.subtitle}</p>
            <div class="lesson-meta">
              <span class="difficulty ${diff.className}"><i></i>${diff.label}</span>
              <span>${icon("clock", 14)} ${lesson.minutes} 分钟</span>
              <span>${icon("target", 14)} ${lesson.exercise.tests.length} 个测试</span>
              <span>${icon("book-open", 14)} ${lesson.concepts.length + lesson.deepDive.length} 个知识块</span>
              <span>${icon("lightbulb", 14)} ${lesson.quiz.length} 道自测</span>
              <span>${icon("zap", 14)} ${getInterviewItems(lesson).length} 道面试</span>
              <span class="lesson-state ${completed ? "is-done" : ""}" id="lesson-state">
                ${icon(completed ? "check-circle" : "flag", 14)}
                ${completed ? "已完成" : "待完成"}
              </span>
            </div>
            <div class="lesson-tags">${lesson.tags.map((tag) => `<span>${tag}</span>`).join("")}</div>
            <div class="objectives-card">
              <div class="objectives-icon">${icon("target", 21)}</div>
              <div>
                <div class="objectives-eyebrow">AFTER THIS LESSON</div>
                <h2>学完你将能够</h2>
                <ul>
                  ${lesson.objectives.map((item) => `<li>${icon("check", 14)}<span>${item}</span></li>`).join("")}
                </ul>
              </div>
            </div>
          </header>

          ${renderLessonDiagram(lesson)}
          ${renderLessonLadder(lesson)}

          <section class="knowledge-section">
            <div class="section-label"><span>01</span> CONCEPT</div>
            <div class="knowledge">
              ${renderConcepts(lesson)}
            </div>
          </section>

          ${renderQuiz(lesson)}
          ${renderInterview(lesson)}
          ${renderExercise(lesson, completed)}
          ${renderModuleProjectCTA(lesson)}
          ${renderLessonPager(neighbors)}
          <div class="lesson-bottom-note">
            <span>${icon("info", 14)} 内容是静态的，代码是真实的。遇到不确定的行为，改一行、跑一次。</span>
            <a href="${SITE.repo}" target="_blank" rel="noopener noreferrer">发现错误？去 GitHub 提 issue ${icon("arrow-up-right", 13)}</a>
          </div>
        </article>
      </div>
      <button class="sidebar-scrim" data-action="close-sidebar" aria-label="关闭课程目录" tabindex="-1"></button>
    </div>
  `;
}

function renderLessonSidebar(lesson, stats) {
  return `
    <aside class="lesson-sidebar" id="lesson-sidebar" aria-label="课程目录">
      <div class="sidebar-sticky">
        <div class="sidebar-top">
          <div>
            <div class="sidebar-eyebrow">COURSE MAP</div>
            <h2>学习路径</h2>
          </div>
          <button class="icon-btn sidebar-close" data-action="close-sidebar" aria-label="关闭课程目录">${icon("close", 18)}</button>
        </div>
        <div class="sidebar-progress">
          <div class="sidebar-ring" style="--p:${stats.pct}%">
            <span>${stats.pct}%</span>
          </div>
          <div class="sidebar-progress-copy">
            <strong>${stats.completed} / ${stats.total}</strong>
            <span>知识点已完成</span>
            <a href="#/progress">查看完整进度 ${icon("chevron-right", 11)}</a>
          </div>
        </div>
        <nav class="lesson-nav">
          ${TRACKS.map((track) => {
            const lessons = LESSONS_BY_TRACK.get(track.id);
            const trackDone = lessons.every((item) => store.isCompleted(item.id));
            return `
              <div class="lesson-nav-group">
                <div class="lesson-nav-heading">
                  <span class="nav-track-dot track-${track.id}"></span>
                  <span>${track.title}</span>
                  ${trackDone ? icon("check-circle", 13) : ""}
                </div>
                ${(MODULES_BY_TRACK.get(track.id) || [])
                  .map(
                    (module) => `
                    <div class="lesson-nav-module">
                      <div class="lesson-nav-subheading"><span>${module.title}</span><span>${module.lessons.filter((item) => store.isCompleted(item.id)).length}/${module.lessons.length}</span></div>
                      ${module.lessons
                        .map((item) => {
                          const done = store.isCompleted(item.id);
                          const current = item.id === lesson.id;
                          return `
                            <a href="#/learn/${item.id}" class="lesson-nav-item ${done ? "is-done" : ""} ${current ? "is-current" : ""}" ${current ? 'aria-current="page"' : ""}>
                              <span class="nav-marker">${done ? icon("check", 11) : pad(item.order)}</span>
                              <span class="nav-title">${item.title}</span>
                            </a>
                          `;
                        })
                        .join("")}
                    </div>`,
                  )
                  .join("")}
              </div>
            `;
          }).join("")}
        </nav>
        <a class="sidebar-back" href="#/path">${icon("arrow-left", 14)} 返回学习地图</a>
      </div>
    </aside>
  `;
}

function renderConcepts(lesson) {
  let codeIndex = 0;
  const renderBlocks = (blocks) =>
    blocks
      .map((block) => {
        if (block.type === "p") return `<p class="concept-paragraph">${escapeHtml(block.text)}</p>`;
        if (block.type === "h") return `<h2 class="concept-heading">${icon("chevron-right", 17)}${escapeHtml(block.text)}</h2>`;
        if (block.type === "code") {
          codeIndex += 1;
          const id = `code-block-${lesson.id}-${codeIndex}`;
          return `
            <div class="content-code">
              <div class="content-code-head">
                <span class="content-code-title">${icon("code", 14)} ${escapeHtml(block.title || "C++")}</span>
                <div class="content-code-actions">
                  <span class="content-code-lang">${block.language || "C++"}</span>
                  <button class="copy-btn" data-action="copy-code" data-target="${id}" aria-label="复制代码">${icon("copy", 13)}<span>复制</span></button>
                </div>
              </div>
              <pre class="content-code-body" id="${id}"><code>${highlightCpp(block.code)}</code></pre>
            </div>
          `;
        }
        if (block.type === "callout") {
          const icons = { tip: "lightbulb", warn: "alert", danger: "alert" };
          return `
            <div class="callout ${block.tone || "tip"}">
              <div class="callout-icon">${icon(icons[block.tone] || "info", 19)}</div>
              <div>
                <strong>${escapeHtml(block.title)}</strong>
                <p>${escapeHtml(block.text)}</p>
              </div>
            </div>
          `;
        }
        if (block.type === "list") {
          return `<ul class="concept-list">${block.items.map((item) => `<li>${icon("check", 14)}<span>${escapeHtml(item)}</span></li>`).join("")}</ul>`;
        }
        if (block.type === "table") {
          return `
            <div class="table-wrap">
              <table>
                <thead><tr>${block.headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
                <tbody>
                  ${block.rows
                    .map((row) => `<tr>${row.map((cell, index) => `<td ${index === 0 ? 'class="table-key"' : ""}>${escapeHtml(cell)}</td>`).join("")}</tr>`)
                    .join("")}
                </tbody>
              </table>
            </div>
          `;
        }
        if (block.type === "pipeline") {
          return `
            <div class="pipeline">
              ${block.items
                .map(
                  (item) => `
                <div class="pipeline-step">
                  <span class="pipeline-key">${item.key}</span>
                  <strong>${escapeHtml(item.title)}</strong>
                  <p>${escapeHtml(item.text)}</p>
                </div>`,
                )
                .join("")}
            </div>
          `;
        }
        return "";
      })
      .join("");

  const main = renderBlocks(lesson.concepts);
  if (!lesson.deepDive.length) return main;
  return `${main}
    <div class="deep-dive-divider">
      <div class="deep-dive-eyebrow">${icon("book-open", 14)} DEEP DIVE</div>
      <h2>再深入一层</h2>
      <p>从“会用”走到“能解释”：标准语义、边界条件、链接模型与工程权衡。</p>
    </div>
    ${renderBlocks(lesson.deepDive)}`;
}

function renderQuiz(lesson) {
  if (!lesson.quiz.length) return "";
  return `
    <section class="quiz-section" id="self-check">
      <div class="quiz-topline">
        <div class="section-label"><span>02</span> SELF-CHECK</div>
        <div class="quiz-score" id="quiz-score">0 / ${lesson.quiz.length}</div>
      </div>
      <div class="quiz-heading">
        <div>
          <h2>先自测，再动手</h2>
          <p>选完立即反馈。答错不是扣分，而是把误区提前暴露出来。</p>
        </div>
        <span class="quiz-progress">${lesson.quiz.length} QUESTIONS</span>
      </div>
      <div class="quiz-list">
        ${lesson.quiz
          .map(
            (item, index) => `
          <article class="quiz-card" data-quiz-index="${index}">
            <div class="quiz-question">
              <span class="quiz-number">Q${pad(index + 1)}</span>
              <strong>${escapeHtml(item.q)}</strong>
            </div>
            <div class="quiz-options">
              ${item.options
                .map(
                  (option, optionIndex) => `
                <button class="quiz-option" data-action="answer-quiz" data-question="${index}" data-option="${optionIndex}" aria-pressed="false">
                  <span class="quiz-letter">${String.fromCharCode(65 + optionIndex)}</span>
                  <span>${escapeHtml(option)}</span>
                </button>`,
                )
                .join("")}
            </div>
            <div class="quiz-feedback" id="quiz-feedback-${index}" hidden></div>
          </article>`,
          )
          .join("")}
      </div>
    </section>
  `;
}

function answerQuiz(button) {
  const lesson = state.lesson;
  if (!lesson) return;
  const index = Number(button.dataset.question);
  const selected = Number(button.dataset.option);
  const item = lesson.quiz[index];
  const card = button.closest(".quiz-card");
  if (!item || !card || card.classList.contains("is-answered")) return;

  card.classList.add("is-answered");
  const correct = selected === item.answer;
  card.dataset.correct = correct ? "1" : "0";
  card.querySelectorAll(".quiz-option").forEach((option, optionIndex) => {
    option.disabled = true;
    if (optionIndex === item.answer) option.classList.add("is-correct");
    if (optionIndex === selected && !correct) option.classList.add("is-wrong");
    option.setAttribute("aria-pressed", optionIndex === selected ? "true" : "false");
  });
  const feedback = card.querySelector(".quiz-feedback");
  if (feedback) {
    feedback.hidden = false;
    feedback.className = `quiz-feedback ${correct ? "is-correct" : "is-wrong"}`;
    feedback.innerHTML = `<strong>${correct ? "答对了" : "再想一步"}</strong><span>${escapeHtml(item.explanation)}</span>`;
  }

  const cards = [...document.querySelectorAll(".quiz-card")];
  const answered = cards.filter((node) => node.classList.contains("is-answered")).length;
  const correctCount = cards.filter((node) => node.dataset.correct === "1").length;
  const score = document.getElementById("quiz-score");
  if (score) {
    score.textContent = `${correctCount} / ${lesson.quiz.length}`;
    score.classList.toggle("is-complete", answered === cards.length);
    score.classList.toggle("is-perfect", answered === cards.length && correctCount === cards.length);
  }
  if (correct) showToast("自测答对，继续保持。", "success", 1500);
}


function getInterviewItems(lesson) {
  return lesson.interview?.length
    ? lesson.interview
    : lesson.quiz.map((item) => ({ q: item.q, a: item.explanation }));
}

function renderInterview(lesson) {
  const items = getInterviewItems(lesson);
  if (!items.length) return "";
  return `
    <section class="interview-section" id="interview">
      <div class="interview-topline">
        <div class="section-label"><span>03</span> INTERVIEW</div>
        <span class="interview-badge">${items.length} QUESTIONS</span>
      </div>
      <div class="interview-heading">
        <div>
          <h2>面试直击</h2>
          <p>先合上答案口述 60 秒，再展开对照。能讲清边界和取舍，才算真的掌握。</p>
        </div>
      </div>
      <div class="interview-list">
        ${items
          .map(
            (item, index) => `
          <details class="interview-item">
            <summary>
              <span class="interview-number">Q${pad(index + 1)}</span>
              <strong>${escapeHtml(item.q)}</strong>
              <span class="interview-plus">+</span>
            </summary>
            <div class="interview-answer">
              <span class="interview-answer-label">REFERENCE ANSWER</span>
              <p>${escapeHtml(item.a)}</p>
            </div>
          </details>`,
          )
          .join("")}
      </div>
    </section>
  `;
}

function renderExercise(lesson, completed) {
  const exercise = lesson.exercise;
  return `
    <section class="exercise-section" id="practice">
      <div class="section-label"><span>04</span> PRACTICE</div>
      <div class="exercise-heading">
        <div>
          <div class="exercise-kicker">LAB ${pad(lesson.order)} <span class="exercise-state ${completed ? "is-done" : ""}" id="exercise-state">${completed ? "已通过" : "待完成"}</span></div>
          <h2>${escapeHtml(exercise.title)}</h2>
          <p>${escapeHtml(exercise.brief)}</p>
        </div>
        <div class="exercise-facts">
          <span>${icon("clock", 14)} ${lesson.minutes} min</span>
          <span>${icon("target", 14)} ${exercise.tests.length} tests</span>
          <span>${icon("code", 14)} C++20</span>
        </div>
      </div>

      <div class="requirements-card">
        <div class="requirements-head">
          <span class="requirements-icon">${icon("flag", 17)}</span>
          <div><strong>任务要求</strong><span>把每条都落实，测试会验证行为而不是实现</span></div>
        </div>
        <ol>
          ${exercise.requirements.map((item) => `<li><span>${escapeHtml(item)}</span></li>`).join("")}
        </ol>
      </div>

      <div class="workspace">
        <div class="workspace-top">
          <div class="file-tab">
            <span class="file-dot"></span>
            <span>main.cpp</span>
            <span class="file-state">editable</span>
          </div>
          <div class="workspace-tools">
            <label class="compiler-select">
              ${icon("cpu", 14)}
              <select id="compiler-select" aria-label="选择编译器">
                ${COMPILERS.map((compiler) => `<option value="${compiler.id}" ${store.getCompiler() === compiler.id ? "selected" : ""}>${compiler.label}</option>`).join("")}
              </select>
            </label>
            <button class="tool-btn" data-action="copy-editor" aria-label="复制当前代码">${icon("copy", 14)}<span>复制</span></button>
            <button class="tool-btn" data-action="reset-code" aria-label="重置为初始代码">${icon("rotate", 14)}<span>重置</span></button>
          </div>
        </div>

        <div class="editor-mount lesson-editor" id="editor-mount"></div>

        <div class="workspace-bottom">
          <div class="workspace-actions">
            <button class="btn btn-ghost" id="run-button" data-action="run-code">
              ${icon("play", 15)} 运行示例
            </button>
            <button class="btn btn-primary" id="submit-button" data-action="submit-code">
              ${icon("check", 16)} 提交测试
            </button>
          </div>
          <div class="run-indicator" id="run-status"><span class="status-dot"></span> 就绪 · Ctrl/⌘ + Enter 运行</div>
        </div>
      </div>

      <div class="exercise-tools">
        <details class="hint-card">
          <summary>${icon("lightbulb", 16)} 卡住了？展开思路提示 <span class="hint-plus">+</span></summary>
          <p>${escapeHtml(exercise.hint)}</p>
        </details>
        <button class="text-button" data-action="open-solution">${icon("book-open", 15)} 查看参考实现</button>
      </div>

      <div id="completion-slot">${completed ? completionBanner(lesson) : ""}</div>

      <section class="console-card" id="console-card">
        <div class="console-head">
          <div class="console-title">${icon("terminal", 15)} CONSOLE <span class="console-live" id="console-live"></span></div>
          <div class="console-meta" id="console-meta">等待运行</div>
          <button class="console-copy" data-action="copy-console" aria-label="复制控制台输出">${icon("copy", 14)}</button>
        </div>
        <pre class="console-output is-idle" id="console-output">点击「运行示例」执行第一组输入，或点击「提交测试」跑完全部用例。</pre>
      </section>

      <section class="test-results" id="test-results">
        <div class="results-head">
          <div>
            <div class="section-label"><span>05</span> RESULT COMPARISON</div>
            <h2>测试结果对比</h2>
          </div>
          <div class="result-summary" id="result-summary">尚未提交</div>
        </div>
        <div class="test-list" id="test-list">
          ${exercise.tests
            .map(
              (test, index) => `
            <div class="test-pending" data-test-index="${index}">
              <span class="test-pending-index">TEST ${pad(index + 1)}</span>
              <span class="test-pending-name">${test.name}</span>
              <span class="test-pending-state">待运行</span>
            </div>`,
            )
            .join("")}
        </div>
      </section>
    </section>
  `;
}

function completionBanner(lesson) {
  const neighbors = getLessonNeighbors(lesson.id);
  return `
    <div class="completion-banner">
      <div class="completion-icon">${icon("trophy", 23)}</div>
      <div class="completion-copy">
        <strong>本关通过 · 继续保持</strong>
        <p>${escapeHtml(lesson.exercise.success)}</p>
      </div>
      ${
        neighbors.next
          ? `<a class="btn btn-primary btn-sm" href="#/learn/${neighbors.next.id}">下一节 ${icon("arrow-right", 14)}</a>`
          : `<a class="btn btn-primary btn-sm" href="#/progress">查看学习报告 ${icon("chart", 14)}</a>`
      }
    </div>
  `;
}

function renderLessonPager({ previous, next }) {
  return `
    <nav class="lesson-pager" aria-label="课程翻页">
      ${
        previous
          ? `<a class="pager-card previous" href="#/learn/${previous.id}">
              <span class="pager-label">${icon("arrow-left", 13)} PREVIOUS</span>
              <strong>${previous.title}</strong>
              <small>${getTrack(previous.trackId).title} · ${previous.moduleTitle}</small>
            </a>`
          : `<a class="pager-card previous" href="#/path">
              <span class="pager-label">${icon("arrow-left", 13)} BACK TO</span>
              <strong>学习地图</strong>
              <small>选择任意阶段</small>
            </a>`
      }
      ${
        next
          ? `<a class="pager-card next" href="#/learn/${next.id}">
              <span class="pager-label">NEXT ${icon("arrow-right", 13)}</span>
              <strong>${next.title}</strong>
              <small>${getTrack(next.trackId).title} · ${next.moduleTitle}</small>
            </a>`
          : `<a class="pager-card next" href="#/progress">
              <span class="pager-label">FINISH ${icon("arrow-right", 13)}</span>
              <strong>查看学习报告</strong>
              <small>你已经走到最后</small>
            </a>`
      }
    </nav>
  `;
}

function renderPlayground() {
  const code = store.getDraft(PLAYGROUND_KEY) || DEFAULT_PLAYGROUND;
  return `
    <div class="page playground-page">
      <section class="compact-hero">
        <div class="container">
          <div class="section-label"><span>OPEN LAB</span> FREE COMPILE</div>
          <h1>自由编译训练场</h1>
          <p>不受课程限制。写任何 C++20 代码，交给真实的 GCC 或 Clang 编译运行。草稿会自动保存在本地。</p>
        </div>
      </section>

      <div class="container playground-container">
        <div class="playground-layout">
          <div class="playground-main">
            <div class="workspace playground-workspace">
              <div class="workspace-top">
                <div class="file-tab">
                  <span class="file-dot"></span>
                  <span id="playground-file">playground.cpp</span>
                  <span class="file-state">scratch</span>
                </div>
                <div class="workspace-tools">
                  <label class="compiler-select">
                    ${icon("cpu", 14)}
                    <select id="playground-compiler" aria-label="选择编译器">
                      ${COMPILERS.map((compiler) => `<option value="${compiler.id}" ${store.getCompiler() === compiler.id ? "selected" : ""}>${compiler.label}</option>`).join("")}
                    </select>
                  </label>
                  <button class="tool-btn" data-action="copy-editor" aria-label="复制代码">${icon("copy", 14)}<span>复制</span></button>
                  <button class="tool-btn" data-action="reset-playground" aria-label="恢复示例">${icon("rotate", 14)}<span>重置</span></button>
                </div>
              </div>
              <div class="editor-mount playground-editor" id="playground-editor"></div>
              <div class="workspace-bottom">
                <div class="workspace-actions">
                  <button class="btn btn-primary" id="playground-run" data-action="run-playground">
                    ${icon("play", 15)} 编译并运行
                  </button>
                  <span class="run-indicator" id="playground-status"><span class="status-dot"></span> 就绪</span>
                </div>
                <span class="workspace-shortcut">${icon("keyboard", 14)} Ctrl/⌘ + Enter</span>
              </div>
            </div>

            <div class="sample-row">
              <span class="sample-label">LOAD A SAMPLE</span>
              ${PLAYGROUND_SAMPLES.map(
                (sample) => `<button class="sample-chip" data-action="load-sample" data-sample="${sample.id}">${sample.label}</button>`,
              ).join("")}
            </div>

            <div class="playground-tip">
              ${icon("info", 16)}
              <span>公共沙箱有速率限制。遇到 429 时等待几十秒再试；不要提交敏感代码。</span>
            </div>
          </div>

          <aside class="playground-side">
            <div class="side-panel">
              <div class="side-panel-head">
                <span>${icon("terminal", 15)} STDIN</span>
                <span class="side-hint">标准输入</span>
              </div>
              <textarea id="playground-stdin" class="stdin-input" spellcheck="false" placeholder="输入会传给 std::cin..."></textarea>
            </div>

            <div class="side-panel output-panel">
              <div class="side-panel-head">
                <span>${icon("play", 14)} OUTPUT</span>
                <span class="side-hint" id="playground-output-meta">等待运行</span>
              </div>
              <pre class="playground-output is-idle" id="playground-output">点击「编译并运行」后，程序输出会显示在这里。</pre>
            </div>

            <div class="sandbox-note">
              <div class="sandbox-note-icon">${icon("wifi", 17)}</div>
              <div>
                <strong>真实远程工具链</strong>
                <p>GCC 13.2 / Clang 17 · C++20 · 沙箱执行。网络不可用时无法编译，但代码不会丢失。</p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  `;
}

function renderProgress() {
  const stats = completionStats();
  const atlas = atlasStats();
  const userStats = store.getState().stats;
  const checksDone = completedChapterCheckCount();
  const capstonesDone = completedCapstoneCount();
  const projectsDone = MODULE_PROJECTS.filter((project) => store.isCompleted(project.id)).length;
  const dates = store
    .getCompletionDates()
    .map((item) => {
      if (item.id.startsWith("topic:")) {
        const topic = ATLAS_TOPIC_MAP.get(item.id.slice(6));
        return topic ? { ...item, kind: "topic", topic } : null;
      }
      if (item.id.startsWith("check:")) {
        const [, topicId, keyPoint] = item.id.split(":");
        const topic = ATLAS_TOPIC_MAP.get(topicId);
        return topic ? { ...item, kind: "check", topic, keyPoint: Number(keyPoint) } : null;
      }
      const lesson = LESSON_MAP.get(item.id);
      return lesson ? { ...item, kind: "lesson", lesson } : null;
    })
    .filter(Boolean);
  const trackCompletion = TRACKS.map((track) => ({ track, ...trackStats(track) }));
  const badges = buildBadges();
  const resume = getResumeLesson();
  const resumeTopic = getResumeTopic();

  return `
    <div class="page progress-page">
      <section class="progress-hero">
        <div class="container">
          <div class="progress-hero-grid">
            <div>
              <div class="section-label"><span>YOUR REPORT</span> LEARNING PROGRESS</div>
              <h1>${stats.completed === 0 && atlas.completed === 0 ? "从第一张知识卡片开始" : stats.completed === stats.total && atlas.completed === atlas.total ? "整张 Native Atlas，已经走完" : "进度不是数字，是已经掌握的系统"}</h1>
              <p>
                ${
                  stats.completed === 0 && atlas.completed === 0
                    ? "完成任意一节 Lab 或掌握任意一个 Atlas 章节后，这里会出现你的能力地图与阶段徽章。"
                    : `你已经完成 ${stats.completed} 个 Native Lab 关卡，掌握 ${atlas.completed} 个 Atlas 章节，覆盖 ${trackCompletion.filter((item) => item.completed > 0).length} 个 Lab 阶段。`
                }
              </p>
              <div class="hero-actions">
                <a class="btn btn-primary" href="#/atlas/${resumeTopic.id}">
                  ${atlas.completed === 0 ? "开始 Atlas" : "继续 Atlas"} ${icon("arrow-right", 16)}
                </a>
                <a class="btn btn-ghost" href="#/learn/${resume.id}">${icon("code", 16)} 继续 Native Lab</a>
              </div>
            </div>
            <div class="progress-ring-wrap">
              <div class="big-ring" style="--p:${stats.pct}%">
                <div class="big-ring-inner">
                  <strong>${stats.pct}<span>%</span></strong>
                  <small>${stats.completed} / ${stats.total} 完成</small>
                </div>
              </div>
              <div class="ring-caption">${icon("zap", 14)} ${stats.total - stats.completed === 0 ? "全部完成" : `还剩 ${stats.total - stats.completed} 个知识点`}</div>
            </div>
          </div>
        </div>
      </section>

      <div class="container progress-content">
        <section class="stat-grid">
          <div class="stat-card"><span class="stat-label">COMPLETED</span><strong>${stats.completed}<small> / ${stats.total}</small></strong><span>知识点</span></div>
          <div class="stat-card"><span class="stat-label">TESTS PASSED</span><strong>${userStats.passedTests}<small> / ${userStats.totalTests || TOTAL_TESTS}</small></strong><span>累计通过测试</span></div>
          <div class="stat-card"><span class="stat-label">SUBMISSIONS</span><strong>${userStats.submissions}</strong><span>提交次数</span></div>
          <div class="stat-card"><span class="stat-label">RUNS</span><strong>${userStats.runs}</strong><span>编译运行</span></div>
          <div class="stat-card"><span class="stat-label">ATLAS MASTERED</span><strong>${atlas.completed}<small> / ${atlas.total}</small></strong><span>知识章节</span></div>
          <div class="stat-card"><span class="stat-label">KNOWLEDGE CHECKS</span><strong>${checksDone}<small> / ${TOTAL_CHAPTER_CHECKS}</small></strong><span>章节检查</span></div>
          <div class="stat-card"><span class="stat-label">CAPSTONES</span><strong>${capstonesDone}<small> / ${TOTAL_ATLAS_CAPSTONES}</small></strong><span>综合场景</span></div>
          <div class="stat-card"><span class="stat-label">MODULE PROJECTS</span><strong>${projectsDone}<small> / ${MODULE_PROJECTS.length}</small></strong><span>模块综合项目</span></div>
        </section>

        <section class="progress-section">
          <div class="section-heading split-heading compact">
            <div>
              <div class="section-label"><span>01</span> STAGE BREAKDOWN</div>
              <h2>阶段完成度</h2>
            </div>
            <span class="mono muted-text">${formatMinutes(TOTAL_MINUTES)} TOTAL</span>
          </div>
          <div class="stage-progress-grid">
            ${trackCompletion
              .map(
                ({ track, completed, total, pct }) => `
              <article class="stage-progress-card track-${track.id}">
                <div class="stage-progress-top">
                  <span class="stage-icon">${icon(track.icon, 20)}</span>
                  <div class="stage-title"><strong>${track.title}</strong><span>${track.code} · ${track.range}</span></div>
                  <span class="stage-percent">${pct}%</span>
                </div>
                <div class="progress-track"><i style="width:${pct}%"></i></div>
                <div class="stage-progress-foot"><span>${completed} / ${total} 完成</span><span>${track.outcome}</span></div>
              </article>`,
              )
              .join("")}
          </div>
        </section>

        <section class="progress-section">
          <div class="section-heading split-heading compact">
            <div>
              <div class="section-label"><span>02</span> ATLAS PROGRESS</div>
              <h2>知识图谱掌握度</h2>
            </div>
            <span class="mono muted-text">${atlas.completed} / ${atlas.total} MASTERED</span>
          </div>
          <div class="atlas-progress-grid">
            ${ATLAS_DOMAINS.map((domain) => {
              const ds = atlasDomainStats(domain.id);
              return `<a class="atlas-progress-card atlas-${domain.id}" href="#/atlas/${(ATLAS_TOPICS_BY_DOMAIN.get(domain.id) || [])[0]?.id || ""}">
                <span class="atlas-progress-icon">${icon(domain.icon, 18)}</span>
                <span class="atlas-progress-copy"><strong>${domain.title}</strong><small>${domain.code} · ${ds.completed}/${ds.total}</small></span>
                <span class="atlas-progress-pct">${ds.pct}%</span>
              </a>`;
            }).join("")}
          </div>
        </section>

        <section class="progress-section">
          <div class="section-heading split-heading compact">
            <div>
              <div class="section-label"><span>03</span> ACHIEVEMENTS</div>
              <h2>成就徽章</h2>
            </div>
            <span class="mono muted-text">${badges.filter((badge) => badge.unlocked).length} / ${badges.length} UNLOCKED</span>
          </div>
          <div class="badge-grid">
            ${badges
              .map(
                (badge) => `
              <article class="badge-card ${badge.unlocked ? "is-unlocked" : "is-locked"}">
                <div class="badge-icon">${icon(badge.icon, 21)}</div>
                <div class="badge-copy"><strong>${badge.title}</strong><span>${badge.description}</span></div>
                <span class="badge-state">${badge.unlocked ? icon("check-circle", 14) : icon("lock", 13)}</span>
              </article>`,
              )
              .join("")}
          </div>
        </section>

        <section class="progress-section">
          <div class="section-heading split-heading compact">
            <div>
              <div class="section-label"><span>04</span> RECENT ACTIVITY</div>
              <h2>最近完成</h2>
            </div>
            ${dates.length ? `<a class="text-link" href="#/atlas/${resumeTopic.id}">继续 Atlas ${icon("arrow-right", 14)}</a>` : ""}
          </div>
          ${
            dates.length
              ? `<div class="recent-list">
                ${dates
                  .slice(0, 8)
                  .map((item) =>
                    item.kind === "topic" || item.kind === "check"
                      ? `
                  <a href="#/atlas/${item.topic.id}" class="recent-item">
                    <span class="recent-check">${icon("check", 13)}</span>
                    <span class="recent-title"><strong>${item.kind === "check" ? `知识点检查 ${item.keyPoint + 1} · ${item.topic.title}` : item.topic.title}</strong><small>${item.kind === "check" ? "章节检查 · " : ""}${item.topic.domainTitle} · ${item.topic.module}</small></span>
                    <span class="recent-time">${formatTimeAgo(item.at)}</span>
                    ${icon("chevron-right", 14)}
                  </a>`
                      : `
                  <a href="#/learn/${item.lesson.id}" class="recent-item">
                    <span class="recent-check">${icon("check", 13)}</span>
                    <span class="recent-title"><strong>${item.lesson.title}</strong><small>Native Lab · ${getTrack(item.lesson.trackId).title} · Lesson ${pad(item.lesson.order)}</small></span>
                    <span class="recent-time">${formatTimeAgo(item.at)}</span>
                    ${icon("chevron-right", 14)}
                  </a>`,
                  )
                  .join("")}
              </div>`
              : `<div class="empty-state">
                  <div class="empty-icon">${icon("chart", 23)}</div>
                  <strong>还没有完成记录</strong>
                  <p>做对一组 Native Lab 测试，或掌握一个 Atlas 章节，这里就会点亮第一枚徽章。</p>
                  <a class="btn btn-primary btn-sm" href="#/atlas/${resumeTopic.id}">开始 Atlas ${icon("arrow-right", 14)}</a>
                </div>`
          }
        </section>

        <section class="progress-actions">
          <div>
            <strong>你的数据，归你所有</strong>
            <p>进度只保存在浏览器 localStorage。换设备不会自动同步，可以导出 JSON 备份。</p>
          </div>
          <div class="progress-action-buttons">
            <button class="btn btn-ghost btn-sm" data-action="export-progress">${icon("download", 15)} 导出进度</button>
            <button class="btn btn-danger-ghost btn-sm" data-action="reset-progress">${icon("trash", 15)} 清空进度</button>
          </div>
        </section>
      </div>
    </div>
  `;
}

function buildBadges() {
  const stats = completionStats();
  const modern = trackStats(TRACKS[1]);
  const android = trackStats(TRACKS[2]);
  const inference = trackStats(TRACKS[3]);
  const systems = trackStats(TRACKS[4]);
  const capstone = trackStats(TRACKS[5]);
  const atlas = atlasStats();
  return [
    { icon: "flag", title: "第一步", description: "完成任意 1 个知识点", unlocked: stats.completed >= 1 },
    { icon: "zap", title: "热身完毕", description: "完成 6 个知识点", unlocked: stats.completed >= 6 },
    { icon: "layers", title: "现代 C++ 工程师", description: "完成 MODERN 阶段", unlocked: modern.pct === 100 },
    { icon: "smartphone", title: "Native 构建者", description: "完成 ANDROID 阶段", unlocked: android.pct === 100 },
    { icon: "cpu", title: "端侧优化师", description: "完成 EDGE AI 阶段", unlocked: inference.pct === 100 },
    { icon: "link", title: "二进制读者", description: "完成 LINKER 阶段", unlocked: systems.pct === 100 },
    { icon: "trophy", title: "综合通关", description: "完成全部 CAPSTONE 挑战", unlocked: capstone.pct === 100 },
    { icon: "spark", title: "全栈通关", description: `完成全部 ${stats.total} 个 Native Lab 关卡`, unlocked: stats.completed === stats.total },
    { icon: "globe", title: "Atlas 探索者", description: "掌握 10 个 Atlas 章节", unlocked: atlas.completed >= 10 },
    { icon: "target", title: "知识点猎手", description: "通过 50 个章节检查", unlocked: completedChapterCheckCount() >= 50 },
    { icon: "compass", title: "场景拆解者", description: "通过 20 个综合场景测试", unlocked: completedCapstoneCount() >= 20 },
    { icon: "compass", title: "全景图谱", description: `掌握全部 ${atlas.total} 个 Atlas 章节`, unlocked: atlas.completed === atlas.total },
    { icon: "check-circle", title: "逐点通关", description: `通过全部 ${TOTAL_CHAPTER_CHECKS} 个章节检查`, unlocked: completedChapterCheckCount() === TOTAL_CHAPTER_CHECKS },
    { icon: "trophy", title: "场景全通关", description: `通过全部 ${TOTAL_ATLAS_CAPSTONES} 个综合场景`, unlocked: completedCapstoneCount() === TOTAL_ATLAS_CAPSTONES },
  ];
}

function renderInterviewBank() {
  const entries = [
    ...LESSONS.map((lesson) => ({
      kind: "lesson",
      lesson,
      track: getTrack(lesson.trackId),
      items: getInterviewItems(lesson),
    })),
    ...ATLAS_TOPICS.map((topic) => ({
      kind: "topic",
      topic,
      domain: getAtlasDomain(topic.domainId),
      items: topic.interview || [],
    })),
  ];
  const total = entries.reduce((sum, entry) => sum + entry.items.length, 0);
  const groups = [
    { id: "all", label: "全部" },
    { id: "lab", label: "Native Lab" },
    ...ATLAS_DOMAINS.map((domain) => ({ id: domain.id, label: domain.title })),
  ];

  return `
    <div class="page interview-bank-page">
      <section class="compact-hero interview-bank-hero">
        <div class="container">
          <div class="section-label"><span>INTERVIEW BANK</span> ${LESSONS.length + ATLAS_TOPICS.length} CHAPTERS</div>
          <h1>面试题库</h1>
          <p>
            ${total} 道面试追问，来自 Native Lab 与 Native Atlas。先口述，再展开参考答案。
            覆盖 C++、Android App、Jetpack Compose、Framework、网络、IO/数据库、KMP 与端侧 AI。
          </p>
          <div class="bank-stats">
            <span><strong>${total}</strong> 道问题</span>
            <span><strong>${TRACKS.length + ATLAS_DOMAINS.length}</strong> 个领域</span>
            <span><strong>${LESSONS.length + ATLAS_TOPICS.length}</strong> 个章节</span>
          </div>
        </div>
      </section>

      <div class="container interview-bank-container">
        <div class="bank-toolbar">
          <div class="bank-filters" role="group" aria-label="按领域筛选面试题">
            ${groups.map((group, index) => `<button class="bank-filter ${index === 0 ? "is-active" : ""}" data-action="filter-interview" data-group="${group.id}">${group.label}</button>`).join("")}
          </div>
          <label class="bank-search">
            ${icon("search", 15)}
            <input id="interview-search" type="search" placeholder="搜索问题、答案或知识点..." autocomplete="off" aria-label="搜索面试题" />
          </label>
        </div>
        <div class="bank-meta"><span id="bank-visible-count">${total}</span> 道问题</div>
        <div class="bank-list" id="bank-list">
          ${entries
            .map((entry) =>
              entry.items
                .map((item) => {
                  if (entry.kind === "lesson") {
                    const { lesson, track } = entry;
                    return `
                <details class="bank-item" data-group="lab" data-text="${escapeAttr(`${item.q} ${item.a} ${lesson.title} ${track.title}`.toLowerCase())}">
                  <summary>
                    <span class="bank-track track-${track.id}">${track.code}</span>
                    <span class="bank-question">${escapeHtml(item.q)}</span>
                    <span class="bank-chapter">${lesson.title}</span>
                    <span class="bank-plus">+</span>
                  </summary>
                  <div class="bank-answer">
                    <div class="bank-answer-head">
                      <span>REFERENCE ANSWER</span>
                      <a href="#/learn/${lesson.id}">回到 ${lesson.moduleTitle} · Lesson ${pad(lesson.order)} ${icon("arrow-right", 12)}</a>
                    </div>
                    <p>${escapeHtml(item.a)}</p>
                  </div>
                </details>`;
                  }
                  const { topic, domain } = entry;
                  return `
                <details class="bank-item" data-group="${domain.id}" data-text="${escapeAttr(`${item.q} ${item.a} ${topic.title} ${topic.domainTitle}`.toLowerCase())}">
                  <summary>
                    <span class="bank-track atlas-${domain.id}">${domain.code}</span>
                    <span class="bank-question">${escapeHtml(item.q)}</span>
                    <span class="bank-chapter">${topic.title}</span>
                    <span class="bank-plus">+</span>
                  </summary>
                  <div class="bank-answer">
                    <div class="bank-answer-head">
                      <span>REFERENCE ANSWER · ${item.level || "进阶"}</span>
                      <a href="#/atlas/${topic.id}">回到 ${topic.module} · Topic ${pad(topic.order)} ${icon("arrow-right", 12)}</a>
                    </div>
                    <p>${escapeHtml(item.a)}</p>
                  </div>
                </details>`;
                })
                .join(""),
            )
            .join("")}
        </div>
        <div class="empty-state bank-empty" id="bank-empty" hidden>
          <div class="empty-icon">${icon("search", 22)}</div>
          <strong>没有匹配的问题</strong>
          <p>换一个关键词，或切换到其他领域。</p>
        </div>
      </div>
    </div>
  `;
}


function filterInterviewBank() {
  const activeFilter = document.querySelector(".bank-filter.is-active")?.dataset.group || "all";
  const query = (document.getElementById("interview-search")?.value || "").trim().toLowerCase();
  let visible = 0;
  document.querySelectorAll(".bank-item").forEach((item) => {
    const matchTrack = activeFilter === "all" || item.dataset.group === activeFilter;
    const matchText = !query || (item.dataset.text || "").includes(query);
    const show = matchTrack && matchText;
    item.hidden = !show;
    if (show) visible += 1;
  });
  const count = document.getElementById("bank-visible-count");
  if (count) count.textContent = String(visible);
  const empty = document.getElementById("bank-empty");
  if (empty) empty.hidden = visible !== 0;
}

function renderNotFound() {
  return `
    <div class="page not-found">
      <div class="container">
        <span class="mono">ERROR 404</span>
        <h1>这条路径还不存在。</h1>
        <p>可能是链接写错了，也可能这一关还没被编译出来。</p>
        <a class="btn btn-primary" href="#/">${icon("arrow-left", 15)} 回到首页</a>
      </div>
    </div>
  `;
}

function mountLessonPage() {
  const lesson = LESSON_MAP.get(state.route.id);
  state.lesson = lesson;
  const mount = document.getElementById("editor-mount");
  if (!mount) return;
  const initialCode = store.getDraft(lesson.id) ?? lesson.exercise.starter;
  const persistCode = debounce((value) => store.saveDraft(lesson.id, value), 220);
  state.editor = new CodeEditor(mount, {
    value: initialCode,
    label: `${lesson.title} 代码编辑器`,
    onChange: persistCode,
    onRun: () => executeLessonRun(),
  });
}

function mountProjectPage() {
  const project = MODULE_PROJECT_MAP.get(state.route.id);
  if (!project) return;
  const module = MODULE_INDEX.get(project.moduleId);
  const pseudo = {
    ...project,
    order: (module?.lessons.length || 0) + 1,
    moduleTitle: module?.title || "模块综合",
    concepts: [],
    deepDive: [],
    quiz: [],
    interview: [],
  };
  state.project = project;
  state.lesson = pseudo;
  const mount = document.getElementById("editor-mount");
  if (!mount) return;
  const initialCode = store.getDraft(project.id) ?? project.exercise.starter;
  state.editor = new CodeEditor(mount, {
    value: initialCode,
    label: `${project.title} 综合项目编辑器`,
    onChange: debounce((value) => store.saveDraft(project.id, value), 220),
    onRun: () => executeLessonRun(),
  });
}

function mountPlayground() {
  const mount = document.getElementById("playground-editor");
  if (!mount) return;
  const code = store.getDraft(PLAYGROUND_KEY) || DEFAULT_PLAYGROUND;
  state.editor = new CodeEditor(mount, {
    value: code,
    label: "自由编译代码编辑器",
    onChange: debounce((value) => store.saveDraft(PLAYGROUND_KEY, value), 220),
    onRun: () => executePlaygroundRun(),
  });
}

function isLabCodeRoute() {
  return state.route.name === "lesson" || state.route.name === "project";
}

function setLessonBusy(busy, mode = "run") {
  const runButton = document.getElementById("run-button");
  const submitButton = document.getElementById("submit-button");
  const status = document.getElementById("run-status");
  if (!runButton || !submitButton) return;
  runButton.disabled = busy;
  submitButton.disabled = busy;
  if (busy) {
    if (mode === "submit") {
      submitButton.innerHTML = `${icon("loader", 15, "spin")} 正在跑测试`;
      runButton.innerHTML = `${icon("play", 15)} 运行示例`;
    } else {
      runButton.innerHTML = `${icon("loader", 15, "spin")} 编译中`;
      submitButton.innerHTML = `${icon("check", 16)} 提交测试`;
    }
    if (status) status.innerHTML = `<span class="status-dot is-busy"></span> ${mode === "submit" ? "正在逐条编译并运行测试..." : "正在请求远程编译器..."}`;
  } else {
    runButton.innerHTML = `${icon("play", 15)} 运行示例`;
    submitButton.innerHTML = `${icon("check", 16)} 提交测试`;
    if (status) status.innerHTML = `<span class="status-dot"></span> 就绪 · Ctrl/⌘ + Enter 运行`;
  }
}

function setPlaygroundBusy(busy) {
  const button = document.getElementById("playground-run");
  const status = document.getElementById("playground-status");
  if (!button) return;
  button.disabled = busy;
  button.innerHTML = busy ? `${icon("loader", 15, "spin")} 正在编译` : `${icon("play", 15)} 编译并运行`;
  if (status) status.innerHTML = `<span class="status-dot ${busy ? "is-busy" : ""}"></span> ${busy ? "远程沙箱执行中..." : "就绪"}`;
}

async function executeLessonRun() {
  if (state.running || !state.editor || !state.lesson) return;
  const lesson = state.lesson;
  const code = state.editor.getValue();
  if (!code.trim()) {
    showToast("代码是空的，先写点什么。", "error");
    return;
  }
  state.running = true;
  const token = ++state.runToken;
  setLessonBusy(true, "run");
  setConsoleLoading("正在编译并运行第一组输入...");

  try {
    const result = await runCpp({
      code,
      stdin: lesson.exercise.tests[0]?.stdin || "",
      compiler: store.getCompiler(),
    });
    if (token !== state.runToken || !isLabCodeRoute()) return;
    store.recordRun();
    renderConsoleResult(result, lesson);
    if (result.compileError) {
      setRunStatus("编译失败，查看 Console", "error");
    } else if (result.status !== 0) {
      setRunStatus(`程序异常退出 (${result.status})`, "error");
    } else {
      setRunStatus(`运行完成 · ${formatDuration(result.duration)}`, "ok");
      showToast("程序运行完成。", "success", 2200);
    }
  } catch (error) {
    if (token !== state.runToken) return;
    renderConsoleError(error);
    setRunStatus(error instanceof CompilerServiceError ? error.message : "运行失败", "error");
    showToast(error.message || "在线编译失败，请稍后重试。", "error");
  } finally {
    if (token === state.runToken) {
      state.running = false;
      setLessonBusy(false);
    }
  }
}

async function executeLessonSubmit() {
  if (state.running || !state.editor || !state.lesson) return;
  const lesson = state.lesson;
  const code = state.editor.getValue();
  if (!code.trim()) {
    showToast("代码是空的，先写点什么。", "error");
    return;
  }

  store.saveDraft(lesson.id, code);
  state.running = true;
  const token = ++state.runToken;
  const wasCompleted = store.isCompleted(lesson.id);
  setLessonBusy(true, "submit");
  renderTestSkeleton(lesson.exercise.tests);

  try {
    const suite = await runExercise({
      lesson,
      code,
      compiler: store.getCompiler(),
      onTestStart: (index, test) => {
        if (token !== state.runToken) return;
        updateTestSkeleton(index, "running", `正在编译 TEST ${pad(index + 1)}`);
        setRunStatus(`正在运行 TEST ${index + 1}/${lesson.exercise.tests.length} · ${test.name}`, "busy");
        const summary = document.getElementById("result-summary");
        if (summary) summary.textContent = `运行中 · ${index + 1}/${lesson.exercise.tests.length}`;
      },
      onProgress: (result, index, total) => {
        if (token !== state.runToken) return;
        if (result.status === "passed") updateTestSkeleton(index, "passed", "PASS");
        else if (result.status === "failed") updateTestSkeleton(index, "failed", "FAIL");
        else if (result.status === "compile-error") updateTestSkeleton(index, "failed", "编译失败");
        else if (result.status === "skipped") updateTestSkeleton(index, "skipped", "跳过");
        else updateTestSkeleton(index, "failed", "错误");
        const summary = document.getElementById("result-summary");
        if (summary) summary.textContent = `运行中 · ${index + 1}/${total}`;
      },
    });

    if (token !== state.runToken || !isLabCodeRoute()) return;
    store.recordSubmission(suite.total, suite.passed);
    renderTestResults(suite, lesson);
    if (suite.allPassed) {
      setRunStatus(`全部通过 · ${suite.passed}/${suite.total}`, "ok");
      if (!wasCompleted) {
        store.markCompleted(lesson.id);
        celebrate();
        showToast("全部测试通过，知识点已标记完成！", "success", 3800);
      } else {
        showToast("再次全部通过，手感还在。", "success", 2600);
      }
      updateLessonCompletionUI(lesson, !wasCompleted);
      renderSubmitConsole(suite);
    } else if (suite.compileFailure) {
      setRunStatus("编译失败，先修复错误再提交", "error");
      renderSubmitConsole(suite);
      showToast("代码没有编译通过，查看 Console 的编译器输出。", "error");
    } else {
      setRunStatus(`测试完成 · ${suite.passed}/${suite.total} 通过`, "error");
      renderSubmitConsole(suite);
      showToast(`${suite.passed}/${suite.total} 通过，按差异修正后再试。`, "error");
    }
    requestAnimationFrame(() => {
      document.getElementById("test-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  } catch (error) {
    if (token !== state.runToken) return;
    renderConsoleError(error);
    setRunStatus(error.message || "测试运行失败", "error");
    renderTestFailureMessage(error);
    showToast(error.message || "在线编译失败，请稍后重试。", "error");
  } finally {
    if (token === state.runToken) {
      state.running = false;
      setLessonBusy(false);
    }
  }
}

async function executePlaygroundRun() {
  if (!state.editor || state.route.name !== "playground") return;
  const button = document.getElementById("playground-run");
  if (button?.disabled) return;
  const code = state.editor.getValue();
  const stdin = document.getElementById("playground-stdin")?.value || "";
  if (!code.trim()) {
    showToast("代码是空的，先写点什么。", "error");
    return;
  }
  store.saveDraft(PLAYGROUND_KEY, code);
  setPlaygroundBusy(true);
  const output = document.getElementById("playground-output");
  const meta = document.getElementById("playground-output-meta");
  if (output) {
    output.className = "playground-output";
    output.textContent = "正在请求远程编译器...";
  }
  if (meta) meta.textContent = "运行中";

  try {
    const result = await runCpp({ code, stdin, compiler: store.getCompiler() });
    if (state.route.name !== "playground") return;
    store.recordRun();
    if (meta) meta.textContent = `${formatDuration(result.duration)} · ${compilerLabel()}`;
    if (output) {
      output.className = "playground-output";
      if (result.compileError) {
        output.classList.add("is-error");
        output.textContent = result.compileError;
      } else if (result.status !== 0) {
        output.classList.add("is-error");
        output.textContent = `${result.stdout}${result.stderr ? `\n${result.stderr}` : ""}\n[进程退出码 ${result.status}${result.signal ? `, signal ${result.signal}` : ""}]`;
      } else {
        output.textContent = result.stdout || "(程序没有输出)";
        if (result.stderr) {
          output.textContent += `\n\n[stderr]\n${result.stderr}`;
        }
      }
    }
    showToast(result.status === 0 && !result.compileError ? "运行完成。" : "运行结束，查看输出。", result.status === 0 && !result.compileError ? "success" : "error", 2200);
  } catch (error) {
    if (state.route.name !== "playground") return;
    if (meta) meta.textContent = "失败";
    if (output) {
      output.className = "playground-output is-error";
      output.textContent = error.message || "编译失败";
    }
    showToast(error.message || "在线编译失败，请稍后重试。", "error");
  } finally {
    if (state.route.name === "playground") setPlaygroundBusy(false);
  }
}

function setRunStatus(text, tone = "idle") {
  const status = document.getElementById("run-status");
  if (!status) return;
  const dotClass =
    tone === "error" ? "is-error" : tone === "ok" ? "is-ok" : tone === "busy" ? "is-busy" : "";
  status.innerHTML = `<span class="status-dot ${dotClass}"></span> ${escapeHtml(text)}`;
}

function compilerLabel() {
  return COMPILERS.find((compiler) => compiler.id === store.getCompiler())?.label || "GCC 13.2";
}

function setConsoleLoading(message) {
  const output = document.getElementById("console-output");
  const meta = document.getElementById("console-meta");
  const live = document.getElementById("console-live");
  if (output) {
    output.className = "console-output is-loading";
    output.textContent = message;
  }
  if (meta) meta.textContent = "编译中";
  if (live) live.className = "console-live is-on";
}

function renderConsoleResult(result, lesson) {
  const output = document.getElementById("console-output");
  const meta = document.getElementById("console-meta");
  const live = document.getElementById("console-live");
  if (!output) return;
  if (meta) meta.textContent = `${formatDuration(result.duration)} · ${compilerLabel()} · TEST 01`;
  if (live) live.className = "console-live is-on";

  if (result.compileError) {
    output.className = "console-output is-error";
    output.textContent = result.compileError;
    return;
  }

  const parts = [];
  if (result.stdout) parts.push(result.stdout.replace(/\n$/, ""));
  else parts.push("(程序没有输出)");
  if (result.stderr) parts.push(`\n[stderr]\n${result.stderr.replace(/\n$/, "")}`);
  if (result.status !== 0) {
    parts.push(`\n[进程退出码 ${result.status}${result.signal ? `, signal ${result.signal}` : ""}] ${describeExit(result.status)}`);
  }
  output.className = `console-output ${result.status === 0 ? "is-success" : "is-error"}`;
  output.textContent = parts.join("\n");
}

function renderSubmitConsole(suite) {
  const output = document.getElementById("console-output");
  const meta = document.getElementById("console-meta");
  const live = document.getElementById("console-live");
  if (!output) return;
  if (meta) meta.textContent = `${suite.passed}/${suite.total} · ${compilerLabel()}`;
  if (live) live.className = `console-live ${suite.allPassed ? "is-on" : "is-error"}`;
  if (suite.compileFailure) {
    output.className = "console-output is-error";
    output.textContent = suite.compileFailure.compileError;
    return;
  }
  const lines = suite.results.map((result) => {
    const mark = result.status === "passed" ? "PASS" : result.status === "skipped" ? "SKIP" : "FAIL";
    return `${mark.padEnd(5)} TEST ${pad(result.index + 1)} · ${result.test.name} · ${formatDuration(result.duration)}`;
  });
  const failed = suite.results.find((result) => result.status === "failed");
  if (failed) {
    lines.push("");
    lines.push("第一个未通过用例的预期输出：");
    lines.push(failed.test.expected.replace(/\n$/, ""));
    lines.push("");
    lines.push("你的输出：");
    lines.push((failed.stdout || "(无输出)").replace(/\n$/, ""));
  }
  if (suite.allPassed) {
    lines.push("");
    lines.push(`全部 ${suite.total} 个测试通过。本题已标记完成。`);
  }
  output.className = `console-output ${suite.allPassed ? "is-success" : "is-error"}`;
  output.textContent = lines.join("\n");
}

function renderConsoleError(error) {
  const output = document.getElementById("console-output");
  const meta = document.getElementById("console-meta");
  const live = document.getElementById("console-live");
  if (output) {
    output.className = "console-output is-error";
    output.textContent = error.message || "在线编译失败。";
  }
  if (meta) meta.textContent = "请求失败";
  if (live) live.className = "console-live is-error";
}

function renderTestSkeleton(tests) {
  const list = document.getElementById("test-list");
  const summary = document.getElementById("result-summary");
  if (!list) return;
  if (summary) summary.textContent = `运行中 · 0/${tests.length}`;
  list.innerHTML = tests
    .map(
      (test, index) => `
      <div class="test-pending is-waiting" data-test-index="${index}">
        <span class="test-pending-index">TEST ${pad(index + 1)}</span>
        <span class="test-pending-name">${test.name}</span>
        <span class="test-pending-state">等待</span>
      </div>`,
    )
    .join("");
}

function updateTestSkeleton(index, status, label) {
  const row = document.querySelector(`.test-pending[data-test-index="${index}"]`);
  if (!row) return;
  row.classList.remove("is-waiting", "is-running", "is-passed", "is-failed", "is-skipped");
  row.classList.add(`is-${status}`);
  const stateEl = row.querySelector(".test-pending-state");
  if (stateEl) stateEl.textContent = label;
}

function renderTestResults(suite, lesson) {
  const list = document.getElementById("test-list");
  const summary = document.getElementById("result-summary");
  if (!list) return;
  if (summary) {
    summary.innerHTML = `<span class="${suite.allPassed ? "summary-pass" : "summary-fail"}">${suite.allPassed ? icon("check-circle", 15) : icon("alert", 15)} ${suite.passed} / ${suite.total} 通过</span>`;
  }
  list.innerHTML = suite.results
    .map((result) => renderTestCard(result, suite))
    .join("");
}

function renderTestCard(result, suite) {
  const test = result.test;
  const passed = result.status === "passed";
  const statusMap = {
    passed: { label: "PASS", icon: "check-circle", className: "passed" },
    failed: { label: "FAIL", icon: "x-circle", className: "failed" },
    "compile-error": { label: "COMPILE ERROR", icon: "alert", className: "failed" },
    skipped: { label: "SKIPPED", icon: "info", className: "skipped" },
    error: { label: "ERROR", icon: "alert", className: "failed" },
  };
  const status = statusMap[result.status] || statusMap.error;

  let body = "";
  if (result.status === "compile-error") {
    body = `<pre class="test-compile-error">${escapeHtml(result.compileError || "编译失败")}</pre>`;
  } else if (result.status === "skipped") {
    body = `<div class="test-skip-note">${icon("info", 14)} 前面的测试失败，剩余用例未执行。</div>`;
  } else if (result.status === "error") {
    body = `<div class="test-skip-note">${icon("alert", 14)} ${escapeHtml(result.error || "运行失败")}</div>`;
  } else {
    const diff = lineDiff(test.expected, result.stdout);
    body = `
      <div class="compare-grid">
        <div class="compare-column">
          <div class="compare-label"><span class="expected-dot"></span> 预期输出 <span>EXPECTED</span></div>
          <div class="diff-code">${renderDiffColumn(diff, "left", test.expected)}</div>
        </div>
        <div class="compare-column">
          <div class="compare-label"><span class="actual-dot"></span> 你的输出 <span>ACTUAL</span></div>
          <div class="diff-code">${renderDiffColumn(diff, "right", result.stdout)}</div>
        </div>
      </div>
      ${
        result.statusCode !== 0
          ? `<div class="runtime-error">${icon("alert", 14)} 进程退出码 ${result.statusCode}${result.signal ? ` · signal ${result.signal}` : ""}。${describeExit(result.statusCode)}</div>`
          : ""
      }
      ${result.stderr ? `<pre class="test-stderr">${escapeHtml(result.stderr)}</pre>` : ""}
    `;
  }

  return `
    <article class="test-card ${status.className}">
      <header class="test-card-head">
        <span class="test-status-icon">${icon(status.icon, 18)}</span>
        <div class="test-card-title">
          <strong>TEST ${pad(result.index + 1)} · ${test.name}</strong>
          <span>${formatDuration(result.duration)} · ${
            result.status === "passed"
              ? "输出完全匹配"
              : result.status === "failed"
                ? "输出与预期不一致"
                : result.status === "skipped"
                  ? "未执行"
                  : "需要修复"
          }</span>
        </div>
        <span class="test-badge">${status.label}</span>
      </header>
      <div class="test-card-body">${body}</div>
    </article>
  `;
}

function renderDiffColumn(diff, side, raw) {
  if (!normalizeOutput(raw)) {
    return `<div class="diff-empty">${icon("terminal", 14)} 无输出</div>`;
  }
  return diff
    .map((row) => {
      const blank = side === "left" ? row.type === "add" : row.type === "remove";
      if (blank) {
        return `<div class="diff-line is-blank"><span class="diff-no"></span><span class="diff-text"></span></div>`;
      }
      const changed = side === "left" ? row.type === "remove" : row.type === "add";
      const number = side === "left" ? row.leftNo : row.rightNo;
      const text = side === "left" ? row.left : row.right;
      return `<div class="diff-line ${changed ? `is-${side === "left" ? "remove" : "add"}` : ""}">
        <span class="diff-no">${number ?? ""}</span>
        <span class="diff-text">${escapeHtml(text) || " "}</span>
      </div>`;
    })
    .join("");
}

function renderTestFailureMessage(error) {
  const list = document.getElementById("test-list");
  const summary = document.getElementById("result-summary");
  if (summary) summary.innerHTML = `<span class="summary-fail">${icon("alert", 15)} 运行中断</span>`;
  if (list) {
    list.innerHTML = `<div class="test-service-error">${icon("alert", 18)}<div><strong>测试没有跑完</strong><p>${escapeHtml(error.message || "在线编译服务不可用。")}</p></div></div>`;
  }
}

function updateLessonCompletionUI(lesson, justCompleted) {
  const stateBadge = document.getElementById("lesson-state");
  if (stateBadge) {
    stateBadge.classList.add("is-done");
    stateBadge.innerHTML = `${icon("check-circle", 14)} 已完成`;
  }
  const exerciseBadge = document.getElementById("exercise-state");
  if (exerciseBadge) {
    exerciseBadge.classList.add("is-done");
    exerciseBadge.textContent = "已通过";
  }
  const current = document.querySelector(".lesson-nav-item.is-current");
  if (current) {
    current.classList.add("is-done");
    const marker = current.querySelector(".nav-marker");
    if (marker) marker.innerHTML = icon("check", 11);
  }
  const slot = document.getElementById("completion-slot");
  if (slot) slot.innerHTML = completionBanner(lesson);
  const stats = completionStats();
  const ring = document.querySelector(".sidebar-ring");
  if (ring) {
    ring.style.setProperty("--p", `${stats.pct}%`);
    const value = ring.querySelector("span");
    if (value) value.textContent = `${stats.pct}%`;
  }
  const copy = document.querySelector(".sidebar-progress-copy strong");
  if (copy) copy.textContent = `${stats.completed} / ${stats.total}`;
  if (justCompleted) {
    const currentNav = document.querySelector(".lesson-nav-item.is-current");
    currentNav?.scrollIntoView({ block: "nearest" });
  }
}

function describeExit(code) {
  const messages = {
    124: "程序可能超时。",
    134: "程序主动中止（abort），常见于断言失败或异常未捕获。",
    136: "浮点异常。",
    137: "进程被杀死，可能超出沙箱资源限制。",
    139: "段错误，常见于空指针、越界访问或悬垂引用。",
  };
  return messages[code] || "请检查数组边界、空指针与异常处理。";
}

function openSolution() {
  const lesson = state.lesson;
  if (!lesson) return;
  openModal({
    eyebrow: `LESSON ${pad(lesson.order)} · REFERENCE`,
    title: `${lesson.exercise.title} · 参考实现`,
    html: `
      <div class="modal-note">${icon("info", 15)} 先自己写，再对照。参考实现不是唯一写法，重点是行为和边界。</div>
      <div class="content-code modal-code">
        <div class="content-code-head">
          <span class="content-code-title">${icon("code", 14)} main.cpp</span>
          <div class="content-code-actions"><span class="content-code-lang">C++20</span></div>
        </div>
        <pre class="content-code-body" id="solution-code"><code>${highlightCpp(lesson.exercise.solution)}</code></pre>
      </div>
      <div class="modal-note subtle">${icon("lightbulb", 15)} ${escapeHtml(lesson.exercise.hint)}</div>
    `,
    footer: `
      <button class="btn btn-ghost btn-sm" data-action="copy-code" data-target="solution-code">${icon("copy", 14)} 复制参考代码</button>
      <button class="btn btn-primary btn-sm" data-action="close-modal">继续练习</button>
    `,
  });
}

function openResetCodeModal() {
  const lesson = state.lesson;
  if (!lesson) return;
  openModal({
    eyebrow: "RESET CODE",
    title: "恢复初始代码？",
    html: `<div class="modal-note">${icon("alert", 15)} 当前草稿会被替换为这节课的初始模板，无法撤销。已通过的进度不会丢失。</div>`,
    footer: `
      <button class="btn btn-ghost btn-sm" data-action="close-modal">取消</button>
      <button class="btn btn-danger btn-sm" data-action="confirm-reset-code">确认重置</button>
    `,
  });
}

function openResetProgressModal() {
  openModal({
    eyebrow: "RESET PROGRESS",
    title: "清空所有学习进度？",
    html: `<div class="modal-note danger">${icon("alert", 15)} 已完成记录、运行统计和所有代码草稿都会被删除。这个操作不可撤销。</div>`,
    footer: `
      <button class="btn btn-ghost btn-sm" data-action="close-modal">保留进度</button>
      <button class="btn btn-danger btn-sm" data-action="confirm-reset-progress">清空全部</button>
    `,
  });
}

function openModal({ eyebrow = "", title = "", html = "", footer = "" }) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-action="modal-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-head">
          <div>
            <div class="modal-eyebrow">${eyebrow}</div>
            <h2 id="modal-title">${title}</h2>
          </div>
          <button class="icon-btn" data-action="close-modal" aria-label="关闭">${icon("close", 18)}</button>
        </div>
        <div class="modal-body">${html}</div>
        <div class="modal-foot">${footer}</div>
      </div>
    </div>
  `;
  document.body.classList.add("modal-open");
  requestAnimationFrame(() => modalRoot.querySelector("[data-action='close-modal']")?.focus());
}

function closeModal() {
  modalRoot.innerHTML = "";
  document.body.classList.remove("modal-open");
}

function showToast(message, type = "info", duration = 3600) {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  const icons = { success: "check-circle", error: "alert", info: "info" };
  toast.innerHTML = `<span class="toast-icon">${icon(icons[type] || "info", 17)}</span><span>${escapeHtml(message)}</span>`;
  toastRoot.append(toast);
  requestAnimationFrame(() => toast.classList.add("is-visible"));
  window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => toast.remove(), 280);
  }, duration);
}

async function copyText(text, successMessage = "已复制到剪贴板。") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  showToast(successMessage, "success", 1800);
}

function copyElementText(id) {
  const el = document.getElementById(id);
  if (!el) return;
  let text = el.textContent || "";
  if (id.startsWith("code-block-") || id === "solution-code") {
    text = text.replace(/\s+$/, "") + "\n";
  }
  copyText(text);
}

function celebrate() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.className = "confetti-layer";
  const colors = ["#5eead4", "#f5c97b", "#7dd3fc", "#c4b5fd", "#fb7185", "#d9f99d"];
  for (let i = 0; i < 42; i += 1) {
    const piece = document.createElement("i");
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty("--x", `${(Math.random() - 0.5) * 260}px`);
    piece.style.setProperty("--r", `${Math.random() * 720 - 360}deg`);
    piece.style.animationDelay = `${Math.random() * 0.35}s`;
    piece.style.animationDuration = `${1.8 + Math.random() * 1.2}s`;
    layer.append(piece);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), 3400);
}

function updateReadingProgress() {
  const bar = document.getElementById("reading-progress");
  if (!bar) return;
  if (!isLabCodeRoute() && state.route.name !== "atlas-topic") {
    bar.style.transform = "scaleX(0)";
    return;
  }
  const doc = document.documentElement;
  const max = doc.scrollHeight - window.innerHeight;
  const value = max <= 0 ? 0 : clamp(window.scrollY / max, 0, 1);
  bar.style.transform = `scaleX(${value})`;
}

function updateOnlineStatus() {
  state.online = navigator.onLine;
  document.querySelectorAll(".status-pill").forEach((pill) => {
    pill.classList.toggle("is-offline", !state.online);
    const label = pill.querySelector("span:last-child");
    if (label) label.textContent = state.online ? "在线沙箱" : "当前离线";
  });
  if (state.online) showToast("网络已恢复，可以继续在线编译。", "success", 2600);
  else showToast("你现在处于离线状态，代码仍会保存，但暂时无法编译。", "error", 4200);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#07100f" : "#f2f4ed");
  const button = document.querySelector('[data-action="toggle-theme"]');
  if (button) button.innerHTML = icon(theme === "dark" ? "sun" : "moon", 17);
}

function toggleTheme() {
  const next = store.getTheme() === "dark" ? "light" : "dark";
  store.setTheme(next);
  applyTheme(next);
}

function downloadProgress() {
  const blob = new Blob([store.exportProgress()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cpp-ascend-progress-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("进度 JSON 已导出。", "success");
}

function handleAction(action, element) {
  if (action === "toggle-theme") return toggleTheme();
  if (action === "toggle-menu") {
    const header = document.getElementById("site-header");
    const open = header?.classList.toggle("menu-open");
    element.setAttribute("aria-expanded", open ? "true" : "false");
    element.innerHTML = icon(open ? "close" : "menu", 19);
    return;
  }
  if (action === "open-sidebar") {
    document.body.classList.add("sidebar-open");
    document.getElementById("lesson-sidebar")?.classList.add("is-open");
    return;
  }
  if (action === "close-sidebar") {
    document.body.classList.remove("sidebar-open");
    document.getElementById("lesson-sidebar")?.classList.remove("is-open");
    return;
  }
  if (action === "answer-quiz") return answerQuiz(element);
  if (action === "filter-interview") {
    document.querySelectorAll(".bank-filter").forEach((button) => button.classList.remove("is-active"));
    element.classList.add("is-active");
    filterInterviewBank();
    return;
  }
  if (action === "filter-atlas") {
    document.querySelectorAll(".atlas-filter").forEach((button) => button.classList.remove("is-active"));
    element.classList.add("is-active");
    filterAtlasTopics();
    return;
  }
  if (action === "complete-topic") {
    completeTopic(element.dataset.topic);
    return;
  }
  if (action === "open-chapter") {
    openAtlasChapter(element.dataset.topic, Number(element.dataset.chapter));
    return;
  }
  if (action === "answer-chapter-check") {
    answerChapterCheck(element.dataset.topic, Number(element.dataset.keypoint), Number(element.dataset.option));
    return;
  }
  if (action === "answer-capstone") {
    answerCapstone(element.dataset.topic, Number(element.dataset.question), Number(element.dataset.option));
    return;
  }
  if (action === "copy-code") return copyElementText(element.dataset.target);
  if (action === "copy-editor") {
    if (!state.editor) return;
    return copyText(state.editor.getValue());
  }
  if (action === "copy-console") {
    return copyText(document.getElementById("console-output")?.textContent || "", "控制台输出已复制。");
  }
  if (action === "run-code") return executeLessonRun();
  if (action === "submit-code") return executeLessonSubmit();
  if (action === "reset-code") return openResetCodeModal();
  if (action === "open-solution") return openSolution();
  if (action === "confirm-reset-code") {
    if (state.lesson && state.editor) {
      state.editor.setValue(state.lesson.exercise.starter);
      store.saveDraft(state.lesson.id, state.lesson.exercise.starter);
      closeModal();
      setConsoleIdle();
      resetTestResults();
      showToast("已恢复初始代码。", "success");
    }
    return;
  }
  if (action === "run-playground") return executePlaygroundRun();
  if (action === "load-sample") {
    const sample = PLAYGROUND_SAMPLES.find((item) => item.id === element.dataset.sample);
    if (sample && state.editor) {
      state.editor.setValue(sample.code, true);
      store.saveDraft(PLAYGROUND_KEY, sample.code);
      const file = document.getElementById("playground-file");
      if (file) file.textContent = sample.name;
      showToast(`已载入 ${sample.label} 示例。`, "success", 2200);
    }
    return;
  }
  if (action === "reset-playground") {
    if (state.editor) {
      state.editor.setValue(DEFAULT_PLAYGROUND, true);
      store.saveDraft(PLAYGROUND_KEY, DEFAULT_PLAYGROUND);
      document.getElementById("playground-file").textContent = "playground.cpp";
      const output = document.getElementById("playground-output");
      if (output) {
        output.className = "playground-output is-idle";
        output.textContent = "点击「编译并运行」后，程序输出会显示在这里。";
      }
      showToast("已恢复默认示例。", "success", 2200);
    }
    return;
  }
  if (action === "reset-progress") return openResetProgressModal();
  if (action === "confirm-reset-progress") {
    store.resetProgress();
    closeModal();
    showToast("学习进度已清空。", "success");
    renderApp({ preserveScroll: true });
    return;
  }
  if (action === "export-progress") return downloadProgress();
}

function setConsoleIdle() {
  const output = document.getElementById("console-output");
  const meta = document.getElementById("console-meta");
  const live = document.getElementById("console-live");
  if (output) {
    output.className = "console-output is-idle";
    output.textContent = "点击「运行示例」执行第一组输入，或点击「提交测试」跑完全部用例。";
  }
  if (meta) meta.textContent = "等待运行";
  if (live) live.className = "console-live";
}

function resetTestResults() {
  const list = document.getElementById("test-list");
  const summary = document.getElementById("result-summary");
  if (!state.lesson || !list) return;
  if (summary) summary.textContent = "尚未提交";
  list.innerHTML = state.lesson.exercise.tests
    .map(
      (test, index) => `
      <div class="test-pending" data-test-index="${index}">
        <span class="test-pending-index">TEST ${pad(index + 1)}</span>
        <span class="test-pending-name">${test.name}</span>
        <span class="test-pending-state">待运行</span>
      </div>`,
    )
    .join("");
}

document.addEventListener("click", (event) => {
  const actionEl = event.target.closest("[data-action]");
  if (!actionEl) return;
  const action = actionEl.dataset.action;
  if (action === "modal-backdrop") {
    if (event.target !== actionEl) return;
  }
  if (action === "close-modal" || action === "modal-backdrop") {
    closeModal();
    return;
  }
  handleAction(action, actionEl);
});

document.addEventListener("input", (event) => {
  if (event.target.id === "interview-search") filterInterviewBank();
  if (event.target.id === "atlas-search") filterAtlasTopics();
});

document.addEventListener("change", (event) => {
  if (event.target.matches("#compiler-select, #playground-compiler")) {
    store.setCompiler(event.target.value);
    showToast(`编译器已切换为 ${compilerLabel()}。`, "info", 1800);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    document.getElementById("site-header")?.classList.remove("menu-open");
    document.body.classList.remove("sidebar-open");
  }
});

window.addEventListener("hashchange", () => {
  if (state.editor && state.lesson) {
    store.saveDraft(state.lesson.id, state.editor.getValue());
  }
  state.route = parseRoute();
  document.getElementById("site-header")?.classList.remove("menu-open");
  renderApp();
});

window.addEventListener("scroll", updateReadingProgress, { passive: true });
window.addEventListener("resize", updateReadingProgress);
window.addEventListener("online", updateOnlineStatus);
window.addEventListener("offline", updateOnlineStatus);
window.addEventListener("pagehide", () => {
  if (state.editor && state.lesson) store.saveDraft(state.lesson.id, state.editor.getValue());
});

renderApp();
