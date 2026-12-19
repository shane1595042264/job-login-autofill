"use strict";

// Bring-your-own-key AI, the same way Mayorly and shanejli.com do it: the
// provider is worked out from the key's format, the key's own model list is
// ranked cheapest first, and the first model that answers becomes the default.
// Loaded by the background worker (importScripts), which makes every call.

const AI_PROVIDERS = ["gemini", "openai", "anthropic", "xai"];

const PROVIDER_LABEL = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
  xai: "xAI Grok",
};

const AI_CALL_TIMEOUT_MS = 20 * 1000;
const SUPPORTED_KEYS =
  "Supported keys: Google Gemini (AQ. or AIza), OpenAI (sk-...), Anthropic (sk-ant-...) and xAI Grok (xai-...).";

// {provider} or {provider: null, reason}. Order matters: every Anthropic key
// also starts with "sk-", so "sk-ant-" is tested before OpenAI's bare "sk-".
function detectProvider(raw) {
  const key = raw.trim();
  if (!key) return { provider: null, reason: "Paste an API key." };
  if (/\s/.test(key)) return { provider: null, reason: "A key has no spaces in it. Paste only the key." };
  if (key.length < 20) return { provider: null, reason: "That is too short to be an API key." };
  if (key.startsWith("sk-ant-admin")) return { provider: null, reason: "That is an Anthropic Admin key, which can't run models. Create a regular API key in the Anthropic console." };
  if (key.startsWith("sk-ant-")) return { provider: "anthropic" };
  if (key.startsWith("sk-or-")) return { provider: null, reason: `OpenRouter keys aren't supported. ${SUPPORTED_KEYS}` };
  if (key.startsWith("sk-admin-")) return { provider: null, reason: "That is an OpenAI Admin key, which can't run models. Create a project API key." };
  if (key.startsWith("xai-")) return { provider: "xai" };
  if (key.startsWith("gsk_")) return { provider: null, reason: "That looks like a Groq key (gsk_). Groq isn't supported; xAI Grok keys start with xai-." };
  // Google AI Studio now issues "AQ." keys alongside the older "AIza" ones.
  if (/^AQ\.[0-9A-Za-z_-]+$/.test(key) || /^AIza[0-9A-Za-z_-]{35}$/.test(key)) return { provider: "gemini" };
  if (key.startsWith("sk-")) return { provider: "openai" };
  return { provider: null, reason: `Couldn't tell which provider this key is for. ${SUPPORTED_KEYS}` };
}

const keyHint = (key) => key.trim().slice(-4);

// --- Which models answer a text prompt, and which is cheapest ----------------

const NON_TEXT_MODEL =
  /embed|tts|transcribe|whisper|audio|realtime|speech|image|imagen|veo|lyria|sora|dall-?e|moderation|robotics|computer-use|deep-research|omni|nano-banana|search|aqa|gemma|learnlm|codex|instruct/i;

function isTextModel(provider, id) {
  if (NON_TEXT_MODEL.test(id)) return false;
  if (provider === "openai") return /^(gpt-|o\d|chatgpt-)/.test(id);
  if (provider === "anthropic") return id.startsWith("claude-");
  if (provider === "gemini") return id.startsWith("gemini-");
  return id.startsWith("grok-");
}

// List prices in USD per million tokens, [prefix, input, output]. The longest
// matching prefix wins; an unlisted model is priced by its tier word.
const KNOWN_PRICES = {
  openai: [
    ["gpt-5-nano", 0.05, 0.4], ["gpt-5-mini", 0.25, 2], ["gpt-5", 1.25, 10],
    ["gpt-4.1-nano", 0.1, 0.4], ["gpt-4.1-mini", 0.4, 1.6], ["gpt-4.1", 2, 8],
    ["gpt-4o-mini", 0.15, 0.6], ["gpt-4o", 2.5, 10], ["o4-mini", 1.1, 4.4], ["o3-mini", 1.1, 4.4], ["o3", 2, 8],
  ],
  anthropic: [
    ["claude-haiku-5-5", 0.1, 0.5], ["claude-haiku-4-5", 1, 5], ["claude-3-5-haiku", 0.8, 4], ["claude-3-haiku", 0.25, 1.25],
    ["claude-sonnet-5-5", 2, 10], ["claude-sonnet-5", 2, 10], ["claude-sonnet-4-6", 3, 15], ["claude-sonnet-4", 3, 15],
    ["claude-opus-5-5", 4, 20], ["claude-opus-5", 5, 25], ["claude-opus-4", 5, 25], ["claude-fable-5", 10, 50],
  ],
  gemini: [
    ["gemini-2.0-flash-lite", 0.075, 0.3], ["gemini-2.0-flash", 0.1, 0.4], ["gemini-2.5-flash-lite", 0.1, 0.4],
    ["gemini-2.5-flash", 0.3, 2.5], ["gemini-2.5-pro", 1.25, 10],
  ],
  xai: [
    ["grok-4-1-fast", 0.2, 0.5], ["grok-4-fast", 0.2, 0.5], ["grok-code-fast", 0.2, 1.5], ["grok-3-mini", 0.3, 0.5], ["grok-3", 3, 15], ["grok-4", 3, 15],
  ],
};

function tierPrice(provider, id) {
  const s = id.toLowerCase();
  if (provider === "gemini") return s.includes("lite") ? [0.1, 0.4] : s.includes("flash") ? [0.3, 2.5] : s.includes("pro") ? [1.25, 10] : [1, 8];
  if (provider === "openai") return s.includes("nano") ? [0.05, 0.4] : s.includes("mini") ? [0.25, 2] : /^o\d/.test(s) ? [2, 8] : [1.25, 10];
  if (provider === "anthropic") return s.includes("haiku") ? [1, 5] : s.includes("opus") ? [5, 25] : s.includes("fable") ? [10, 50] : [3, 15];
  return s.includes("mini") || s.includes("fast") ? [0.2, 0.5] : [3, 15];
}

function priceOf(provider, id) {
  let best = null;
  for (const row of KNOWN_PRICES[provider]) if (id.startsWith(row[0]) && (!best || row[0].length > best[0].length)) best = row;
  const [input, output] = best ? [best[1], best[2]] : tierPrice(provider, id);
  return { input, output, known: !!best };
}

const UNSTABLE_MODEL = /preview|exp|experimental|-\d{2}-\d{2,4}$/i;
const modelVersion = (id) => {
  const m = id.match(/(\d+(?:[.-]\d+)?)/);
  return m ? Number(m[1].replace("-", ".")) : 0;
};

// Text models, cheapest first; ties go to stable over preview, then the newer generation.
function rankModels(provider, ids) {
  return [...new Set(ids)]
    .filter((id) => isTextModel(provider, id))
    .map((id) => {
      const p = priceOf(provider, id);
      return { id, cost: p.input * 0.75 + p.output * 0.25, unstable: UNSTABLE_MODEL.test(id), version: modelVersion(id) };
    })
    .sort((a, b) => a.cost - b.cost || Number(a.unstable) - Number(b.unstable) || b.version - a.version || a.id.localeCompare(b.id))
    .map((m) => m.id);
}

// --- Calls ------------------------------------------------------------------

// kind: "auth" (bad key), "quota" (no credit), "model" (that model won't run),
// "permission" (Chrome doesn't allow that provider), "rate", "timeout", or "other".
class ProviderError extends Error {
  constructor(kind, status, message) {
    super(message);
    this.name = "ProviderError";
    this.kind = kind;
    this.status = status;
  }
}

function errorKind(status, message) {
  const m = message.toLowerCase();
  if (status === 401 || status === 403 || /api key not valid|invalid api key|incorrect api key|invalid x-api-key/.test(m)) return "auth";
  if (status === 402 || /credit balance|insufficient_quota|exceeded your current quota|billing/.test(m)) return "quota";
  if (status === 404 || /no longer available|does not exist|not found|not supported for generatecontent/.test(m)) return "model";
  if (status === 429) return "rate";
  return "other";
}

async function callProvider(url, init) {
  // Each provider's address is allowed in Chrome when its key is added.
  const { host, origin } = new URL(url);
  if (!(await chrome.permissions.contains({ origins: [`${origin}/*`] }))) {
    throw new ProviderError("permission", 0, `Chrome hasn't allowed the extension to reach ${host}. Press Re-check under Settings → AI and choose Allow.`);
  }
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(AI_CALL_TIMEOUT_MS) });
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      throw new ProviderError("timeout", 0, `No answer within ${AI_CALL_TIMEOUT_MS / 1000} seconds.`);
    }
    throw new ProviderError("other", 0, `Couldn't reach the provider: ${err.message}`);
  }
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    const raw = typeof body?.error === "string" ? body.error : body?.error?.message ?? body?.message ?? `HTTP ${res.status}`;
    const message = String(raw).replace(/\s+/g, " ").slice(0, 300);
    throw new ProviderError(errorKind(res.status, message), res.status, message);
  }
  return body;
}

const bearerHeaders = (key) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const geminiHeaders = (key) => ({ "x-goog-api-key": key, "Content-Type": "application/json" });
const anthropicHeaders = (key) => ({
  "x-api-key": key,
  "anthropic-version": "2023-06-01",
  // Anthropic refuses calls from browser code unless they say so; the key is the user's own.
  "anthropic-dangerous-direct-browser-access": "true",
  "Content-Type": "application/json",
});

const OPENAI_STYLE_URL = { openai: "https://api.openai.com/v1", xai: "https://api.x.ai/v1" };

async function listModels(provider, key) {
  if (provider === "gemini") {
    const b = await callProvider("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: geminiHeaders(key) });
    return (b.models || [])
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""));
  }
  if (provider === "anthropic") {
    const b = await callProvider("https://api.anthropic.com/v1/models?limit=100", { headers: anthropicHeaders(key) });
    return (b.data || []).map((m) => m.id);
  }
  const b = await callProvider(`${OPENAI_STYLE_URL[provider]}/models`, { headers: bearerHeaders(key) });
  return (b.data || []).map((m) => m.id);
}

// Reasoning models spend hidden tokens before the visible answer.
const isReasoningModel = (provider, model) =>
  (provider === "openai" && /^(gpt-5|o\d)/.test(model)) || (provider === "xai" && model.includes("grok-3-mini"));

// One system prompt, one user prompt, the answer's text.
async function generate(provider, key, model, { system, prompt, maxTokens }) {
  if (provider === "gemini") {
    const b = await callProvider(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: geminiHeaders(key),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        // Thinking off: a yes/no doesn't need it, and it can take longer than the deadline.
        generationConfig: { temperature: 0, maxOutputTokens: maxTokens + 1024, thinkingConfig: { thinkingBudget: 0 } },
      }),
    });
    return (b.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  }
  if (provider === "anthropic") {
    const b = await callProvider("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: anthropicHeaders(key),
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: prompt }] }),
    });
    return (b.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
  }
  const reasoning = isReasoningModel(provider, model);
  const limit = maxTokens + (reasoning ? 1024 : 0);
  const b = await callProvider(`${OPENAI_STYLE_URL[provider]}/chat/completions`, {
    method: "POST",
    headers: bearerHeaders(key),
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
      ...(provider === "openai" ? { max_completion_tokens: limit } : { max_tokens: limit }),
      ...(reasoning ? { reasoning_effort: "low" } : {}),
    }),
  });
  return b.choices?.[0]?.message?.content || "";
}

// --- Saved keys (encrypted by vault.js, this computer only, never synced) ----

const JUDGE_SYSTEM =
  "You read job application websites. An automated sign-in with the user's email and password " +
  "was just submitted, and the login page came back showing the text below. Decide whether that " +
  "text says the sign-in was rejected because the account doesn't exist or the email / user name / " +
  "password wasn't accepted, so the next step is to register a new account. Answer false for " +
  "anything else: CAPTCHA or robot checks, server or network errors, password-expired or locked " +
  'notices, cookie banners, ordinary page text. Reply with JSON only: {"loginRejected": true} or ' +
  '{"loginRejected": false}.';
// Every key check asks about this real error (D.R. Horton's Taleo); the right answer is true.
const SAMPLE_LOGIN_ERROR = "The user name and password combination you entered does not correspond to a registered user.";
const MAX_MODEL_PROBES = 4;
const EMAIL_RE = /[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}/gi;
const WORD_RE = /[\p{L}\p{M}]+/gu; // a run of letters, in any language
const PHONE_LIKE_RE = /\+?\(?\d[\d\s().-]{5,}\d/g; // digits with the spaces, dashes, dots and brackets phone numbers use

const pageTextPrompt = (text) => `Text on the page:\n"""\n${text}\n"""`;

function parseVerdict(answer) {
  const m = answer.match(/loginRejected"?\s*:\s*(true|false)/i) || answer.trim().match(/^(true|false|yes|no)\b/i);
  if (!m) throw new ProviderError("other", 0, `The model didn't answer yes or no ("${answer.slice(0, 60)}").`);
  return /^(true|yes)$/i.test(m[1]);
}

async function askModel(provider, key, model, text) {
  return parseVerdict(await generate(provider, key, model, { system: JUDGE_SYSTEM, prompt: pageTextPrompt(text), maxTokens: 20 }));
}

async function loadKeys() {
  const { aiKeys = [], aiPreferredProvider = null } = await chrome.storage.local.get(["aiKeys", "aiPreferredProvider"]);
  // Versions before 3.1.0 saved the key itself as plain text.
  const keys = await Promise.all(aiKeys.map(async (k) => ({ ...k, key: typeof k.key === "string" ? k.key : await unseal(k.key) })));
  return { keys: keys.filter((k) => k.key), preferred: aiPreferredProvider };
}

async function encryptOldKeys() {
  const { aiKeys = [] } = await chrome.storage.local.get("aiKeys");
  if (aiKeys.some((k) => typeof k.key === "string")) await changeKeys(() => {});
}

// Changes run one at a time so two quick clicks can't overwrite each other.
let keyQueue = Promise.resolve();
function changeKeys(fn) {
  const run = keyQueue.then(async () => {
    const state = await loadKeys();
    await fn(state);
    const aiKeys = await Promise.all(state.keys.map(async (k) => ({ ...k, key: await seal(k.key) })));
    await chrome.storage.local.set({ aiKeys, aiPreferredProvider: state.preferred });
  });
  keyQueue = run.catch(() => {});
  return run;
}

// List the key's models, then ask the cheapest few about the sample error until
// one answers. Throws a sentence for the settings page when the key can't work.
async function checkKey(provider, key) {
  let listed;
  try {
    listed = await listModels(provider, key);
  } catch (err) {
    if (err.kind === "auth") throw new Error(`${PROVIDER_LABEL[provider]} rejected this key: ${err.message}`);
    throw new Error(`Couldn't list this key's models: ${err.message}`);
  }
  const models = rankModels(provider, listed);
  if (!models.length) throw new Error("This key can't use any text model.");
  let last = null;
  for (const model of models.slice(0, MAX_MODEL_PROBES)) {
    try {
      const sampleVerdict = await askModel(provider, key, model, SAMPLE_LOGIN_ERROR);
      return { models, defaultModel: model, sampleVerdict };
    } catch (err) {
      if (err.kind === "auth") throw new Error(`${PROVIDER_LABEL[provider]} rejected this key: ${err.message}`);
      if (err.kind === "quota") throw new Error(`The key is valid but the account can't run models: ${err.message}`);
      last = err;
    }
  }
  throw new Error(`None of the cheapest models answered${last ? `: ${last.message}` : "."}`);
}

// Check a pasted key and save it, replacing any earlier key for that provider.
// keepIfFailing saves a key that fails its check too (for moving an old key over).
async function addKey(raw, { keepIfFailing = false } = {}) {
  const key = raw.trim();
  const detected = detectProvider(key);
  if (!detected.provider) throw new Error(detected.reason);
  const { provider } = detected;
  let result = null;
  let failure = null;
  try {
    result = await checkKey(provider, key);
  } catch (err) {
    if (!keepIfFailing) throw err;
    failure = err.message;
  }
  await changeKeys((state) => {
    const old = state.keys.find((k) => k.provider === provider);
    const record = {
      id: old?.id || crypto.randomUUID(),
      provider,
      key,
      keyHint: keyHint(key),
      models: result?.models || old?.models || [],
      defaultModel: result?.defaultModel || null,
      preferredModel: old?.preferredModel && result?.models.includes(old.preferredModel) ? old.preferredModel : null,
      sampleVerdict: result?.sampleVerdict ?? null,
      status: result ? "ok" : "failing",
      lastError: failure,
      checkedAt: Date.now(),
    };
    state.keys = [...state.keys.filter((k) => k.provider !== provider), record];
  });
  return { provider };
}

async function recheckKey(id) {
  const { keys } = await loadKeys();
  const saved = keys.find((k) => k.id === id);
  if (!saved) return;
  let result = null;
  let failure = null;
  try {
    result = await checkKey(saved.provider, saved.key);
  } catch (err) {
    failure = err.message;
  }
  await changeKeys((state) => {
    const k = state.keys.find((x) => x.id === id);
    if (!k) return;
    Object.assign(k, result
      ? { models: result.models, defaultModel: result.defaultModel, sampleVerdict: result.sampleVerdict, status: "ok", lastError: null,
          preferredModel: k.preferredModel && result.models.includes(k.preferredModel) ? k.preferredModel : null }
      : { status: "failing", lastError: failure });
    k.checkedAt = Date.now();
  });
}

const removeKey = (id) =>
  changeKeys((state) => {
    const gone = state.keys.find((k) => k.id === id);
    state.keys = state.keys.filter((k) => k.id !== id);
    if (gone && state.preferred === gone.provider) state.preferred = null;
  });

const setKeyModel = (id, model) =>
  changeKeys((state) => {
    const k = state.keys.find((x) => x.id === id);
    if (k && (model === null || k.models.includes(model))) k.preferredModel = model;
  });

const useProviderFirst = (provider) =>
  changeKeys((state) => {
    state.preferred = AI_PROVIDERS.includes(provider) ? provider : null;
  });

// The working key to use: the one marked "use first", else the oldest working one.
function pickKey({ keys, preferred }) {
  const working = keys.filter((k) => k.status === "ok" && k.defaultModel);
  return working.find((k) => k.provider === preferred) || working[0] || null;
}

// Sites echo back what was typed, and the AI doesn't need it. Email addresses,
// the saved first and last name, and the saved phone number are blanked out,
// addresses first so a name inside one can't leave part of it behind. Names are
// matched as whole words in any case, so "Rob" catches "ROB LEE" but leaves
// "Robot check" alone. A phone number is matched by its last 7 digits, however
// the page writes it. Worker only: loadAccount is in vault.js.
async function maskPersonal(rawText) {
  const { firstName, lastName, phone } = await loadAccount();
  const names = new Set(`${firstName || ""} ${lastName || ""}`.toLowerCase().match(WORD_RE)?.filter((w) => w.length > 1));
  let text = String(rawText)
    .replace(EMAIL_RE, "[email]")
    .replace(WORD_RE, (w) => (names.has(w.toLowerCase()) ? "[name]" : w));
  const last7 = String(phone || "").replace(/\D/g, "").slice(-7);
  if (last7.length === 7) text = text.replace(PHONE_LIKE_RE, (m) => (m.replace(/\D/g, "").includes(last7) ? "[phone]" : m));
  return text;
}

// {failed: true/false, via} from the user's key, else Chrome's on-device model;
// {failed: null} when AI is off or there's none. Errors reach the content
// script, which then falls back to its keyword check.
async function judgeLoginError(rawText) {
  const { aiJudge } = await chrome.storage.sync.get(DEFAULTS);
  if (!aiJudge) return { failed: null };
  const text = await maskPersonal(rawText);
  // Only keys whose provider Chrome allows right now. A key that lost access
  // isn't marked failing, so it works again as soon as Chrome allows it.
  const { keys, preferred } = await loadKeys();
  const usable = [];
  for (const key of keys) {
    const origin = AI_ORIGINS[key.provider];
    if (origin && (await chrome.permissions.contains({ origins: [origin] }))) usable.push(key);
  }
  const k = pickKey({ keys: usable, preferred });
  if (k) {
    const model = k.preferredModel || k.defaultModel;
    try {
      return { failed: await askModel(k.provider, k.key, model, text), via: `${PROVIDER_LABEL[k.provider]} (${model})` };
    } catch (err) {
      if (err.kind === "auth" || err.kind === "quota") {
        await changeKeys((state) => {
          const saved = state.keys.find((x) => x.id === k.id);
          if (saved) Object.assign(saved, { status: "failing", lastError: err.message, checkedAt: Date.now() });
        });
      }
      throw err;
    }
  }
  const onDevice = await askChromeAi(text);
  return { failed: onDevice, via: onDevice === null ? null : "Chrome's on-device AI" };
}

// What Chrome's on-device model is asked to read and write.
const ON_DEVICE_LANGUAGES = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };

// Chrome's built-in model (Gemini Nano); null when this computer doesn't have it.
async function askChromeAi(text) {
  if (typeof LanguageModel === "undefined") return null;
  if ((await LanguageModel.availability(ON_DEVICE_LANGUAGES)) !== "available") return null;
  const session = await LanguageModel.create({ ...ON_DEVICE_LANGUAGES, initialPrompts: [{ role: "system", content: JUDGE_SYSTEM }] });
  try {
    const answer = await Promise.race([
      session.prompt(pageTextPrompt(text), {
        responseConstraint: { type: "object", properties: { loginRejected: { type: "boolean" } }, required: ["loginRejected"] },
      }),
      new Promise((_, reject) => setTimeout(() => reject(new ProviderError("timeout", 0, "On-device AI took too long.")), AI_CALL_TIMEOUT_MS)),
    ]);
    return parseVerdict(answer);
  } finally {
    session.destroy();
  }
}

// Version 2.9.0 kept one Gemini key in synced settings. Move it here, once.
async function moveOldGeminiKey() {
  const { geminiKey } = await chrome.storage.sync.get("geminiKey");
  if (!geminiKey) return;
  await chrome.storage.sync.remove(["geminiKey", "geminiModel"]);
  await addKey(geminiKey, { keepIfFailing: true }).catch(() => {});
}
