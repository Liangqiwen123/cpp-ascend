export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

export function normalizeOutput(value) {
  return String(value ?? "")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "");
}

export function outputsMatch(expected, actual) {
  return normalizeOutput(expected) === normalizeOutput(actual);
}

export function splitDisplayLines(value) {
  const normalized = normalizeOutput(value);
  return normalized === "" ? [] : normalized.split("\n");
}

function lcsTable(a, b) {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = Array.from({ length: rows }, () => new Uint16Array(cols));
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      table[i][j] =
        a[i - 1] === b[j - 1]
          ? table[i - 1][j - 1] + 1
          : Math.max(table[i - 1][j], table[i][j - 1]);
    }
  }
  return table;
}

export function lineDiff(expected, actual) {
  const left = splitDisplayLines(expected);
  const right = splitDisplayLines(actual);
  const table = lcsTable(left, right);
  const rows = [];
  let i = left.length;
  let j = right.length;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && left[i - 1] === right[j - 1]) {
      rows.push({ type: "same", left: left[i - 1], right: right[j - 1], leftNo: i, rightNo: j });
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || table[i][j - 1] >= table[i - 1][j])) {
      rows.push({ type: "add", left: "", right: right[j - 1], leftNo: null, rightNo: j });
      j -= 1;
    } else {
      rows.push({ type: "remove", left: left[i - 1], right: "", leftNo: i, rightNo: null });
      i -= 1;
    }
  }
  return rows.reverse();
}

export function charDiff(expected, actual) {
  const a = Array.from(String(expected));
  const b = Array.from(String(actual));
  if (a.length > 600 || b.length > 600) {
    return {
      left: [{ text: expected, changed: false }],
      right: [{ text: actual, changed: false }],
    };
  }
  const table = lcsTable(a, b);
  const left = [];
  const right = [];
  let i = a.length;
  let j = b.length;
  const push = (parts, char, changed) => {
    const last = parts.at(-1);
    if (last && last.changed === changed) last.text = char + last.text;
    else parts.push({ text: char, changed });
  };
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      push(left, a[i - 1], false);
      push(right, b[j - 1], false);
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || table[i][j - 1] >= table[i - 1][j])) {
      push(right, b[j - 1], true);
      j -= 1;
    } else {
      push(left, a[i - 1], true);
      i -= 1;
    }
  }
  return { left: left.reverse(), right: right.reverse() };
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function debounce(fn, delay = 260) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  };
}

export function formatMinutes(total) {
  if (total < 60) return `${total} 分钟`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes === 0 ? `${hours} 小时` : `${hours} 小时 ${minutes} 分`;
}

export function formatTimeAgo(timestamp) {
  if (!timestamp) return "尚未开始";
  const diff = Date.now() - timestamp;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "刚刚";
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
  return new Date(timestamp).toLocaleDateString("zh-CN");
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function percent(part, total) {
  return total === 0 ? 0 : Math.round((part / total) * 100);
}

export function shuffleTail(message) {
  return escapeHtml(message);
}
