/* Pixora — AI Text-to-Image Studio by Vision Forge */
/* global React, ReactDOM, htm */

const html = htm.bind(React.createElement);
const { useState, useEffect, useCallback, useMemo } = React;

const TOKEN_STORAGE_KEY = "pixora_auth_token";

const EXAMPLE_PROMPTS = [
  "A futuristic city with flying cars, neon lights, and a beautiful sunset.",
  "An anime mountain shrine overlooking glowing clouds at twilight with warm lanterns.",
  "Minimalist 3D geometric spheres floating above a reflective neon grid in space.",
  "A mystical forest valley and glowing emerald aurora over tranquil mountain water.",
  "Golden sunset over ocean waves with dramatic volumetric clouds and distant sailboats.",
];

const DEFAULT_STYLES = [
  { id: "Realistic", label: "Realistic", description: "Photorealistic lighting & crisp depth", badge_color: "#0ea5e9" },
  { id: "Anime", label: "Anime", description: "Vibrant cel-shaded Japanese animation", badge_color: "#ec4899" },
  { id: "3D Art", label: "3D Art", description: "Sculpted 3D render & global illumination", badge_color: "#8b5cf6" },
  { id: "Digital Painting", label: "Digital Painting", description: "Expressive concept-art brushstrokes", badge_color: "#f59e0b" },
  { id: "Fantasy", label: "Fantasy", description: "Ethereal glow & mythical atmosphere", badge_color: "#10b981" },
  { id: "Cartoon", label: "Cartoon", description: "Bold outlines & playful vivid colors", badge_color: "#f97316" },
];

const DEFAULT_DIMENSIONS = [
  { id: "Square", label: "Square (1:1)", ratio: "1:1", width: 768, height: 768, description: "Balanced framing" },
  { id: "Portrait", label: "Portrait (3:4)", ratio: "3:4", width: 576, height: 768, description: "Tall vertical framing" },
  { id: "Landscape", label: "Landscape (16:9)", ratio: "16:9", width: 896, height: 512, description: "Wide cinematic framing" },
];

async function apiRequest(path, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const detail =
      (data && typeof data === "object" && (data.detail || data.message)) ||
      (typeof data === "string" && data) ||
      `Request failed (${response.status})`;
    const err = new Error(Array.isArray(detail) ? detail.map((d) => d.msg).join(", ") : detail);
    err.status = response.status;
    throw err;
  }
  return data;
}

function buildAssetUrl(baseUrl, token) {
  if (!baseUrl) return "";
  if (!token) return baseUrl;
  const sep = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${sep}token=${encodeURIComponent(token)}`;
}

function buildDownloadUrl(imageId, format, token) {
  const base = `/api/images/${encodeURIComponent(imageId)}/download?format=${encodeURIComponent(format)}`;
  return token ? `${base}&token=${encodeURIComponent(token)}` : base;
}

function formatDate(isoString) {
  try {
    return new Date(isoString).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoString;
  }
}

/* ---------- Icons ---------- */
function PixoraLogo({ size = 34 }) {
  return html`
    <svg width=${size} height=${size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="pixoraGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="50%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#e879f9" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="10" fill="url(#pixoraGrad)" fillOpacity="0.16" stroke="url(#pixoraGrad)" strokeWidth="2" />
      <path d="M13 28V12H21.5C24.8 12 27 14.1 27 17.2C27 20.3 24.8 22.4 21.5 22.4H16.8V28H13ZM16.8 19.2H21.1C22.6 19.2 23.4 18.4 23.4 17.2C23.4 16 22.6 15.2 21.1 15.2H16.8V19.2Z" fill="white" />
      <path d="M29.5 8.5L30.4 10.9L32.8 11.8L30.4 12.7L29.5 15.1L28.6 12.7L26.2 11.8L28.6 10.9L29.5 8.5Z" fill="#38bdf8" />
    </svg>
  `;
}

function SparklesIcon({ className = "w-4 h-4" }) {
  return html`
    <svg className=${className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
    </svg>
  `;
}

function DownloadIcon({ className = "w-4 h-4" }) {
  return html`
    <svg className=${className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  `;
}

function HeartIcon({ filled = false, className = "w-4 h-4" }) {
  return html`
    <svg className=${className} viewBox="0 0 24 24" fill=${filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  `;
}

function TrashIcon({ className = "w-4 h-4" }) {
  return html`
    <svg className=${className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  `;
}

function WandIcon({ className = "w-4 h-4" }) {
  return html`
    <svg className=${className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 4V2" /><path d="M15 16v-2" /><path d="M8 9h2" /><path d="M20 9h2" />
      <path d="M17.8 11.8 19 13" /><path d="M15 9h0" /><path d="M17.8 6.2 19 5" />
      <path d="m3 21 9-9" /><path d="M12.2 6.2 11 5" />
    </svg>
  `;
}

/* ---------- Navigation ---------- */
function Navbar({ route, navigate, user, onLogout, appConfig }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { path: "/", label: "Home" },
    { path: "/generate", label: "Generate" },
    { path: "/creations", label: "My Creations" },
    { path: "/about", label: "About" },
  ];

  const handleNav = (path) => {
    setMobileOpen(false);
    navigate(path);
  };

  return html`
    <header className="sticky top-0 z-40 glass-panel border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick=${() => handleNav("/")}
            className="flex items-center gap-3 text-left group focus:outline-none"
          >
            <${PixoraLogo} size=${36} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-white group-hover:text-cyan-300 transition-colors">
                  Pixora
                </span>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  by Vision Forge
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-none">AI Text-to-Image Studio</p>
            </div>
          </button>

          <nav className="hidden md:flex items-center gap-1">
            ${navItems.map((item) => {
              const active = route === item.path;
              return html`
                <button
                  key=${item.path}
                  type="button"
                  onClick=${() => handleNav(item.path)}
                  className=${`px-3.5 py-2 rounded-lg text-sm font-medium transition-all ${
                    active
                      ? "bg-indigo-500/20 text-white border border-indigo-400/30 shadow-sm"
                      : "text-slate-300 hover:text-white hover:bg-slate-800/60"
                  }`}
                >
                  ${item.label}
                </button>
              `;
            })}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <span
              title="Active image generation engine"
              className=${`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                appConfig.provider_mode === "hosted"
                  ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                  : "bg-cyan-500/10 text-cyan-300 border-cyan-500/30"
              }`}
            >
              <span className=${`w-1.5 h-1.5 rounded-full ${appConfig.provider_mode === "hosted" ? "bg-emerald-400" : "bg-cyan-400"}`}></span>
              ${appConfig.provider_mode === "hosted" ? `Hosted (${appConfig.active_provider})` : "Local ArtSynth"}
            </span>

            ${user
              ? html`
                  <div className="flex items-center gap-2.5 pl-2 border-l border-slate-800">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 flex items-center justify-center text-xs font-bold text-white uppercase">
                      ${user.name.slice(0, 1)}
                    </div>
                    <div className="text-left leading-tight">
                      <div className="text-xs font-semibold text-white">${user.name}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-[130px]">${user.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick=${onLogout}
                      className="ml-1 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition"
                    >
                      Logout
                    </button>
                  </div>
                `
              : html`
                  <button
                    type="button"
                    onClick=${() => handleNav("/auth")}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 shadow-md shadow-indigo-500/20 transition"
                  >
                    Sign In
                  </button>
                `}
          </div>

          <button
            type="button"
            onClick=${() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Toggle menu"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              ${mobileOpen
                ? html`<path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />`
                : html`<path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />`}
            </svg>
          </button>
        </div>

        ${mobileOpen &&
        html`
          <div className="md:hidden pb-4 pt-2 border-t border-slate-800 space-y-2 fade-in">
            ${navItems.map(
              (item) => html`
                <button
                  key=${item.path}
                  type="button"
                  onClick=${() => handleNav(item.path)}
                  className=${`block w-full text-left px-3 py-2 rounded-lg text-sm font-medium ${
                    route === item.path ? "bg-indigo-500/20 text-white" : "text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  ${item.label}
                </button>
              `
            )}
            <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
              ${user
                ? html`
                    <span className="text-xs text-slate-300">Signed in as <strong>${user.name}</strong></span>
                    <button
                      type="button"
                      onClick=${() => {
                        setMobileOpen(false);
                        onLogout();
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-white"
                    >
                      Logout
                    </button>
                  `
                : html`
                    <button
                      type="button"
                      onClick=${() => handleNav("/auth")}
                      className="w-full py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500"
                    >
                      Sign In / Register
                    </button>
                  `}
            </div>
          </div>
        `}
      </div>
    </header>
  `;
}

/* ---------- Home Page ---------- */
function HomePage({ samples, stylesList, onQuickGenerate, onUseSamplePrompt, navigate }) {
  const [quickPrompt, setQuickPrompt] = useState(
    "A futuristic city with flying cars, neon lights, and a beautiful sunset."
  );
  const [quickStyle, setQuickStyle] = useState("Realistic");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!quickPrompt.trim()) return;
    onQuickGenerate(quickPrompt.trim(), quickStyle);
  };

  return html`
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-16 fade-in">
      <!-- Hero + Prompt Bar -->
      <section className="text-center max-w-4xl mx-auto space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-panel text-xs font-medium text-cyan-300 border border-cyan-500/30">
          <${SparklesIcon} className="w-3.5 h-3.5" />
          <span>Vision Forge Presents • Pixora AI Studio</span>
        </div>

        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.1]">
          Transform Words Into <span className="gradient-text">Digital Artwork</span>
        </h1>

        <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
          Describe your imagination in plain language, pick an artistic style and aspect ratio,
          and let Pixora generate, preview, and export high-resolution imagery in seconds.
        </p>

        <form onSubmit=${handleSubmit} className="glass-panel rounded-2xl p-3 sm:p-4 shadow-2xl shadow-indigo-950/50 text-left space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value=${quickPrompt}
              onInput=${(e) => setQuickPrompt(e.target.value)}
              placeholder="Describe the image you want to create..."
              className="flex-1 bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-3.5 text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              minLength="3"
              required
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-semibold text-white bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-500 hover:brightness-110 shadow-lg shadow-indigo-500/25 transition whitespace-nowrap"
            >
              <${SparklesIcon} className="w-4 h-4" />
              <span>Generate Image</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-slate-400 mr-1">Style:</span>
            ${stylesList.map((st) => {
              const active = quickStyle === st.id;
              return html`
                <button
                  key=${st.id}
                  type="button"
                  onClick=${() => setQuickStyle(st.id)}
                  className=${`px-3 py-1 rounded-full text-xs font-medium transition border ${
                    active
                      ? "bg-indigo-500/25 text-white border-indigo-400"
                      : "bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200"
                  }`}
                >
                  ${st.label}
                </button>
              `;
            })}
          </div>
        </form>
      </section>

      <!-- Sample Showcase -->
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-white">Sample AI Creations</h2>
            <p className="text-sm text-slate-400 mt-1">
              Explore styles and dimensions—click any sample to load its prompt into the studio.
            </p>
          </div>
          <button
            type="button"
            onClick=${() => navigate("/generate")}
            className="text-sm font-medium text-cyan-400 hover:text-cyan-300 transition self-start sm:self-auto"
          >
            Open Full Studio →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          ${samples.map(
            (item) => html`
              <article
                key=${item.id}
                className="glass-panel rounded-2xl overflow-hidden flex flex-col group hover:border-indigo-400/50 transition"
              >
                <div className="relative aspect-square bg-slate-900 overflow-hidden">
                  <img
                    src=${item.image_url}
                    alt=${item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                  <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-950/80 text-white border border-slate-700/70">
                      ${item.style}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-950/80 text-slate-300 border border-slate-700/70">
                      ${item.dimension}
                    </span>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-white text-sm">${item.title}</h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">${item.prompt}</p>
                  </div>
                  <button
                    type="button"
                    onClick=${() => onUseSamplePrompt(item.prompt, item.style, item.dimension)}
                    className="w-full py-2 rounded-lg text-xs font-semibold text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 transition"
                  >
                    Try This Prompt
                  </button>
                </div>
              </article>
            `
          )}
        </div>
      </section>

      <!-- Capabilities -->
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="glass-panel rounded-2xl p-6 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <${SparklesIcon} className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-white">6 Curated Artistic Styles</h3>
          <p className="text-sm text-slate-400">
            Switch effortlessly between Realistic, Anime, 3D Art, Digital Painting, Fantasy, and Cartoon presets.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <${DownloadIcon} className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-white">Instant PNG & JPEG Export</h3>
          <p className="text-sm text-slate-400">
            Preview generated artwork at full clarity in Square, Portrait, or Landscape ratios and download anytime.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-fuchsia-500/15 border border-fuchsia-500/30 flex items-center justify-center text-fuchsia-400">
            <${HeartIcon} filled=${true} className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-white">Private My Creations Vault</h3>
          <p className="text-sm text-slate-400">
            Sign in to automatically store your generation history, favourite highlights, and manage your library.
          </p>
        </div>
      </section>
    </div>
  `;
}

/* ---------- Generate Page ---------- */
function GeneratePage({
  token,
  user,
  stylesList,
  dimensionsList,
  initialDraft,
  autoRunSignal,
  onClearAutoRun,
  onOpenModal,
  onRequireAuthToSave,
}) {
  const [prompt, setPrompt] = useState(
    initialDraft.prompt || "A futuristic city with flying cars, neon lights, and a beautiful sunset."
  );
  const [style, setStyle] = useState(initialDraft.style || "Realistic");
  const [dimension, setDimension] = useState(initialDraft.dimension || "Square");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [useEnhancer, setUseEnhancer] = useState(true);
  const [count, setCount] = useState(1);
  const [seed, setSeed] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [loading, setLoading] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (initialDraft.prompt) setPrompt(initialDraft.prompt);
    if (initialDraft.style) setStyle(initialDraft.style);
    if (initialDraft.dimension) setDimension(initialDraft.dimension);
  }, [initialDraft]);

  const runGeneration = useCallback(
    async (promptVal, styleVal, dimVal) => {
      const cleaned = (promptVal || "").trim();
      if (cleaned.length < 3) {
        setError("Please enter a prompt of at least 3 characters.");
        return;
      }
      setError("");
      setNotice("");
      setLoading(true);
      try {
        const body = {
          prompt: cleaned,
          style: styleVal,
          dimension: dimVal,
          negative_prompt: negativePrompt.trim(),
          enhance_prompt: useEnhancer,
          count: Number(count),
          seed: seed.trim() ? Number(seed.trim()) : null,
        };
        const res = await apiRequest(
          "/api/generate",
          { method: "POST", body: JSON.stringify(body) },
          token
        );
        setResults(res.images || []);
        if (res.notice) setNotice(res.notice);
      } catch (err) {
        setError(err.message || "Failed to generate image. Please try again.");
      } finally {
        setLoading(false);
      }
    },
    [negativePrompt, useEnhancer, count, seed, token]
  );

  useEffect(() => {
    if (autoRunSignal > 0 && initialDraft.prompt) {
      onClearAutoRun();
      runGeneration(initialDraft.prompt, initialDraft.style || "Realistic", initialDraft.dimension || "Square");
    }
  }, [autoRunSignal, initialDraft, onClearAutoRun, runGeneration]);

  const handleEnhancePrompt = async () => {
    if (prompt.trim().length < 3) {
      setError("Enter at least 3 characters before enhancing your prompt.");
      return;
    }
    setEnhancing(true);
    setError("");
    try {
      const res = await apiRequest("/api/enhance-prompt", {
        method: "POST",
        body: JSON.stringify({ prompt: prompt.trim(), style }),
      });
      setPrompt(res.enhanced_prompt);
    } catch (err) {
      setError(err.message || "Could not enhance prompt.");
    } finally {
      setEnhancing(false);
    }
  };

  const handleToggleFavorite = async (img) => {
    if (!token) {
      onRequireAuthToSave(img.id);
      return;
    }
    try {
      let target = img;
      if (!img.user_id) {
        target = await apiRequest(`/api/images/${img.id}/claim`, { method: "POST" }, token);
      }
      const updated = await apiRequest(`/api/images/${target.id}/favorite`, { method: "PATCH" }, token);
      setResults((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleClaimGuestImage = async (img) => {
    if (!token) {
      onRequireAuthToSave(img.id);
      return;
    }
    try {
      const claimed = await apiRequest(`/api/images/${img.id}/claim`, { method: "POST" }, token);
      setResults((prev) => prev.map((item) => (item.id === claimed.id ? claimed : item)));
      setNotice("Saved to your My Creations library.");
    } catch (err) {
      setError(err.message);
    }
  };

  return html`
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">AI Image Generation Studio</h1>
          <p className="text-sm text-slate-400">
            Craft prompts, choose an artistic style, and preview results in real time.
          </p>
        </div>
        ${user &&
        html`
          <span className="text-xs px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 self-start">
            Auto-saving creations to ${user.name}'s library
          </span>
        `}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Controls Panel -->
        <form
          onSubmit=${(e) => {
            e.preventDefault();
            runGeneration(prompt, style, dimension);
          }}
          className="lg:col-span-5 glass-panel rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="prompt-input" className="text-sm font-semibold text-white">
                Text Prompt
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled=${enhancing || loading}
                  onClick=${handleEnhancePrompt}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 disabled:opacity-50 transition"
                >
                  <${WandIcon} className="w-3.5 h-3.5" />
                  <span>${enhancing ? "Enhancing..." : "Enhance Prompt"}</span>
                </button>
                <span className="text-xs text-slate-500">${prompt.length}/1000</span>
              </div>
            </div>

            <textarea
              id="prompt-input"
              rows="4"
              maxLength="1000"
              value=${prompt}
              onInput=${(e) => setPrompt(e.target.value)}
              placeholder="e.g., A futuristic city with flying cars, neon lights, and a beautiful sunset."
              className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl p-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
              required
            />

            <div className="flex flex-wrap gap-1.5 pt-1">
              ${EXAMPLE_PROMPTS.slice(0, 3).map(
                (ex, i) => html`
                  <button
                    key=${i}
                    type="button"
                    onClick=${() => setPrompt(ex)}
                    className="text-[11px] px-2.5 py-1 rounded-md bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 truncate max-w-[200px]"
                    title=${ex}
                  >
                    + ${ex.slice(0, 28)}...
                  </button>
                `
              )}
            </div>
          </div>

          <!-- Style Selection -->
          <div className="space-y-2.5">
            <label className="text-sm font-semibold text-white block">Artistic Style</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
              ${stylesList.map((st) => {
                const selected = style === st.id;
                return html`
                  <button
                    key=${st.id}
                    type="button"
                    onClick=${() => setStyle(st.id)}
                    className=${`p-3 rounded-xl border text-left transition ${
                      selected
                        ? "bg-indigo-500/20 border-indigo-400 shadow-sm shadow-indigo-500/20"
                        : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style=${{ backgroundColor: st.badge_color || "#6366f1" }}
                      ></span>
                      <span className="text-xs font-semibold text-white">${st.label}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">${st.description}</p>
                  </button>
                `;
              })}
            </div>
          </div>

          <!-- Dimensions -->
          <div className="space-y-2.5">
            <label className="text-sm font-semibold text-white block">Image Dimensions</label>
            <div className="grid grid-cols-3 gap-2.5">
              ${dimensionsList.map((dim) => {
                const selected = dimension === dim.id;
                const boxClass =
                  dim.id === "Square"
                    ? "w-5 h-5"
                    : dim.id === "Portrait"
                    ? "w-4 h-6"
                    : "w-6 h-4";
                return html`
                  <button
                    key=${dim.id}
                    type="button"
                    onClick=${() => setDimension(dim.id)}
                    className=${`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition ${
                      selected
                        ? "bg-cyan-500/15 border-cyan-400 text-white"
                        : "bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className=${`${boxClass} rounded-sm border-2 ${selected ? "border-cyan-400 bg-cyan-400/20" : "border-slate-500"}`}></div>
                    <span className="text-xs font-semibold">${dim.id}</span>
                    <span className="text-[10px] text-slate-400">${dim.ratio}</span>
                  </button>
                `;
              })}
            </div>
          </div>

          <!-- Advanced Toggle -->
          <div className="pt-1 border-t border-slate-800/80">
            <button
              type="button"
              onClick=${() => setShowAdvanced((v) => !v)}
              className="text-xs font-medium text-slate-400 hover:text-white flex items-center justify-between w-full py-1"
            >
              <span>Advanced Options (Count, Negative Prompt, Seed)</span>
              <span>${showAdvanced ? "▲" : "▼"}</span>
            </button>

            ${showAdvanced &&
            html`
              <div className="mt-3 space-y-3 pt-2 fade-in">
                <div className="flex items-center justify-between gap-4">
                  <label className="text-xs text-slate-300">Auto-Enhance Style Keywords</label>
                  <input
                    type="checkbox"
                    checked=${useEnhancer}
                    onChange=${(e) => setUseEnhancer(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Images (1–2)</label>
                    <select
                      value=${count}
                      onChange=${(e) => setCount(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                    >
                      <option value="1">1 Image</option>
                      <option value="2">2 Variations</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Seed (Optional)</label>
                    <input
                      type="number"
                      min="0"
                      max="2147483647"
                      value=${seed}
                      onInput=${(e) => setSeed(e.target.value)}
                      placeholder="Random"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Negative Prompt</label>
                  <input
                    type="text"
                    value=${negativePrompt}
                    onInput=${(e) => setNegativePrompt(e.target.value)}
                    placeholder="Things to avoid (e.g., blurry, distorted)"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>
            `}
          </div>

          <button
            type="submit"
            disabled=${loading}
            className="w-full py-3.5 rounded-xl font-semibold text-white bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-500 hover:brightness-110 disabled:opacity-60 shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition"
          >
            ${loading
              ? html`
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                  <span>Generating Artwork...</span>
                `
              : html`
                  <${SparklesIcon} className="w-4 h-4" />
                  <span>Generate Image</span>
                `}
          </button>
        </form>

        <!-- Preview Stage -->
        <div className="lg:col-span-7 space-y-4">
          ${error &&
          html`
            <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-sm">
              <strong>Generation Error:</strong> ${error}
            </div>
          `}

          ${notice &&
          html`
            <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 text-xs">
              ${notice}
            </div>
          `}

          ${loading &&
          html`
            <div className="glass-panel rounded-2xl p-6 space-y-4">
              <div className="aspect-square max-h-[460px] w-full rounded-xl shimmer-box flex flex-col items-center justify-center gap-3 p-6 text-center">
                <div className="w-10 h-10 border-4 border-indigo-400/30 border-t-cyan-400 rounded-full animate-spin"></div>
                <p className="text-sm font-medium text-white">Synthesizing your ${style} masterpiece...</p>
                <p className="text-xs text-slate-400 max-w-sm">
                  Rendering ${dimension} composition for "${prompt.slice(0, 70)}${prompt.length > 70 ? "..." : ""}"
                </p>
              </div>
            </div>
          `}

          ${!loading && results.length === 0 &&
          html`
            <div className="glass-panel rounded-2xl p-10 text-center flex flex-col items-center justify-center min-h-[440px] space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <${PixoraLogo} size=${38} />
              </div>
              <div className="space-y-1 max-w-md">
                <h2 className="text-lg font-semibold text-white">Ready to Create</h2>
                <p className="text-sm text-slate-400">
                  Enter a descriptive prompt on the left, select your preferred artistic style and dimensions, and click <strong>Generate Image</strong>.
                </p>
              </div>
            </div>
          `}

          ${!loading && results.length > 0 &&
          html`
            <div className=${`grid gap-5 ${results.length > 1 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
              ${results.map((img) => {
                const viewUrl = buildAssetUrl(img.image_url, token);
                return html`
                  <div key=${img.id} className="glass-panel rounded-2xl overflow-hidden fade-in">
                    <div
                      onClick=${() => onOpenModal(img)}
                      className="bg-slate-950/70 flex items-center justify-center cursor-zoom-in overflow-hidden max-h-[540px]"
                    >
                      <img
                        src=${viewUrl}
                        alt=${img.prompt}
                        className="w-full h-auto max-h-[540px] object-contain"
                      />
                    </div>
                    <div className="p-5 space-y-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                          ${img.style}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800 text-slate-300">
                          ${img.dimension} (${img.width}×${img.height})
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800 text-slate-400">
                          Seed: ${img.seed}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800 text-slate-400">
                          ${img.generation_time_ms} ms
                        </span>
                      </div>

                      <p className="text-sm text-slate-200 leading-relaxed">${img.prompt}</p>

                      <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800">
                        <a
                          href=${buildDownloadUrl(img.id, "png", token)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition"
                        >
                          <${DownloadIcon} className="w-3.5 h-3.5" />
                          <span>Download PNG</span>
                        </a>
                        <a
                          href=${buildDownloadUrl(img.id, "jpeg", token)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition"
                        >
                          <${DownloadIcon} className="w-3.5 h-3.5" />
                          <span>Download JPEG</span>
                        </a>

                        ${!img.user_id &&
                        html`
                          <button
                            type="button"
                            onClick=${() => handleClaimGuestImage(img)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 transition"
                          >
                            <span>${token ? "Save to My Creations" : "Sign In to Save"}</span>
                          </button>
                        `}

                        <button
                          type="button"
                          onClick=${() => handleToggleFavorite(img)}
                          className=${`ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition ${
                            img.is_favorite
                              ? "bg-pink-500/20 text-pink-300 border-pink-500/40"
                              : "bg-slate-900 text-slate-300 border-slate-700 hover:text-white"
                          }`}
                        >
                          <${HeartIcon} filled=${img.is_favorite} className="w-3.5 h-3.5" />
                          <span>${img.is_favorite ? "Favourited" : "Favourite"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                `;
              })}
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

/* ---------- Auth Page ---------- */
function AuthPage({ onAuthSuccess }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (mode === "register" && name.trim().length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login" ? { email, password } : { name: name.trim(), email, password };
      const data = await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      onAuthSuccess(data.access_token, data.user);
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return html`
    <div className="max-w-md mx-auto px-4 py-14 w-full fade-in">
      <div className="glass-panel rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <${PixoraLogo} size=${44} />
          </div>
          <h1 className="text-2xl font-bold text-white">
            ${mode === "login" ? "Welcome Back to Pixora" : "Create Your Pixora Account"}
          </h1>
          <p className="text-xs text-slate-400">
            Save generated artwork, organize favourites, and manage your personal gallery.
          </p>
        </div>

        <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-900/90 border border-slate-800">
          <button
            type="button"
            onClick=${() => {
              setMode("login");
              setError("");
            }}
            className=${`py-2 rounded-lg text-sm font-semibold transition ${
              mode === "login" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick=${() => {
              setMode("register");
              setError("");
            }}
            className=${`py-2 rounded-lg text-sm font-semibold transition ${
              mode === "register" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
            }`}
          >
            Register
          </button>
        </div>

        ${error &&
        html`
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
            ${error}
          </div>
        `}

        <form onSubmit=${handleSubmit} className="space-y-4">
          ${mode === "register" &&
          html`
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
              <input
                type="text"
                value=${name}
                onInput=${(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full bg-slate-900/90 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>
          `}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
            <input
              type="email"
              value=${email}
              onInput=${(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full bg-slate-900/90 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
            <div className="relative">
              <input
                type=${showPw ? "text" : "password"}
                value=${password}
                onInput=${(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full bg-slate-900/90 border border-slate-700 rounded-xl px-3.5 py-2.5 pr-16 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
              <button
                type="button"
                onClick=${() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-white"
              >
                ${showPw ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled=${submitting}
            className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 hover:brightness-110 disabled:opacity-60 transition shadow-lg shadow-indigo-500/20"
          >
            ${submitting
              ? "Please wait..."
              : mode === "login"
              ? "Sign In"
              : "Create Account"}
          </button>
        </form>
      </div>
    </div>
  `;
}

/* ---------- My Creations Page ---------- */
function CreationsPage({ token, user, stylesList, navigate, onOpenModal }) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [styleFilter, setStyleFilter] = useState("All");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const loadImages = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (styleFilter !== "All") params.set("style", styleFilter);
      if (search.trim()) params.set("search", search.trim());
      if (favoritesOnly) params.set("favorites_only", "true");
      const query = params.toString() ? `?${params.toString()}` : "";
      const list = await apiRequest(`/api/images${query}`, {}, token);
      setImages(list);
    } catch (err) {
      setError(err.message || "Could not load your creations.");
    } finally {
      setLoading(false);
    }
  }, [token, styleFilter, search, favoritesOnly]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  const handleToggleFavorite = async (id) => {
    try {
      const updated = await apiRequest(`/api/images/${id}/favorite`, { method: "PATCH" }, token);
      setImages((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiRequest(`/api/images/${id}`, { method: "DELETE" }, token);
      setImages((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const favCount = useMemo(() => images.filter((i) => i.is_favorite).length, [images]);

  if (!token || !user) {
    return html`
      <div className="max-w-xl mx-auto px-4 py-16 text-center fade-in">
        <div className="glass-panel rounded-2xl p-8 space-y-5">
          <div className="flex justify-center">
            <${PixoraLogo} size=${48} />
          </div>
          <h1 className="text-2xl font-bold text-white">My Creations Library</h1>
          <p className="text-sm text-slate-400">
            Sign in or register to unlock private image history, favourites, and instant management across sessions.
          </p>
          <button
            type="button"
            onClick=${() => navigate("/auth")}
            className="px-6 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 hover:brightness-110 transition"
          >
            Sign In / Register
          </button>
        </div>
      </div>
    `;
  }

  return html`
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">My Creations</h1>
          <p className="text-sm text-slate-400">
            ${images.length} saved ${images.length === 1 ? "image" : "images"} • ${favCount} favourited
          </p>
        </div>

        <button
          type="button"
          onClick=${() => navigate("/generate")}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 hover:brightness-110 self-start md:self-auto transition"
        >
          <${SparklesIcon} className="w-4 h-4" />
          <span>New Creation</span>
        </button>
      </div>

      <!-- Filter Bar -->
      <div className="glass-panel rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <input
          type="text"
          value=${search}
          onInput=${(e) => setSearch(e.target.value)}
          placeholder="Search prompts..."
          className="flex-1 bg-slate-900/90 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <select
          value=${styleFilter}
          onChange=${(e) => setStyleFilter(e.target.value)}
          className="bg-slate-900/90 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white"
        >
          <option value="All">All Styles</option>
          ${stylesList.map((st) => html`<option key=${st.id} value=${st.id}>${st.label}</option>`)}
        </select>

        <button
          type="button"
          onClick=${() => setFavoritesOnly((v) => !v)}
          className=${`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium border transition ${
            favoritesOnly
              ? "bg-pink-500/20 text-pink-300 border-pink-500/40"
              : "bg-slate-900 text-slate-300 border-slate-700 hover:text-white"
          }`}
        >
          <${HeartIcon} filled=${favoritesOnly} className="w-4 h-4" />
          <span>Favourites</span>
        </button>
      </div>

      ${error &&
      html`
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-sm">
          ${error}
        </div>
      `}

      ${loading
        ? html`
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              ${[1, 2, 3].map(
                (n) => html`<div key=${n} className="h-80 rounded-2xl shimmer-box"></div>`
              )}
            </div>
          `
        : images.length === 0
        ? html`
            <div className="glass-panel rounded-2xl p-12 text-center space-y-3">
              <p className="text-base font-medium text-white">No creations found</p>
              <p className="text-sm text-slate-400">
                ${search || styleFilter !== "All" || favoritesOnly
                  ? "Try clearing your search or style filters."
                  : "Generate your first AI artwork in the Studio to see it saved here."}
              </p>
            </div>
          `
        : html`
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              ${images.map((img) => {
                const viewUrl = buildAssetUrl(img.image_url, token);
                const confirming = confirmDeleteId === img.id;
                return html`
                  <article key=${img.id} className="glass-panel rounded-2xl overflow-hidden flex flex-col">
                    <div
                      onClick=${() => onOpenModal(img)}
                      className="relative aspect-[4/3] bg-slate-900 overflow-hidden cursor-zoom-in group"
                    >
                      <img
                        src=${viewUrl}
                        alt=${img.prompt}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-950/80 text-white border border-slate-700/70">
                        ${img.style}
                      </span>
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-950/80 text-slate-300 border border-slate-700/70">
                        ${img.dimension}
                      </span>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-sm text-slate-100 line-clamp-2 font-medium">${img.prompt}</p>
                        <p className="text-[11px] text-slate-500 mt-1">${formatDate(img.created_at)}</p>
                      </div>

                      ${confirming
                        ? html`
                            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2">
                              <span className="text-xs text-rose-200">Delete permanently?</span>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick=${() => handleDelete(img.id)}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick=${() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-800 text-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          `
                        : html`
                            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800">
                              <a
                                href=${buildDownloadUrl(img.id, "png", token)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 border border-indigo-500/30"
                              >
                                PNG
                              </a>
                              <a
                                href=${buildDownloadUrl(img.id, "jpeg", token)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700"
                              >
                                JPEG
                              </a>
                              <button
                                type="button"
                                onClick=${() => handleToggleFavorite(img.id)}
                                className=${`ml-auto p-1.5 rounded-lg border transition ${
                                  img.is_favorite
                                    ? "bg-pink-500/20 text-pink-300 border-pink-500/40"
                                    : "bg-slate-900 text-slate-400 border-slate-700 hover:text-white"
                                }`}
                                title="Toggle favourite"
                              >
                                <${HeartIcon} filled=${img.is_favorite} className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick=${() => setConfirmDeleteId(img.id)}
                                className="p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-rose-400 border border-slate-700 transition"
                                title="Delete image"
                              >
                                <${TrashIcon} className="w-4 h-4" />
                              </button>
                            </div>
                          `}
                    </div>
                  </article>
                `;
              })}
            </div>
          `}
    </div>
  `;
}

/* ---------- About Page ---------- */
function AboutPage({ navigate }) {
  const stack = [
    { layer: "Frontend", tech: "React.js, JavaScript & Tailwind CSS" },
    { layer: "Backend", tech: "Python & FastAPI" },
    { layer: "AI Engine", tech: "Hosted Stable Diffusion / FLUX API + Local ArtSynth Fallback" },
    { layer: "Persistence", tech: "SQLite / MongoDB-ready Metadata Store & Local/Cloudinary Storage" },
    { layer: "Security", tech: "PBKDF2-SHA256 Password Hashing, JWT Bearer Auth & Input Validation" },
  ];

  const roadmap = [
    "AI-powered prompt enhancement & multi-variation synthesis",
    "Image-to-image transformation & smart background removal",
    "High-resolution upscaling & public community showcase",
    "Credit system & collaborative team workspaces",
  ];

  return html`
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10 fade-in">
      <section className="glass-panel rounded-2xl p-6 sm:p-10 space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-xs font-semibold">
          Built by Team Vision Forge
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-white">About Pixora</h1>
        <p className="text-slate-300 leading-relaxed">
          <strong>Pixora</strong> is an AI-powered text-to-image generation platform created by team{" "}
          <strong>Vision Forge</strong>. Inspired by the Imaginexa product vision, Pixora makes digital
          artwork creation accessible to students, designers, content creators, and everyday storytellers
          without requiring specialized design software.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-xl font-bold text-white">Project Objectives</h2>
          <ul className="space-y-2 text-sm text-slate-300 list-disc list-inside">
            <li>Convert natural language prompts into stylized visual artwork.</li>
            <li>Support 6 distinct artistic styles and 3 aspect ratios.</li>
            <li>Provide smooth image previewing and PNG/JPEG downloads.</li>
            <li>Protect user privacy with authenticated private creation history.</li>
            <li>Keep API keys strictly secured on the backend.</li>
          </ul>
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-xl font-bold text-white">Future Scope</h2>
          <ul className="space-y-2 text-sm text-slate-300 list-disc list-inside">
            ${roadmap.map((item, idx) => html`<li key=${idx}>${item}</li>`)}
          </ul>
        </div>
      </section>

      <section className="glass-panel rounded-2xl p-6 space-y-4">
        <h2 className="text-xl font-bold text-white">Technology Architecture</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${stack.map(
            (row) => html`
              <div key=${row.layer} className="p-4 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400">${row.layer}</div>
                <div className="text-sm font-medium text-white mt-1">${row.tech}</div>
              </div>
            `
          )}
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick=${() => navigate("/generate")}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-cyan-500 hover:brightness-110 transition"
          >
            Start Creating in Pixora Studio →
          </button>
        </div>
      </section>
    </div>
  `;
}

/* ---------- Lightbox Preview Modal ---------- */
function ImagePreviewModal({ image, token, onClose }) {
  if (!image) return null;
  const viewUrl = buildAssetUrl(image.image_url, token);

  return html`
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 fade-in"
      onClick=${onClose}
    >
      <div
        className="glass-panel rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl border border-slate-700"
        onClick=${(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300">
              ${image.style}
            </span>
            <span className="text-xs text-slate-400">${image.width}×${image.height}</span>
          </div>
          <button
            type="button"
            onClick=${onClose}
            className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 hover:text-white"
          >
            Close ✕
          </button>
        </div>

        <div className="bg-slate-950 flex items-center justify-center max-h-[70vh] overflow-hidden">
          <img src=${viewUrl} alt=${image.prompt} className="max-h-[70vh] w-auto object-contain" />
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-800">
          <p className="text-sm text-slate-200 flex-1">${image.prompt}</p>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href=${buildDownloadUrl(image.id, "png", token)}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
            >
              Download PNG
            </a>
            <a
              href=${buildDownloadUrl(image.id, "jpeg", token)}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700"
            >
              Download JPEG
            </a>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ---------- Root App ---------- */
function App() {
  const [route, setRoute] = useState(() => window.location.pathname || "/");
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY) || "");
  const [user, setUser] = useState(null);
  const [appConfig, setAppConfig] = useState({
    app_name: "Pixora",
    team_name: "Vision Forge",
    provider_mode: "local",
    active_provider: "local",
    styles: DEFAULT_STYLES,
    dimensions: DEFAULT_DIMENSIONS,
  });
  const [samples, setSamples] = useState([]);
  const [draftPrompt, setDraftPrompt] = useState({
    prompt: "",
    style: "Realistic",
    dimension: "Square",
  });
  const [autoRunSignal, setAutoRunSignal] = useState(0);
  const [modalImage, setModalImage] = useState(null);
  const [pendingClaimImageId, setPendingClaimImageId] = useState(null);

  const navigate = useCallback((path) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || "/");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    apiRequest("/api/config")
      .then((cfg) => setAppConfig(cfg))
      .catch(() => {});
    apiRequest("/api/samples")
      .then((list) => setSamples(list))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      return;
    }
    apiRequest("/api/auth/me", {}, token)
      .then((profile) => setUser(profile))
      .catch(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setToken("");
        setUser(null);
      });
  }, [token]);

  const handleAuthSuccess = async (newToken, newUser) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
    if (pendingClaimImageId) {
      try {
        await apiRequest(`/api/images/${pendingClaimImageId}/claim`, { method: "POST" }, newToken);
      } catch {
        // Ignore claim error if already owned
      }
      setPendingClaimImageId(null);
    }
    navigate("/creations");
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken("");
    setUser(null);
    navigate("/");
  };

  const handleQuickGenerate = (promptText, styleId) => {
    setDraftPrompt({ prompt: promptText, style: styleId, dimension: "Square" });
    setAutoRunSignal((n) => n + 1);
    navigate("/generate");
  };

  const handleUseSamplePrompt = (promptText, styleId, dimensionId) => {
    setDraftPrompt({ prompt: promptText, style: styleId, dimension: dimensionId || "Square" });
    navigate("/generate");
  };

  const handleRequireAuthToSave = (imageId) => {
    setPendingClaimImageId(imageId);
    navigate("/auth");
  };

  const stylesList = appConfig.styles || DEFAULT_STYLES;
  const dimensionsList = appConfig.dimensions || DEFAULT_DIMENSIONS;

  let pageView;
  if (route === "/generate") {
    pageView = html`
      <${GeneratePage}
        token=${token}
        user=${user}
        stylesList=${stylesList}
        dimensionsList=${dimensionsList}
        initialDraft=${draftPrompt}
        autoRunSignal=${autoRunSignal}
        onClearAutoRun=${() => setAutoRunSignal(0)}
        onOpenModal=${setModalImage}
        onRequireAuthToSave=${handleRequireAuthToSave}
      />
    `;
  } else if (route === "/creations") {
    pageView = html`
      <${CreationsPage}
        token=${token}
        user=${user}
        stylesList=${stylesList}
        navigate=${navigate}
        onOpenModal=${setModalImage}
      />
    `;
  } else if (route === "/auth") {
    pageView = html`<${AuthPage} onAuthSuccess=${handleAuthSuccess} />`;
  } else if (route === "/about") {
    pageView = html`<${AboutPage} navigate=${navigate} />`;
  } else {
    pageView = html`
      <${HomePage}
        samples=${samples}
        stylesList=${stylesList}
        onQuickGenerate=${handleQuickGenerate}
        onUseSamplePrompt=${handleUseSamplePrompt}
        navigate=${navigate}
      />
    `;
  }

  return html`
    <div className="min-h-screen flex flex-col">
      <${Navbar}
        route=${route}
        navigate=${navigate}
        user=${user}
        onLogout=${handleLogout}
        appConfig=${appConfig}
      />

      <main className="flex-1">${pageView}</main>

      <footer className="border-t border-slate-800/80 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-300">Pixora</span>
            <span>•</span>
            <span>Crafted by Team <strong className="text-slate-300">Vision Forge</strong></span>
          </div>
          <div>AI Text-to-Image Generation Studio</div>
        </div>
      </footer>

      <${ImagePreviewModal}
        image=${modalImage}
        token=${token}
        onClose=${() => setModalImage(null)}
      />
    </div>
  `;
}

const rootEl = document.getElementById("root");
ReactDOM.createRoot(rootEl).render(html`<${App} />`);
