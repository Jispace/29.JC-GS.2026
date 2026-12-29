/**
 * Dedicated Glassmorphism 3D Animated Background Pop-up + Live Inline Previews
 * inside Paramètres du site › Apparence.
 *
 * - Accessible from Activité récente, Thème personnalisé (#bt), user card (#bu),
 *   and Paramètres du site › Apparence via [data-open-gl3d] or window.__openGlass3dPopup().
 * - Automatically mounts compact live 3D previews on every `[data-gl3d-preview]`
 *   canvas (top live preview card PV.ap & .st-gl3d-card) and destroys them when closed.
 * - Synchronizes color automatically with active theme CSS variables (--p, --ac, --p2, --bg)
 *   or switches smoothly to a user-selected custom hex color.
 * - Honors explicit user mode choice ('active' / 'reduced' / 'off').
 * - Persists settings under localStorage key `jcgs.glass3d.v1`.
 */

import {
  createGlass3dEngine,
  normalizeHex,
  parseColorToRgb,
  rgbToHex,
  shiftHueRgb,
  type Glass3dColorMode,
  type Glass3dConfig,
  type Glass3dEngine,
  type Glass3dMode,
} from './glass3dBackground.ts';

export interface Glass3dPrefs {
  mode: Glass3dMode;
  modePicked: boolean;
  colorMode: Glass3dColorMode;
  customColor: string;
  intensity: number;
  speed: number;
  density: number;
  blur: number;
}

const STORAGE_KEY = 'jcgs.glass3d.v1';

const DEFAULTS: Glass3dPrefs = {
  mode: 'active',
  modePicked: false,
  colorMode: 'theme',
  customColor: '#5B5CE6',
  intensity: 82,
  speed: 58,
  density: 78,
  blur: 8,
};

declare global {
  interface Window {
    __openGlass3dPopup?: () => void;
    __closeGlass3dPopup?: () => void;
    __getGlass3dPrefs?: () => Glass3dPrefs;
    __syncGlass3dPreviews?: () => void;
    __glass3dReady?: boolean;
  }
}

const clampNum = (val: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

function prefersReducedMotion(): boolean {
  try {
    return (
      document.documentElement.dataset.stRa === '1' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function sanitizePrefs(raw: unknown): Glass3dPrefs {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const modePicked = src.modePicked === true;
  const modeRaw = src.mode;
  const mode: Glass3dMode =
    modeRaw === 'active' || modeRaw === 'reduced' || modeRaw === 'off'
      ? modeRaw
      : prefersReducedMotion()
        ? 'reduced'
        : DEFAULTS.mode;
  const colorMode: Glass3dColorMode = src.colorMode === 'custom' ? 'custom' : 'theme';
  const customColor = normalizeHex(String(src.customColor || '')) || DEFAULTS.customColor;
  return {
    mode,
    modePicked,
    colorMode,
    customColor,
    intensity: clampNum(src.intensity, 0, 100, DEFAULTS.intensity),
    speed: clampNum(src.speed, 0, 100, DEFAULTS.speed),
    density: clampNum(src.density, 10, 100, DEFAULTS.density),
    blur: clampNum(src.blur, 0, 28, DEFAULTS.blur),
  };
}

function loadPrefs(): Glass3dPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return sanitizePrefs({
        ...DEFAULTS,
        mode: prefersReducedMotion() ? 'reduced' : 'active',
        modePicked: false,
      });
    }
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return sanitizePrefs({
      ...DEFAULTS,
      mode: prefersReducedMotion() ? 'reduced' : 'active',
      modePicked: false,
    });
  }
}

function savePrefs(prefs: Glass3dPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors in private mode
  }
}

function readThemePalette(): {
  isDark: boolean;
  isGlass: boolean;
  primaryHex: string;
  accentHex: string;
  bgHex: string;
} {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const t = root.dataset.t;
  const isDark =
    t === 'd' ||
    (t !== 'l' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  const isGlass = root.dataset.uiStyle === 'glass';

  const pRaw = cs.getPropertyValue('--p').trim() || '#3B82F6';
  const acRaw = cs.getPropertyValue('--ac').trim() || cs.getPropertyValue('--p2').trim();
  const bgRaw = cs.getPropertyValue('--bg').trim() || (isDark ? '#0A0F1C' : '#EAF1FC');

  const pRgb = parseColorToRgb(pRaw) || {r: 59, g: 130, b: 246};
  const acRgb = parseColorToRgb(acRaw) || shiftHueRgb(pRgb, -38, 6, isDark ? 8 : -2);
  const bgRgb = parseColorToRgb(bgRaw) || (isDark ? {r: 10, g: 15, b: 28} : {r: 234, g: 241, b: 252});

  return {
    isDark,
    isGlass,
    primaryHex: rgbToHex(pRgb),
    accentHex: rgbToHex(acRgb),
    bgHex: rgbToHex(bgRgb),
  };
}

function syncCssVariables(
  prefs: Glass3dPrefs,
): {primary: string; secondary: string; isDark: boolean; isGlass: boolean} {
  const root = document.documentElement;
  const theme = readThemePalette();
  const effColor =
    prefs.colorMode === 'custom'
      ? normalizeHex(prefs.customColor) || theme.primaryHex
      : theme.primaryHex;
  const effRgb = parseColorToRgb(effColor) || {r: 59, g: 130, b: 246};
  const secHex =
    prefs.colorMode === 'custom'
      ? rgbToHex(shiftHueRgb(effRgb, 42, 6, theme.isDark ? 10 : -4))
      : theme.accentHex;

  const setVar = (k: string, v: string) => {
    if (root.style.getPropertyValue(k) !== v) {
      root.style.setProperty(k, v);
    }
  };
  setVar('--gl3d-color', effColor);
  setVar('--gl3d-color-2', secHex);
  setVar('--gl3d-blur', `${prefs.blur}px`);
  setVar('--gl3d-intensity', (prefs.intensity / 100).toFixed(2));
  setVar('--gl3d-speed', (prefs.speed / 100).toFixed(2));
  setVar('--gl3d-density', (prefs.density / 100).toFixed(2));

  return {primary: effColor, secondary: secHex, isDark: theme.isDark, isGlass: theme.isGlass};
}

function resolveEffectiveMode(prefs: Glass3dPrefs): Glass3dMode {
  if (prefs.mode === 'off') return 'off';
  if (prefs.mode === 'reduced') return 'reduced';
  // Honor explicit user choice 'active'; otherwise soften automatically if OS asks reduced motion
  if (!prefs.modePicked && prefersReducedMotion()) return 'reduced';
  return 'active';
}

function modeSummaryLabel(prefs: Glass3dPrefs): string {
  const eff = resolveEffectiveMode(prefs);
  const modeTxt = eff === 'off' ? 'Désactivé' : eff === 'reduced' ? 'Réduit' : 'Actif';
  const clrTxt = prefs.colorMode === 'custom' ? prefs.customColor : 'Thème actif';
  return `${modeTxt} · ${clrTxt} · Flou ${prefs.blur} px`;
}

function buildDialogMarkup(): string {
  return `
    <div class="gl3d-shell" role="document">
      <div class="gl3d-stage" aria-hidden="true">
        <div class="gl3d-fallback"></div>
        <canvas class="gl3d-canvas" id="gl3d-canvas"></canvas>
        <div class="gl3d-vignette"></div>
      </div>

      <div class="gl3d-ui">
        <header class="gl3d-hd">
          <div class="gl3d-title-grp">
            <div class="gl3d-icon-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Z"/>
                <path d="m3 7 9 5 9-5"/>
                <path d="M12 22V12"/>
              </svg>
            </div>
            <div>
              <h2 id="gl3d-title">Fond animé 3D Glassmorphism</h2>
              <p class="gl3d-sub" id="gl3d-subtitle">Aperçu interactif en temps réel synchronisé au thème actif</p>
            </div>
          </div>
          <div class="gl3d-hd-acts">
            <span class="gl3d-status" id="gl3d-status" aria-live="polite">Actif</span>
            <button type="button" class="gl3d-close" id="gl3d-close" aria-label="Fermer la fenêtre du fond 3D" title="Fermer">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12"/>
              </svg>
            </button>
          </div>
        </header>

        <div class="gl3d-body">
          <div class="gl3d-showcase-bar">
            <div class="gl3d-hero-note" id="gl3d-theme-hint">
              <span class="gl3d-dot" id="gl3d-live-dot" aria-hidden="true"></span>
              <span id="gl3d-theme-hint-txt">Synchronisé avec le thème actif</span>
              <button type="button" class="gl3d-glass-cta" id="gl3d-enable-glass" hidden>Activer Glassmorphism</button>
            </div>
          </div>

          <section class="gl3d-panel" aria-label="Personnalisation du fond animé 3D">
            <div class="gl3d-row">
              <span class="gl3d-lbl" id="gl3d-mode-lbl">Mode d’animation</span>
              <div class="gl3d-seg" role="radiogroup" aria-labelledby="gl3d-mode-lbl">
                <button type="button" role="radio" data-gl3d-mode="active" aria-checked="true">Actif</button>
                <button type="button" role="radio" data-gl3d-mode="reduced" aria-checked="false">Réduit</button>
                <button type="button" role="radio" data-gl3d-mode="off" aria-checked="false">Désactivé</button>
              </div>
            </div>

            <div class="gl3d-row">
              <span class="gl3d-lbl" id="gl3d-cmode-lbl">Source de couleur</span>
              <div class="gl3d-seg" role="radiogroup" aria-labelledby="gl3d-cmode-lbl">
                <button type="button" role="radio" data-gl3d-cmode="theme" aria-checked="true">Suivre le thème</button>
                <button type="button" role="radio" data-gl3d-cmode="custom" aria-checked="false">Couleur personnalisée</button>
              </div>
            </div>

            <div class="gl3d-color-row" id="gl3d-color-row">
              <div class="gl3d-color-meta">
                <span class="gl3d-swatch-preview" id="gl3d-sw-preview" aria-hidden="true"></span>
                <div>
                  <strong id="gl3d-color-name">Couleur active</strong>
                  <small id="gl3d-color-hex">#5B5CE6</small>
                </div>
              </div>
              <div class="gl3d-color-ctrl" id="gl3d-custom-ctrls">
                <label class="gl3d-picker-wrap" title="Choisir une couleur personnalisée">
                  <span class="sr-only">Choisir une couleur personnalisée</span>
                  <input type="color" id="gl3d-color-pick" value="#5B5CE6" aria-label="Sélecteur de couleur personnalisée">
                </label>
                <input type="text" id="gl3d-color-hex-in" class="gl3d-hex-in" value="#5B5CE6" maxlength="7" spellcheck="false" autocomplete="off" inputmode="text" aria-label="Code hexadécimal de la couleur personnalisée">
              </div>
            </div>

            <div class="gl3d-sliders">
              <div class="gl3d-sl-item">
                <div class="gl3d-sl-hd">
                  <label for="gl3d-intensity">Intensité</label>
                  <output id="gl3d-intensity-out" for="gl3d-intensity">82 %</output>
                </div>
                <div class="gl3d-sl-trk" data-trk="intensity">
                  <input id="gl3d-intensity" type="range" min="0" max="100" step="1" value="82" data-gl3d-range="intensity" aria-valuetext="82 %">
                </div>
              </div>

              <div class="gl3d-sl-item">
                <div class="gl3d-sl-hd">
                  <label for="gl3d-speed">Vitesse</label>
                  <output id="gl3d-speed-out" for="gl3d-speed">58 %</output>
                </div>
                <div class="gl3d-sl-trk" data-trk="speed">
                  <input id="gl3d-speed" type="range" min="0" max="100" step="1" value="58" data-gl3d-range="speed" aria-valuetext="58 %">
                </div>
              </div>

              <div class="gl3d-sl-item">
                <div class="gl3d-sl-hd">
                  <label for="gl3d-density">Densité</label>
                  <output id="gl3d-density-out" for="gl3d-density">78 %</output>
                </div>
                <div class="gl3d-sl-trk" data-trk="density">
                  <input id="gl3d-density" type="range" min="10" max="100" step="1" value="78" data-gl3d-range="density" aria-valuetext="78 %">
                </div>
              </div>

              <div class="gl3d-sl-item">
                <div class="gl3d-sl-hd">
                  <label for="gl3d-blur">Niveau de flou</label>
                  <output id="gl3d-blur-out" for="gl3d-blur">8 px</output>
                </div>
                <div class="gl3d-sl-trk" data-trk="blur">
                  <input id="gl3d-blur" type="range" min="0" max="28" step="1" value="8" data-gl3d-range="blur" aria-valuetext="8 px">
                </div>
              </div>
            </div>
          </section>
        </div>

        <footer class="gl3d-ft">
          <p class="gl3d-ft-note" id="gl3d-ft-note">En pause automatiquement lorsque la fenêtre est fermée ou l’onglet inactif.</p>
          <div class="gl3d-ft-acts">
            <button type="button" class="gl3d-btn is-ghost" id="gl3d-reset">Réinitialiser</button>
            <button type="button" class="gl3d-btn is-primary" id="gl3d-done">Fermer</button>
          </div>
        </footer>
      </div>
    </div>
  `;
}

export function initGlass3dPopup(): void {
  if (window.__glass3dReady) return;
  window.__glass3dReady = true;

  let prefs = loadPrefs();
  let dlgEl: HTMLDialogElement | null = null;
  let engine: Glass3dEngine | null = null;
  let openerEl: HTMLElement | null = null;
  let resizeObs: ResizeObserver | null = null;
  let sysMotionMq: MediaQueryList | null = null;
  let scanRaf = 0;

  // Live miniature preview engines mounted inside Paramètres du site › Apparence
  const miniEngines = new Map<HTMLCanvasElement, Glass3dEngine>();

  const getEngineConfig = (): Glass3dConfig => {
    const theme = readThemePalette();
    return {
      mode: resolveEffectiveMode(prefs),
      colorMode: prefs.colorMode,
      customColor: prefs.customColor,
      intensity: prefs.intensity,
      speed: prefs.speed,
      density: prefs.density,
      blur: prefs.blur,
      isDark: theme.isDark,
      primaryHex: theme.primaryHex,
      accentHex: theme.accentHex,
      bgHex: theme.bgHex,
    };
  };

  const applyCanvasBlur = (canvasEl: HTMLCanvasElement | null, isCompact: boolean) => {
    if (!canvasEl) return;
    const cap = isCompact ? 8 : window.innerWidth <= 640 ? 14 : 28;
    const effBlur = Math.min(prefs.blur, cap);
    const val = effBlur > 0 ? `blur(${(effBlur * (isCompact ? 0.22 : 0.28)).toFixed(1)}px)` : 'none';
    if (canvasEl.style.filter !== val) canvasEl.style.filter = val;
  };

  const updateInlineMeta = () => {
    const label = modeSummaryLabel(prefs);
    document.querySelectorAll<HTMLElement>('[data-gl3d-meta]').forEach((el) => {
      if (el.textContent !== label) el.textContent = label;
    });
    const eff = resolveEffectiveMode(prefs);
    document.querySelectorAll<HTMLElement>('[data-gl3d-stage-pv]').forEach((stage) => {
      stage.dataset.mode = eff;
    });
  };

  const scanInlinePreviews = () => {
    const canvases = Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas[data-gl3d-preview]'));
    const liveSet = new Set(canvases);

    // Destroy engines whose canvas was removed (tab switch / settings closed)
    for (const [cv, eng] of miniEngines.entries()) {
      if (!liveSet.has(cv) || !cv.isConnected) {
        eng.destroy();
        miniEngines.delete(cv);
      }
    }

    // Mount engines on visible inline preview canvases
    for (const cv of canvases) {
      let eng = miniEngines.get(cv);
      const hidden = !cv.offsetParent && cv.getBoundingClientRect().width === 0;
      if (!eng) {
        eng = createGlass3dEngine(cv, getEngineConfig, {compact: true});
        miniEngines.set(cv, eng);
        applyCanvasBlur(cv, true);
        if (!hidden) {
          eng.start();
        }
      } else {
        applyCanvasBlur(cv, true);
        if (hidden) {
          eng.stop();
        } else {
          eng.resize();
          eng.syncConfig();
        }
      }
    }

    updateInlineMeta();
  };

  const schedulePreviewScan = () => {
    if (scanRaf) return;
    scanRaf = requestAnimationFrame(() => {
      scanRaf = 0;
      scanInlinePreviews();
    });
  };

  const syncAllEngines = () => {
    syncCssVariables(prefs);
    updateInlineMeta();
    for (const [cv, eng] of miniEngines.entries()) {
      if (!cv.isConnected) {
        eng.destroy();
        miniEngines.delete(cv);
        continue;
      }
      applyCanvasBlur(cv, true);
      eng.syncConfig();
    }
    if (dlgEl && dlgEl.open) {
      updateDialogUI();
      engine?.syncConfig();
    }
  };

  const updateDialogUI = (engineState?: {paused: boolean; fallback: boolean}) => {
    const synced = syncCssVariables(prefs);
    updateInlineMeta();
    if (!dlgEl) return;

    const effMode = resolveEffectiveMode(prefs);
    const statusEl = dlgEl.querySelector<HTMLElement>('#gl3d-status');
    const isFallback = engineState?.fallback || (engine ? engine.isFallback() : false);
    const isPaused = engineState?.paused ?? (engine ? engine.isPaused() : true);
    if (statusEl) {
      if (isFallback) {
        statusEl.textContent = 'Statique (fallback)';
        statusEl.dataset.state = 'static';
      } else if (effMode === 'off') {
        statusEl.textContent = 'Désactivé';
        statusEl.dataset.state = 'off';
      } else if (effMode === 'reduced') {
        statusEl.textContent = 'Réduit (lent)';
        statusEl.dataset.state = 'reduced';
      } else if (isPaused && !dlgEl.open) {
        statusEl.textContent = 'En pause';
        statusEl.dataset.state = 'paused';
      } else {
        statusEl.textContent = 'Actif';
        statusEl.dataset.state = 'active';
      }
    }

    dlgEl.dataset.mode = effMode;
    dlgEl.dataset.static = isFallback || effMode === 'off' ? '1' : '0';

    dlgEl.querySelectorAll<HTMLButtonElement>('[data-gl3d-mode]').forEach((btn) => {
      const on = btn.dataset.gl3dMode === effMode;
      btn.setAttribute('aria-checked', String(on));
      btn.classList.toggle('is-on', on);
      btn.tabIndex = on ? 0 : -1;
    });

    dlgEl.querySelectorAll<HTMLButtonElement>('[data-gl3d-cmode]').forEach((btn) => {
      const on = btn.dataset.gl3dCmode === prefs.colorMode;
      btn.setAttribute('aria-checked', String(on));
      btn.classList.toggle('is-on', on);
      btn.tabIndex = on ? 0 : -1;
    });

    const swPreview = dlgEl.querySelector<HTMLElement>('#gl3d-sw-preview');
    const colorName = dlgEl.querySelector<HTMLElement>('#gl3d-color-name');
    const colorHex = dlgEl.querySelector<HTMLElement>('#gl3d-color-hex');
    const colorPick = dlgEl.querySelector<HTMLInputElement>('#gl3d-color-pick');
    const hexIn = dlgEl.querySelector<HTMLInputElement>('#gl3d-color-hex-in');
    const customCtrls = dlgEl.querySelector<HTMLElement>('#gl3d-custom-ctrls');
    const liveDot = dlgEl.querySelector<HTMLElement>('#gl3d-live-dot');
    const hintTxt = dlgEl.querySelector<HTMLElement>('#gl3d-theme-hint-txt');
    const enableGlassBtn = dlgEl.querySelector<HTMLButtonElement>('#gl3d-enable-glass');

    if (swPreview) {
      swPreview.style.background = `linear-gradient(135deg, ${synced.primary}, ${synced.secondary})`;
    }
    if (liveDot) {
      liveDot.style.background = synced.primary;
    }
    if (colorName) {
      colorName.textContent =
        prefs.colorMode === 'custom' ? 'Couleur personnalisée' : 'Couleur du thème actif';
    }
    if (colorHex) {
      colorHex.textContent = `${synced.primary} → ${synced.secondary}`;
    }
    if (colorPick) {
      colorPick.value = prefs.colorMode === 'custom' ? prefs.customColor : synced.primary;
    }
    if (hexIn && document.activeElement !== hexIn) {
      hexIn.value = prefs.colorMode === 'custom' ? prefs.customColor : synced.primary;
      hexIn.removeAttribute('aria-invalid');
    }
    if (customCtrls) {
      customCtrls.classList.toggle('is-themed', prefs.colorMode === 'theme');
    }
    if (hintTxt) {
      if (prefs.colorMode === 'custom') {
        hintTxt.textContent = `Couleur personnalisée active (${prefs.customColor})`;
      } else {
        hintTxt.textContent = synced.isGlass
          ? `Synchronisé avec Glassmorphism (${synced.isDark ? 'sombre' : 'clair'})`
          : `Synchronisé avec le thème (${synced.isDark ? 'sombre' : 'clair'}) · Style Standard actif`;
      }
    }
    if (enableGlassBtn) {
      enableGlassBtn.hidden = synced.isGlass;
    }

    const sliders: Array<{
      key: 'intensity' | 'speed' | 'density' | 'blur';
      unit: string;
      min: number;
      max: number;
    }> = [
      {key: 'intensity', unit: ' %', min: 0, max: 100},
      {key: 'speed', unit: ' %', min: 0, max: 100},
      {key: 'density', unit: ' %', min: 10, max: 100},
      {key: 'blur', unit: ' px', min: 0, max: 28},
    ];
    for (const s of sliders) {
      const val = prefs[s.key];
      const inp = dlgEl.querySelector<HTMLInputElement>(`#gl3d-${s.key}`);
      const out = dlgEl.querySelector<HTMLOutputElement>(`#gl3d-${s.key}-out`);
      const trk = dlgEl.querySelector<HTMLElement>(`[data-trk="${s.key}"]`);
      const ratio = (val - s.min) / (s.max - s.min);
      if (inp) {
        if (inp.value !== String(val)) inp.value = String(val);
        inp.setAttribute('aria-valuetext', `${val}${s.unit}`);
      }
      if (out) out.textContent = `${val}${s.unit}`;
      if (trk) trk.style.setProperty('--r', ratio.toFixed(4));
    }

    const canvasEl = dlgEl.querySelector<HTMLCanvasElement>('#gl3d-canvas');
    applyCanvasBlur(canvasEl, false);
    const panelEl = dlgEl.querySelector<HTMLElement>('.gl3d-panel');
    if (panelEl) {
      const panelBlur = Math.max(4, Math.min(window.innerWidth <= 640 ? 12 : 20, prefs.blur + 2));
      panelEl.style.setProperty('--gl3d-panel-blur', `${panelBlur}px`);
    }

    const ftNote = dlgEl.querySelector<HTMLElement>('#gl3d-ft-note');
    if (ftNote) {
      if (isFallback) {
        ftNote.textContent = 'Affichage statique de secours (rendu Canvas indisponible).';
      } else if (effMode === 'reduced') {
        ftNote.textContent = 'Mode réduit actif : animation 3D douce et apaisée.';
      } else if (effMode === 'off') {
        ftNote.textContent = 'Animation 3D désactivée : aucune boucle graphique active.';
      } else {
        ftNote.textContent =
          'En pause automatiquement lorsque la fenêtre est fermée ou l’onglet inactif.';
      }
    }
  };

  const applyPrefsChange = (patch: Partial<Glass3dPrefs>, persist = true) => {
    prefs = sanitizePrefs({...prefs, ...patch});
    if (persist) savePrefs(prefs);
    syncAllEngines();
  };

  const enableGlassThemeFromPopup = () => {
    try {
      const raw = localStorage.getItem('jcgs.siteSettings');
      const parsed = raw ? JSON.parse(raw) : {};
      parsed.ui_style = 'glass';
      localStorage.setItem('jcgs.siteSettings', JSON.stringify(parsed));
    } catch {
      // Ignore storage errors
    }
    document.documentElement.dataset.uiStyle = 'glass';
    const radio = document.querySelector<HTMLButtonElement>('[data-rk="ui_style"][data-rv="glass"]');
    if (radio) radio.click();
    syncAllEngines();
  };

  const ensureDialog = (): HTMLDialogElement => {
    if (dlgEl) return dlgEl;
    const dlg = document.createElement('dialog');
    dlg.id = 'gl3d-dlg';
    dlg.className = 'gl3d-dlg';
    dlg.setAttribute('aria-labelledby', 'gl3d-title');
    dlg.setAttribute('aria-describedby', 'gl3d-subtitle');
    dlg.innerHTML = buildDialogMarkup();
    document.body.appendChild(dlg);
    dlgEl = dlg;

    const canvas = dlg.querySelector<HTMLCanvasElement>('#gl3d-canvas');
    if (canvas) {
      engine = createGlass3dEngine(canvas, getEngineConfig, (st) => updateDialogUI(st));
      if (engine.isFallback()) {
        dlg.classList.add('is-fallback');
      }
    }

    const closePopup = () => {
      if (dlg.open) dlg.close();
    };

    dlg.querySelector('#gl3d-close')?.addEventListener('click', closePopup);
    dlg.querySelector('#gl3d-done')?.addEventListener('click', closePopup);
    dlg.querySelector('#gl3d-enable-glass')?.addEventListener('click', enableGlassThemeFromPopup);
    dlg.querySelector('#gl3d-reset')?.addEventListener('click', () => {
      applyPrefsChange({
        ...DEFAULTS,
        mode: 'active',
        modePicked: true,
      });
    });

    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) closePopup();
    });

    dlg.addEventListener('close', () => {
      if (engine) engine.stop();
      updateDialogUI({paused: true, fallback: engine?.isFallback() || false});
      if (openerEl && document.contains(openerEl)) {
        try {
          openerEl.focus({preventScroll: true});
        } catch {
          // Ignore focus errors
        }
      }
      openerEl = null;
    });

    dlg.querySelectorAll<HTMLButtonElement>('[data-gl3d-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.gl3dMode as Glass3dMode;
        if (next === 'active' || next === 'reduced' || next === 'off') {
          applyPrefsChange({mode: next, modePicked: true});
        }
      });
    });

    dlg.querySelectorAll<HTMLButtonElement>('[data-gl3d-cmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.gl3dCmode === 'custom' ? 'custom' : 'theme';
        if (next === 'custom' && !normalizeHex(prefs.customColor)) {
          const theme = readThemePalette();
          applyPrefsChange({colorMode: next, customColor: theme.primaryHex});
        } else {
          applyPrefsChange({colorMode: next});
        }
      });
    });

    dlg.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.getAttribute('role') !== 'radio') return;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      const group = target.closest('[role="radiogroup"]');
      if (!group) return;
      const items = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
      if (!items.length) return;
      e.preventDefault();
      const idx = Math.max(0, items.indexOf(target as HTMLButtonElement));
      const nextIdx =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? items.length - 1
            : (idx + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : items.length - 1)) %
              items.length;
      items[nextIdx].click();
      items[nextIdx].focus();
    });

    const colorPick = dlg.querySelector<HTMLInputElement>('#gl3d-color-pick');
    colorPick?.addEventListener('input', () => {
      const hx = normalizeHex(colorPick.value);
      if (hx) applyPrefsChange({colorMode: 'custom', customColor: hx});
    });

    const hexIn = dlg.querySelector<HTMLInputElement>('#gl3d-color-hex-in');
    hexIn?.addEventListener('input', () => {
      const hx = normalizeHex(hexIn.value);
      if (hx) {
        hexIn.removeAttribute('aria-invalid');
        applyPrefsChange({colorMode: 'custom', customColor: hx});
      } else if (hexIn.value.trim().length >= 4) {
        hexIn.setAttribute('aria-invalid', 'true');
      }
    });
    hexIn?.addEventListener('blur', () => {
      const hx = normalizeHex(hexIn.value);
      if (hx) {
        hexIn.value = hx;
        hexIn.removeAttribute('aria-invalid');
      } else {
        const fallback = prefs.colorMode === 'custom' ? prefs.customColor : readThemePalette().primaryHex;
        hexIn.value = fallback;
        hexIn.removeAttribute('aria-invalid');
      }
    });

    dlg.querySelectorAll<HTMLInputElement>('[data-gl3d-range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.gl3dRange as 'intensity' | 'speed' | 'density' | 'blur';
        const val = Number(inp.value);
        if (key && Number.isFinite(val)) {
          applyPrefsChange({[key]: val});
        }
      });
    });

    const shell = dlg.querySelector<HTMLElement>('.gl3d-shell');
    shell?.addEventListener('pointermove', (e) => {
      if (!engine || !dlg.open) return;
      const rect = shell.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      engine.setPointer(nx, ny);
    });
    shell?.addEventListener('pointerleave', () => {
      engine?.setPointer(0, 0);
    });

    if (typeof ResizeObserver === 'function' && shell) {
      resizeObs = new ResizeObserver(() => {
        if (dlg.open && engine) {
          engine.resize();
          updateDialogUI();
          if (resolveEffectiveMode(prefs) === 'off') {
            engine.renderOnce();
          }
        }
      });
      resizeObs.observe(shell);
    }

    return dlg;
  };

  const openPopup = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      openerEl = active;
    }
    const dlg = ensureDialog();
    updateDialogUI();
    if (!dlg.open) {
      dlg.showModal();
    }
    requestAnimationFrame(() => {
      if (engine) {
        engine.resize();
        engine.start();
      }
      updateDialogUI();
    });
  };

  const closePopup = () => {
    if (dlgEl && dlgEl.open) {
      dlgEl.close();
    }
  };

  window.__openGlass3dPopup = openPopup;
  window.__closeGlass3dPopup = closePopup;
  window.__getGlass3dPrefs = () => ({...prefs});
  window.__syncGlass3dPreviews = () => {
    syncAllEngines();
    schedulePreviewScan();
  };

  syncCssVariables(prefs);
  schedulePreviewScan();

  // React automatically to live theme/style/dark-mode/reduced-motion changes with zero reload
  const rootObserver = new MutationObserver(() => {
    syncAllEngines();
  });
  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-ui-style', 'data-t', 'data-st-ra', 'style'],
  });

  // Watch DOM for dynamically mounted/unmounted [data-gl3d-preview] canvases inside #stwin
  const domObserver = new MutationObserver(() => {
    schedulePreviewScan();
  });
  domObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden'],
  });

  try {
    sysMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    sysMotionMq.addEventListener('change', () => {
      syncAllEngines();
    });
  } catch {
    // Ignore unsupported matchMedia
  }

  document.addEventListener('click', (e) => {
    const trigger = (e.target as HTMLElement | null)?.closest?.('[data-open-gl3d]');
    if (!trigger) return;
    e.preventDefault();
    const dlg = trigger.closest('dialog');
    if (dlg && dlg.id === 'dg' && dlg.open) {
      (dlg as HTMLDialogElement).close();
    }
    openPopup();
  });

  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    prefs = loadPrefs();
    syncAllEngines();
  });

  window.addEventListener('beforeunload', () => {
    rootObserver.disconnect();
    domObserver.disconnect();
    resizeObs?.disconnect();
    for (const eng of miniEngines.values()) eng.destroy();
    miniEngines.clear();
    engine?.destroy();
  });
}
