const KEYWORDS = new Set(
  `alignas alignof and and_eq asm auto bitand bitor break case catch class compl concept const consteval constexpr constinit const_cast continue co_await co_return co_yield decltype default delete do dynamic_cast else enum explicit export extern false for friend goto if inline mutable namespace new noexcept not not_eq nullptr operator or or_eq private protected public register reinterpret_cast requires return sizeof static static_assert static_cast struct switch synchronized template this thread_local throw true try typedef typeid typename union using virtual volatile while xor xor_eq override final`.split(
    " ",
  ),
);

const TYPES = new Set(
  `bool char char8_t char16_t char32_t double float int long short signed unsigned void wchar_t size_t ptrdiff_t int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t jint jlong jstring jboolean JNIEnv jobject jclass jmethodID`.split(
    " ",
  ),
);

const TOKEN_PATTERN =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(^[ \t]*#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b[A-Za-z_]\w*\b)|(\b(?:0[xX][0-9a-fA-F']+|\d[\d']*(?:\.\d+)?(?:[eE][+-]?\d+)?[fFlLuU]*)\b)/gm;

export function highlightCpp(source) {
  const code = String(source);
  let result = "";
  let lastIndex = 0;
  TOKEN_PATTERN.lastIndex = 0;

  for (let match = TOKEN_PATTERN.exec(code); match; match = TOKEN_PATTERN.exec(code)) {
    const index = match.index;
    result += escape(code.slice(lastIndex, index));
    const token = match[0];

    if (match[1]) {
      result += `<span class="tok-comment">${escape(token)}</span>`;
    } else if (match[2]) {
      result += `<span class="tok-pre">${escape(token)}</span>`;
    } else if (match[3]) {
      result += `<span class="tok-string">${escape(token)}</span>`;
    } else if (match[4]) {
      if (KEYWORDS.has(token)) {
        result += `<span class="tok-keyword">${escape(token)}</span>`;
      } else if (TYPES.has(token)) {
        result += `<span class="tok-type">${escape(token)}</span>`;
      } else if (/\s*\(/.test(code.slice(index + token.length, index + token.length + 8))) {
        result += `<span class="tok-fn">${escape(token)}</span>`;
      } else {
        result += escape(token);
      }
    } else if (match[5]) {
      result += `<span class="tok-number">${escape(token)}</span>`;
    } else {
      result += escape(token);
    }
    lastIndex = index + token.length;
  }

  result += escape(code.slice(lastIndex));
  if (result.endsWith("\n")) result += " ";
  return result;
}

function escape(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
