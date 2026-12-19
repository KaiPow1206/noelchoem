/* =========================================================
   NOEL CHO EM — 2D Canvas Interactive Christmas Experience
   Lightweight 2D particles · Camera gestures · Adaptive quality
   ========================================================= */
'use strict';

/* ---------------- Helpers ---------------- */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const store = {
    get(key, fallback) {
        try {
            const v = localStorage.getItem(key);
            return v === null ? fallback : v;
        } catch (e) {
            return fallback;
        }
    },
    set(key, value) {
        try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    }
};

/* ---------------- Quality presets ---------------- */

const PRESETS = {
    low: {
        name: 'low', gold: 420, red: 90, green: 110, gift: 60,
        snow: 55, stars: 70, dpr: 1.0, trackHz: 12, complexity: 0
    },
    balanced: {
        name: 'balanced', gold: 820, red: 150, green: 190, gift: 100,
        snow: 90, stars: 110, dpr: 1.5, trackHz: 15, complexity: 0
    },
    high: {
        name: 'high', gold: 1300, red: 230, green: 290, gift: 160,
        snow: 140, stars: 150, dpr: 2.0, trackHz: 18, complexity: 0
    }
};

const DEVICE = {
    isTouch: window.matchMedia('(pointer: coarse)').matches,
    isMobile: window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches,
    isSmall: window.innerWidth < 480,
    cores: navigator.hardwareConcurrency || 4,
    memory: navigator.deviceMemory || 4
};

const SETTINGS = {
    quality: 'auto',
    sound: store.get('noel.sound', '1') === '1'
};

function autoPresetName() {
    if (DEVICE.isSmall || DEVICE.cores <= 4 || DEVICE.memory <= 3) return 'low';
    if (DEVICE.isMobile || DEVICE.cores <= 8) return 'balanced';
    return 'high';
}

function resolvePreset() {
    const key = SETTINGS.quality === 'auto' ? autoPresetName() : SETTINGS.quality;
    return PRESETS[key] || PRESETS.balanced;
}

let preset = resolvePreset();
let dprScale = 1;

/* ---------------- Audio ---------------- */

const audio = {
    el: new Audio('./audio.mp3'),
    ctx: null,
    analyser: null,
    data: null,
    ready: false,
    enabled: SETTINGS.sound,

    init() {
        if (this.ready || !this.el) return;
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            this.ctx = new Ctx();
            const src = this.ctx.createMediaElementSource(this.el);
            this.analyser = this.ctx.createAnalyser();
            this.analyser.fftSize = 128;
            src.connect(this.analyser);
            this.analyser.connect(this.ctx.destination);
            this.data = new Uint8Array(this.analyser.frequencyBinCount);
            this.ready = true;
        } catch (e) {
            this.ready = false;
        }
    },

    start() {
        this.el.loop = true;
        this.el.volume = 0.85;
        this.init();
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        this.el.play().catch(() => {});
        this.enabled = true;
    },

    stop() {
        this.el.pause();
        this.enabled = false;
    },

    toggle(on) {
        if (on) this.start();
        else this.stop();
    },

    level() {
        if (!this.ready || this.el.paused) return 0;
        this.analyser.getByteFrequencyData(this.data);
        let sum = 0;
        for (let i = 0; i < this.data.length; i++) sum += this.data[i];
        return sum / this.data.length / 255;
    }
};

/* ---------------- Performance monitor ---------------- */

const perf = {
    fps: 60,
    acc: 0,
    frames: 0,
    lowStreak: 0,
    highStreak: 0,
    tick(dt) {
        this.acc += dt;
        this.frames++;
        if (this.acc < 1) return;
        this.fps = this.frames / this.acc;
        this.acc = 0;
        this.frames = 0;
        if (SETTINGS.quality !== 'auto') return;
        this.adapt();
    },
    adapt() {
        if (this.fps < 42) {
            this.lowStreak++;
            this.highStreak = 0;
            if (this.lowStreak >= 3 && dprScale > 0.68) {
                dprScale = Math.max(0.68, dprScale - 0.12);
                applyCanvasSize();
                this.lowStreak = 0;
            }
        } else if (this.fps > 57) {
            this.highStreak++;
            this.lowStreak = 0;
            if (this.highStreak >= 6 && dprScale < 1) {
                dprScale = Math.min(1, dprScale + 0.08);
                applyCanvasSize();
                this.highStreak = 0;
            }
        } else {
            this.lowStreak = 0;
            this.highStreak = 0;
        }
    }
};

/* ---------------- UI helpers ---------------- */

let hintTimer = 0;
let hintFadeTimer = 0;

function showHint(message, ms = 5200) {
    const el = $('hint');
    if (!el || !message) return;
    el.textContent = message;
    el.classList.remove('hidden', 'fade');
    clearTimeout(hintTimer);
    clearTimeout(hintFadeTimer);
    hintTimer = setTimeout(() => {
        el.classList.add('fade');
        hintFadeTimer = setTimeout(() => el.classList.add('hidden'), 550);
    }, ms);
}

function hideHint() {
    const el = $('hint');
    if (!el || el.classList.contains('hidden')) return;
    clearTimeout(hintTimer);
    clearTimeout(hintFadeTimer);
    el.classList.add('fade');
    hintFadeTimer = setTimeout(() => el.classList.add('hidden'), 550);
}

/* ---------------- App state ---------------- */

let appStarted = false;
let sceneBuilt = false;
let rafId = 0;
let lastT = 0;
let inputMode = 'pointer';

let cvs = null;
let ctx = null;
let W = 0;
let H = 0;
let unit = 1;
let effDpr = 1;

let particles = [];
let stars = [];
let snow = [];
let photos = [];

let sprites = {};
let titleSprite = null;
let loveSprite = null;
let starSprite = null;

let appState = 'TREE';
let prevState = 'TREE';
let selectedIndex = 0;
let audioLevel = 0;
let shadeFrame = false;

const view = {
    rotY: 0,
    rotX: 0,
    targetRotY: 0,
    targetRotX: 0,
    zoom: 1,
    targetZoom: 1
};

const ZOOM_MIN = 0.88;
const ZOOM_MAX = 1.85;

const uiAnim = { title: 0, love: 0 };
let dragging = false;

/* ---------------- Sprites ---------------- */

function hexToRgb(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function makeGlowSprite(hex) {
    const c = document.createElement('canvas');
    c.width = c.height = 80;
    const g = c.getContext('2d');
    const [r, gr, b] = hexToRgb(hex);

    // Outer aura
    const grad = g.createRadialGradient(40, 40, 0, 40, 40, 40);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.22, 'rgba(' + r + ',' + gr + ',' + b + ',1)');
    grad.addColorStop(0.42, 'rgba(' + r + ',' + gr + ',' + b + ',0.4)');
    grad.addColorStop(0.7, 'rgba(' + r + ',' + gr + ',' + b + ',0.08)');
    grad.addColorStop(1, 'rgba(' + r + ',' + gr + ',' + b + ',0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 80, 80);

    // Larger glowing core dot so explosion particles look big and vibrant
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(40, 40, 9.5, 0, Math.PI * 2);
    g.fill();

    // Subtle cross flare for a crystal feel
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(40, 20); g.lineTo(40, 60);
    g.moveTo(20, 40); g.lineTo(60, 40);
    g.stroke();

    return c;
}

function makeSoftSprite(hex) {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const [r, gr, b] = hexToRgb(hex);
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.34, 'rgba(' + r + ',' + gr + ',' + b + ',0.72)');
    grad.addColorStop(0.72, 'rgba(' + r + ',' + gr + ',' + b + ',0.2)');
    grad.addColorStop(1, 'rgba(' + r + ',' + gr + ',' + b + ',0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
}

function makeStarSprite() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, 'rgba(255,252,230,0.96)');
    glow.addColorStop(0.22, 'rgba(255,222,130,0.6)');
    glow.addColorStop(0.55, 'rgba(255,180,70,0.18)');
    glow.addColorStop(1, 'rgba(255,160,50,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 128, 128);
    g.save();
    g.translate(64, 64);
    g.beginPath();
    for (let i = 0; i < 16; i++) {
        const r = i % 2 === 0 ? (i % 4 === 0 ? 54 : 26) : 9;
        const a = (Math.PI / 8) * i - Math.PI / 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    const fill = g.createLinearGradient(-40, -50, 40, 50);
    fill.addColorStop(0, '#fffdf2');
    fill.addColorStop(0.55, '#ffe08a');
    fill.addColorStop(1, '#ffae4c');
    g.fillStyle = fill;
    g.shadowColor = 'rgba(255,214,110,0.95)';
    g.shadowBlur = 18;
    g.fill();
    g.restore();
    return c;
}

function makeTitleSprite(text, stops, glowColor) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 256;
    const g = c.getContext('2d');
    let fontSize = 124;
    const fontOf = (s) => 'italic 700 ' + s + 'px Georgia, "Times New Roman", serif';
    g.font = fontOf(fontSize);
    let tw = g.measureText(text).width;
    if (tw > 930) {
        fontSize = Math.floor(fontSize * 930 / tw);
        g.font = fontOf(fontSize);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const grad = g.createLinearGradient(0, 58, 0, 198);
    stops.forEach((s, i) => grad.addColorStop(i / (stops.length - 1), s));
    g.shadowColor = glowColor;
    g.shadowBlur = 36;
    g.fillStyle = grad;
    g.fillText(text, 512, 132);
    g.shadowBlur = 16;
    g.fillText(text, 512, 132);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillText(text, 512, 128);
    g.globalCompositeOperation = 'source-over';
    return c;
}

function makeGiftSprite() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = 10;
    g.shadowOffsetY = 6;
    const body = g.createLinearGradient(24, 38, 104, 108);
    body.addColorStop(0, '#ff5e86');
    body.addColorStop(0.55, '#d81b4d');
    body.addColorStop(1, '#8f0b2d');
    g.fillStyle = body;
    g.beginPath();
    g.roundRect ? g.roundRect(24, 40, 80, 66, 7) : g.rect(24, 40, 80, 66);
    g.fill();
    const lid = g.createLinearGradient(18, 28, 110, 50);
    lid.addColorStop(0, '#ff8aa8');
    lid.addColorStop(1, '#c31443');
    g.fillStyle = lid;
    g.beginPath();
    g.roundRect ? g.roundRect(17, 28, 94, 22, 6) : g.rect(17, 28, 94, 22);
    g.fill();
    g.shadowColor = 'transparent';
    g.shadowBlur = 0;
    g.fillStyle = '#ffd977';
    g.fillRect(55, 28, 18, 78);
    g.fillRect(17, 59, 94, 9);
    g.fillStyle = 'rgba(255,255,255,0.32)';
    g.fillRect(27, 43, 4, 58);
    g.strokeStyle = '#ffe29a';
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(64, 28);
    g.bezierCurveTo(40, 4, 30, 18, 52, 28);
    g.stroke();
    g.beginPath();
    g.moveTo(64, 28);
    g.bezierCurveTo(88, 4, 98, 18, 76, 28);
    g.stroke();
    return c;
}

function makeSnowmanSprite() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 320;
    const g = c.getContext('2d');

    // Soft cool halo
    const halo = g.createRadialGradient(128, 180, 10, 128, 180, 150);
    halo.addColorStop(0, 'rgba(160, 200, 255, 0.16)');
    halo.addColorStop(1, 'rgba(160, 200, 255, 0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 256, 320);

    const snowBall = (cx, cy, r) => {
        const grad = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.45, '#e9f3ff');
        grad.addColorStop(0.8, '#b9d2f2');
        grad.addColorStop(1, '#7e9ecb');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
    };

    // Stick arms (behind body)
    g.strokeStyle = '#7a4a26';
    g.lineCap = 'round';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(84, 170);
    g.lineTo(28, 130);
    g.moveTo(48, 143);
    g.lineTo(34, 118);
    g.moveTo(172, 170);
    g.lineTo(230, 128);
    g.moveTo(210, 142);
    g.lineTo(226, 114);
    g.stroke();

    // Ground shadow
    g.fillStyle = 'rgba(6, 12, 36, 0.35)';
    g.beginPath();
    g.ellipse(128, 296, 86, 15, 0, 0, Math.PI * 2);
    g.fill();

    // Snow body: bottom, middle, head
    snowBall(128, 236, 62);
    snowBall(128, 158, 46);
    snowBall(128, 94, 34);

    // Scarf tail
    const scarf = g.createLinearGradient(0, 118, 0, 190);
    scarf.addColorStop(0, '#ff5c86');
    scarf.addColorStop(1, '#b3123f');
    g.fillStyle = scarf;
    g.beginPath();
    g.roundRect ? g.roundRect(84, 122, 24, 68, 10) : g.rect(84, 122, 24, 68);
    g.fill();
    g.fillStyle = '#ffe29a';
    g.fillRect(84, 166, 24, 7);

    // Scarf wrap
    const wrap = g.createLinearGradient(0, 114, 0, 146);
    wrap.addColorStop(0, '#ff7ea1');
    wrap.addColorStop(1, '#c9184a');
    g.fillStyle = wrap;
    g.beginPath();
    g.roundRect ? g.roundRect(82, 118, 92, 27, 13) : g.rect(82, 118, 92, 27);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(96, 124, 8, 15);
    g.fillRect(128, 124, 8, 15);
    g.fillRect(158, 124, 8, 15);

    // Face: eyes, cheeks, carrot nose, smile
    g.fillStyle = '#16202e';
    g.beginPath();
    g.arc(114, 88, 4.6, 0, Math.PI * 2);
    g.arc(142, 88, 4.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 140, 170, 0.45)';
    g.beginPath();
    g.arc(103, 100, 8, 0, Math.PI * 2);
    g.arc(153, 100, 8, 0, Math.PI * 2);
    g.fill();

    const carrot = g.createLinearGradient(128, 92, 170, 102);
    carrot.addColorStop(0, '#ffb347');
    carrot.addColorStop(1, '#e86f1c');
    g.fillStyle = carrot;
    g.beginPath();
    g.moveTo(130, 92);
    g.lineTo(170, 101);
    g.lineTo(130, 108);
    g.closePath();
    g.fill();

    g.strokeStyle = 'rgba(30, 40, 56, 0.75)';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(128, 108, 9, 0.25 * Math.PI, 0.75 * Math.PI);
    g.stroke();

    // Buttons
    g.fillStyle = '#1d2b3d';
    const buttons = [[128, 162, 4.2], [128, 190, 4.6], [128, 220, 5.0]];
    for (let i = 0; i < buttons.length; i++) {
        const [bx, by, br] = buttons[i];
        g.beginPath();
        g.arc(bx, by, br, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath();
        g.arc(bx - 1.3, by - 1.4, br * 0.3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1d2b3d';
    }

    // Top hat
    const hat = g.createLinearGradient(80, 18, 176, 70);
    hat.addColorStop(0, '#2b3b56');
    hat.addColorStop(0.55, '#111a2a');
    hat.addColorStop(1, '#060a12');
    g.fillStyle = hat;
    g.beginPath();
    g.roundRect ? g.roundRect(84, 22, 88, 54, 9) : g.rect(84, 22, 88, 54);
    g.fill();
    g.beginPath();
    g.roundRect ? g.roundRect(67, 62, 122, 16, 8) : g.rect(67, 62, 122, 16);
    g.fill();
    g.fillStyle = '#c9184a';
    g.fillRect(84, 54, 88, 12);
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.fillRect(92, 28, 7, 34);
    // Holly on hat band
    g.fillStyle = '#3ddc97';
    g.beginPath();
    g.ellipse(132, 55, 9, 4.6, -0.5, 0, Math.PI * 2);
    g.ellipse(143, 55, 9, 4.6, 0.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ff4f7e';
    g.beginPath();
    g.arc(137, 58, 4.2, 0, Math.PI * 2);
    g.fill();

    return c;
}

function buildSprites() {
    sprites = {
        gold: makeGlowSprite('#ffd15c'),
        red: makeGlowSprite('#ff4f7e'),
        green: makeGlowSprite('#57f0b4'),
        white: makeGlowSprite('#fff2d8'),
        pink: makeGlowSprite('#ff8ac6'),
        mint: makeGlowSprite('#74ffe0'),
        blue: makeGlowSprite('#8aa8ff'),
        gift: makeGlowSprite('#ffe7c2'),
        snow: makeSoftSprite('#e8f3ff')
    };
    giftSprite = makeGiftSprite();
    snowmanSprite = makeSnowmanSprite();
    starSprite = makeStarSprite();
    titleSprite = makeTitleSprite('MERRY CHRISTMAS', ['#fffaf0', '#ffe3a0', '#ffd05c', '#ff9f45', '#ff78ad'], 'rgba(255,180,70,0.95)');
    loveSprite = makeTitleSprite('I LOVE YOU', ['#fff4fa', '#ffc0dc', '#ff7ab8', '#ff3d7f'], 'rgba(255,70,140,0.95)');
}

/* ---------------- Environment ---------------- */

let bgLinear = null;
let bgGlowA = null;
let bgGlowB = null;
let vignetteGrad = null;
let bgDecor = null;
let giftSprite = null;
let snowmanSprite = null;

function rebuildBackground() {
    if (!ctx || !W || !H) return;
    bgLinear = ctx.createLinearGradient(0, 0, 0, H);
    bgLinear.addColorStop(0, '#0b0619');
    bgLinear.addColorStop(0.48, '#07030f');
    bgLinear.addColorStop(1, '#020106');

    bgGlowA = ctx.createRadialGradient(W * 0.5, H * 0.44, 0, W * 0.5, H * 0.44, Math.max(W, H) * 0.62);
    bgGlowA.addColorStop(0, 'rgba(86, 40, 138, 0.34)');
    bgGlowA.addColorStop(0.45, 'rgba(38, 18, 70, 0.16)');
    bgGlowA.addColorStop(1, 'rgba(4, 2, 10, 0)');

    bgGlowB = ctx.createRadialGradient(W * 0.18, H * 0.95, 0, W * 0.18, H * 0.95, Math.max(W, H) * 0.55);
    bgGlowB.addColorStop(0, 'rgba(255, 92, 160, 0.10)');
    bgGlowB.addColorStop(1, 'rgba(6, 3, 14, 0)');

    vignetteGrad = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.28, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vignetteGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vignetteGrad.addColorStop(0.7, 'rgba(2,1,5,0.24)');
    vignetteGrad.addColorStop(1, 'rgba(1,0,4,0.62)');

    bgDecor = buildBgDecor();
}

function buildBgDecor() {
    const res = Math.min(effDpr, 1.5);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W * res));
    c.height = Math.max(1, Math.round(H * res));
    const g = c.getContext('2d');
    if (!g) return null;
    g.setTransform(res, 0, 0, res, 0, 0);

    const minS = Math.min(W, H);

    // Layered snowy hills
    const hill = (baseY, amp, phase, topColor, bottomColor) => {
        g.beginPath();
        g.moveTo(-10, H + 10);
        for (let x = -10; x <= W + 20; x += 16) {
            const y = baseY +
                Math.sin(x * 0.0052 + phase) * amp +
                Math.sin(x * 0.013 + phase * 2.1) * amp * 0.4;
            g.lineTo(x, y);
        }
        g.lineTo(W + 10, H + 10);
        g.closePath();
        const grad = g.createLinearGradient(0, baseY - amp, 0, H);
        grad.addColorStop(0, topColor);
        grad.addColorStop(1, bottomColor);
        g.fillStyle = grad;
        g.fill();
    };

    hill(H * 0.80, H * 0.03, 0.7, 'rgba(116, 146, 230, 0.20)', 'rgba(20, 20, 70, 0.04)');
    hill(H * 0.875, H * 0.022, 2.4, 'rgba(170, 200, 255, 0.16)', 'rgba(36, 46, 116, 0.06)');

    // Distant pine silhouettes on the horizon
    let seed = 20261225;
    const rnd = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };

    const drawPine = (x, baseY, height, lean, tone) => {
        const halfW = height * 0.34;
        g.save();
        g.translate(x, baseY);
        g.rotate(lean);
        const grad = g.createLinearGradient(-halfW, 0, halfW, 0);
        grad.addColorStop(0, 'rgba(22, ' + (48 + tone) + ', 58, 0.9)');
        grad.addColorStop(0.45, 'rgba(8, ' + (24 + tone) + ', 32, 0.92)');
        grad.addColorStop(1, 'rgba(4, 10, 18, 0.95)');
        g.fillStyle = grad;
        g.fillRect(-height * 0.035, -height * 0.12, height * 0.07, height * 0.16);
        for (let t = 0; t < 3; t++) {
            const top = -height * (0.18 + t * 0.24);
            const tierH = height * 0.44;
            const tierW = halfW * (0.62 + t * 0.24);
            g.beginPath();
            g.moveTo(0, top);
            g.lineTo(tierW, top + tierH);
            g.lineTo(-tierW, top + tierH);
            g.closePath();
            g.fill();
        }
        // Frosted rim
        g.strokeStyle = 'rgba(160, 214, 255, 0.13)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, -height);
        g.lineTo(halfW * 0.86, -height * 0.28);
        g.moveTo(0, -height * 0.62);
        g.lineTo(halfW * 0.7, -height * 0.16);
        g.stroke();
        g.restore();
    };

    const pineCount = Math.max(8, Math.round(W / 115));
    for (let i = 0; i < pineCount; i++) {
        const x = (i + 0.5) / pineCount * W + (rnd() - 0.5) * W * 0.06;
        const baseY = H * 0.888 + rnd() * H * 0.018;
        const height = clamp(minS * (0.09 + rnd() * 0.12), 36, 175);
        drawPine(x, baseY, height, (rnd() - 0.5) * 0.06, Math.round(rnd() * 20));
    }

    // Warm village lights twinkling under the pines (static baked glow)
    const lightColors = ['#ffd977', '#ff8ac6', '#74ffe0', '#8aa8ff', '#ffe7c2'];
    const lightCount = Math.round(pineCount * 1.5);
    for (let i = 0; i < lightCount; i++) {
        const lx = rnd() * W;
        const ly = H * (0.885 + rnd() * 0.03);
        const lr = 1.2 + rnd() * 1.5;
        const col = lightColors[Math.floor(rnd() * lightColors.length)];
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.shadowColor = col;
        g.shadowBlur = 10;
        g.fillStyle = col;
        g.globalAlpha = 0.55 + rnd() * 0.3;
        g.beginPath();
        g.arc(lx, ly, lr, 0, Math.PI * 2);
        g.fill();
        g.restore();
    }

    // Front snow bank
    hill(H * 0.945, H * 0.014, 4.1, 'rgba(208, 226, 255, 0.22)', 'rgba(12, 16, 44, 0.32)');

    // Faint cold sheen along the snow bank top
    g.save();
    g.globalCompositeOperation = 'lighter';
    const sheen = g.createLinearGradient(0, H * 0.90, 0, H);
    sheen.addColorStop(0, 'rgba(150, 190, 255, 0)');
    sheen.addColorStop(0.55, 'rgba(150, 190, 255, 0.06)');
    sheen.addColorStop(1, 'rgba(150, 190, 255, 0)');
    g.fillStyle = sheen;
    g.fillRect(0, H * 0.88, W, H * 0.12);
    g.restore();

    return c;
}

function createStars() {
    stars = [];
    const count = preset.stars;
    for (let i = 0; i < count; i++) {
        const pick = Math.random();
        stars.push({
            u: Math.random(),
            v: Math.random() * 0.82,
            size: 1.2 + Math.random() * 2.4,
            phase: Math.random() * Math.PI * 2,
            speed: 0.4 + Math.random() * 1.3,
            sprite: pick > 0.86 ? sprites.gold : pick > 0.72 ? sprites.blue : sprites.white,
            base: 0.35 + Math.random() * 0.55
        });
    }
}

function createSnow() {
    snow = [];
    const count = preset.snow;
    for (let i = 0; i < count; i++) {
        const depth = Math.random();
        snow.push({
            u: Math.random(),
            v: Math.random(),
            size: 0.7 + depth * 1.5,
            speed: 0.018 + depth * 0.055,
            drift: 0.35 + Math.random() * 0.9,
            phase: Math.random() * Math.PI * 2,
            sway: 0.006 + Math.random() * 0.014,
            alpha: 0.28 + depth * 0.55,
            front: depth > 0.52
        });
    }
}

/* ---------------- Particles ---------------- */

function createParticles() {
    particles = [];
    const pushType = (type, count, size, sprite, twinkle) => {
        for (let i = 0; i < count; i++) {
            const p = {
                type,
                sprite,
                size: size * (0.72 + Math.random() * 0.62),
                phase: Math.random() * Math.PI * 2,
                twSpeed: twinkle * (0.7 + Math.random() * 0.8),
                x: 0, y: 0, z: 0,
                tx: 0, ty: 0, tz: 0,
                ex: 0, ey: 0, ez: 0,
                hx: 0, hy: 0, hz: 0
            };

            // Spiral tree
            const y = Math.random() * 72 - 36;
            const progress = (y + 36) / 72;
            const radius = Math.max(0.5, (1 - progress) * 34.5) * Math.pow(Math.random(), 0.52);
            const theta = progress * Math.PI * 7 + Math.random() * Math.PI * 2;
            p.tx = Math.cos(theta) * radius + (Math.random() - 0.5) * 1.4;
            p.ty = y;
            p.tz = Math.sin(theta) * radius + (Math.random() - 0.5) * 1.4;

            // Exploded cloud (wide glow region like the original 3D build)
            const u = Math.random() * 2 - 1;
            const a = Math.random() * Math.PI * 2;
            const r = 64 * Math.cbrt(Math.random());
            const s = Math.sqrt(1 - u * u);
            p.ex = r * s * Math.cos(a);
            p.ey = r * u * 0.8;
            p.ez = r * s * Math.sin(a);

            // Heart
            const t = Math.random() * Math.PI * 2;
            const fill = Math.pow(Math.random(), 0.34);
            p.hx = 16 * Math.pow(Math.sin(t), 3) * fill * 2.0 + (Math.random() - 0.5) * 1.2;
            p.hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * fill * 2.0 + 3 + (Math.random() - 0.5) * 1.2;
            p.hz = (Math.random() - 0.5) * 9 * fill;

            if (appState === 'HEART') { p.x = p.hx; p.y = p.hy; p.z = p.hz; }
            else if (appState === 'TREE') { p.x = p.tx; p.y = p.ty; p.z = p.tz; }
            else { p.x = p.ex; p.y = p.ey; p.z = p.ez; }
            particles.push(p);
        }
    };

    pushType('gold', preset.gold, 1.05, sprites.gold, 2.6);
    pushType('red', preset.red, 1.55, sprites.red, 2.1);
    pushType('green', preset.green, 1.38, sprites.green, 2.3);
    pushType('gift', preset.gift, 1.85, sprites.gift, 1.6);
}

/* ---------------- Scene sizing ---------------- */

let sceneScale = 1;
let centerX = 0;
let centerY = 0;
let bgDim = 1;

function applyCanvasSize() {
    W = Math.max(1, window.innerWidth || 1);
    H = Math.max(1, window.innerHeight || 1);
    if (!cvs || !ctx) return;
    const cap = Math.min(window.devicePixelRatio || 1, preset.dpr);
    effDpr = Math.max(0.75, cap * dprScale);
    const pw = Math.max(1, Math.round(W * effDpr));
    const ph = Math.max(1, Math.round(H * effDpr));
    if (cvs.width !== pw) cvs.width = pw;
    if (cvs.height !== ph) cvs.height = ph;
    cvs.style.width = W + 'px';
    cvs.style.height = H + 'px';
    ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
    const portrait = H > W * 1.05;
    // Reserve room above the tree for the star topper and MERRY CHRISTMAS title
    sceneScale = portrait ? W / 94 : Math.min(W / 128, H / 122);
    centerX = W / 2;
    centerY = portrait ? H * 0.53 : H * 0.61;
    rebuildBackground();
}

function onResize() {
    if (!sceneBuilt) return;
    applyCanvasSize();
}

function initScene() {
    if (sceneBuilt) return true;
    const container = $('canvas-container');
    if (!container) return false;
    cvs = document.createElement('canvas');
    cvs.id = 'scene-canvas';
    cvs.setAttribute('role', 'img');
    cvs.setAttribute('aria-label', 'Cây thông Noel lung linh làm từ hạt sáng.');
    cvs.textContent = 'Cảnh Giáng Sinh tương tác bằng hạt sáng.';
    container.appendChild(cvs);
    updateSceneA11y();
    ctx = cvs.getContext('2d', { alpha: false });
    if (!ctx) {
        showHint('Trình duyệt này chưa hỗ trợ Canvas 2D. Bạn thử mở bằng Chrome hoặc Edge nhé.', 7000);
        return false;
    }

    buildSprites();
    initPhotos();
    updateImageCount();
    W = Math.max(1, window.innerWidth || 1);
    H = Math.max(1, window.innerHeight || 1);
    applyCanvasSize();
    createStars();
    createSnow();
    createParticles();
    bindInput();
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    sceneBuilt = true;
    lastT = performance.now();
    return true;
}

function rebuildScene() {
    if (!sceneBuilt) return;
    preset = resolvePreset();
    dprScale = 1;
    createStars();
    createSnow();
    createParticles();
    applyCanvasSize();
    lastT = performance.now();
}

function onVisibilityChange() {
    lastT = performance.now();
}

/* ---------------- Image manager ---------------- */

const DEFAULT_IMAGES = ['image1.jpeg', 'image2.jpeg', 'image3.jpeg', 'image4.jpeg', 'image5.jpeg'];
let userImageCount = 0;

function makePhotoPlaceholder(i) {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const g = c.getContext('2d');
    const palettes = [
        ['#3a1b5e', '#a2396f'],
        ['#12294f', '#2f7f8d'],
        ['#4a1838', '#c0445b'],
        ['#1d2b55', '#6b4bb8'],
        ['#3d1a47', '#c56a4a']
    ];
    const p = palettes[i % palettes.length];
    const grad = g.createLinearGradient(0, 0, 640, 480);
    grad.addColorStop(0, p[0]);
    grad.addColorStop(1, p[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 480);
    const glow = g.createRadialGradient(320, 230, 0, 320, 230, 260);
    glow.addColorStop(0, 'rgba(255,230,180,0.34)');
    glow.addColorStop(1, 'rgba(255,230,180,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 640, 480);
    g.fillStyle = 'rgba(255,255,255,0.82)';
    g.font = 'italic 700 78px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('✦', 320, 205);
    g.font = '600 28px Georgia, serif';
    g.fillStyle = 'rgba(255,255,255,0.72)';
    g.fillText('Kỷ niệm ' + (i + 1), 320, 290);
    return c;
}

function makePhotoSlot(i) {
    const placeholder = makePhotoPlaceholder(i);
    return {
        source: placeholder,
        owned: true,
        userSelected: false,
        aspect: 4 / 3,
        sx: 0, sy: 0, sw: 0, sh: 0, srot: 0, alpha: 0, depth: 0,
        phase: i * 1.31,
        targetAlpha: 0
    };
}

function loadDefaultPhoto(photo, file) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
        if (photo.userSelected) return;
        if (photo.owned && photo.source) {
            photo.source.width = 1;
            photo.source.height = 1;
        }
        photo.source = img;
        photo.owned = false;
        photo.aspect = (img.naturalWidth || 4) / (img.naturalHeight || 3);
    };
    img.onerror = () => { /* keep placeholder */ };
    img.src = './' + file;
}

function initPhotos() {
    photos = [];
    for (let i = 0; i < 5; i++) {
        const photo = makePhotoSlot(i);
        photos.push(photo);
        loadDefaultPhoto(photo, DEFAULT_IMAGES[i]);
    }
    userImageCount = 0;
    updateImageCount();
}

function updateImageCount() {
    const count = Math.min(userImageCount, 5);
    const el = $('imageCount');
    if (el) el.textContent = count + '/5';
    const btn = $('btnPickImages');
    if (btn) btn.setAttribute('aria-label', 'Chọn ảnh từ máy (' + count + '/5)');
    updateEmptyPhotosState();
    updateSceneA11y();
}

function fileToUserCanvas(file) {
    return new Promise((resolve, reject) => {
        const allowed = ['image/jpeg', 'image/png', 'image/webp'];
        const okExt = /\.(jpe?g|png|webp)$/i.test(file.name || '');
        if (file.type && !allowed.includes(file.type) && !okExt) {
            reject(new Error('type'));
            return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('read'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('decode'));
            img.onload = () => {
                const sw = img.naturalWidth || img.width;
                const sh = img.naturalHeight || img.height;
                if (!sw || !sh) { reject(new Error('empty')); return; }
                const maxSide = 1280;
                const k = Math.min(1, maxSide / Math.max(sw, sh));
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(sw * k));
                c.height = Math.max(1, Math.round(sh * k));
                const g = c.getContext('2d');
                if (!g) { reject(new Error('canvas')); return; }
                g.drawImage(img, 0, 0, c.width, c.height);
                resolve(c);
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

async function handleImageFiles(fileList) {
    const files = Array.from(fileList || []).slice(0, 5);
    if (!files.length) return;
    try {
        const canvases = await Promise.all(files.map(fileToUserCanvas));
        for (let i = 0; i < photos.length; i++) {
            const photo = photos[i];
            const canvas = canvases[i];
            const old = photo.source;
            if (photo.owned && old && old !== canvas) {
                old.width = 1;
                old.height = 1;
            }
            if (canvas) {
                photo.source = canvas;
                photo.owned = true;
                photo.userSelected = true;
                photo.aspect = canvas.width / canvas.height;
            } else {
                photo.source = makePhotoPlaceholder(i);
                photo.owned = true;
                photo.userSelected = false;
                photo.aspect = 4 / 3;
            }
            photo.alpha = 0;
            photo.sw = 10;
            photo.sh = 10;
            photo.depth = 0;
        }
        userImageCount = canvases.length;
        selectedIndex = 0;
        updateImageCount();
        updateEmptyPhotosState();
        updateSceneA11y();
        setSceneState('EXPLODE', 'input');
        showHint('Đã thêm ' + canvases.length + ' ảnh. Chọn một ảnh để xem lớn nhé.', 5200);
    } catch (e) {
        showHint('Mình chưa đọc được ảnh này. Bạn chọn ảnh JPG, PNG hoặc WEBP giúp mình nhé.', 5600);
    }
}

/* ---------------- Scene state & 2D Render ---------------- */

function setSceneState(next, source = 'system') {
    if (!['TREE', 'HEART', 'EXPLODE', 'PHOTO'].includes(next)) return;
    if (next === appState && source !== 'reset') {
        updateEmptyPhotosState();
        updateSceneA11y();
        return;
    }
    prevState = appState;
    appState = next;
    if (next === 'TREE') view.targetZoom = 1;
    updateEmptyPhotosState();
    updateSceneA11y();
}

function cycleScene(direction = 1) {
    const states = ['TREE', 'EXPLODE', 'HEART'];
    const i = states.indexOf(appState);
    const cur = i < 0 ? 1 : i;
    setSceneState(states[(cur + direction + states.length) % states.length], 'input');
    showHint(sceneTip(appState), 4800);
}

function drawSpriteCentered(sprite, x, y, w, h, alpha = 1, rot = 0) {
    if (!sprite || alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
}

function drawPhotoCard(photo, x, y, w, h, rot, alpha, isFocused) {
    if (!photo || !photo.source || alpha <= 0.01 || w < 2 || h < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);

    const pad = Math.max(5, Math.min(w, h) * 0.065);
    const bottomPad = pad * 2.1;
    const fw = w + pad * 2;
    const fh = h + pad + bottomPad;
    const ox = -fw * 0.5;
    const oy = -h * 0.5 - pad;

    ctx.shadowColor = isFocused ? 'rgba(255, 200, 110, 0.35)' : 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = isFocused ? 36 : 18;
    ctx.shadowOffsetY = isFocused ? 14 : 8;

    const frameGrad = ctx.createLinearGradient(ox, oy, ox + fw, oy + fh);
    frameGrad.addColorStop(0, '#fff9eb');
    frameGrad.addColorStop(0.55, '#f4ebd7');
    frameGrad.addColorStop(1, '#e8dac1');
    ctx.fillStyle = frameGrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(ox, oy, fw, fh, Math.max(6, pad * 0.9));
    else ctx.rect(ox, oy, fw, fh);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.strokeStyle = isFocused ? 'rgba(255, 217, 119, 0.85)' : 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = isFocused ? 1.8 : 1;
    ctx.stroke();

    // Draw image clipped inside frame (cover fit)
    const ix = -w * 0.5;
    const iy = -h * 0.5;
    ctx.save();
    ctx.beginPath();
    const ir = Math.max(3, pad * 0.45);
    if (ctx.roundRect) ctx.roundRect(ix, iy, w, h, ir);
    else ctx.rect(ix, iy, w, h);
    ctx.clip();

    const src = photo.source;
    const sw = src.naturalWidth || src.width || 1;
    const sh = src.naturalHeight || src.height || 1;
    const imgAspect = sw / sh;
    const boxAspect = w / h;
    let dw = w;
    let dh = h;
    if (imgAspect > boxAspect) {
        dw = h * imgAspect;
    } else {
        dh = w / imgAspect;
    }
    ctx.drawImage(src, -dw * 0.5, -dh * 0.5, dw, dh);
    ctx.restore();

    ctx.restore();
}

const LED_ROWS = [
    { y: -33, from: -28, to: -10, offset: 0 },
    { y: -33, from: 10, to: 28, offset: Math.PI },
    { y: -22, from: -22, to: -7, offset: Math.PI * 0.5 },
    { y: -22, from: 7, to: 22, offset: Math.PI * 1.5 },
    { y: -11, from: -19, to: -5, offset: 0.9 },
    { y: -11, from: 5, to: 19, offset: 2.9 },
    { y: 0, from: -15, to: -4, offset: 2.0 },
    { y: 0, from: 4, to: 15, offset: 4.0 }
];

const TREE_GIFTS = [
    { x: -24, y: -35.5, z: 7, scale: 8.6, phase: 0.2 },
    { x: 24, y: -35.5, z: 6, scale: 8.2, phase: 1.6 },
    { x: -15, y: -37.2, z: 12, scale: 7.0, phase: 2.8 },
    { x: 16, y: -37.0, z: 11, scale: 7.2, phase: 3.9 },
    { x: 1, y: -37.6, z: 16, scale: 7.2, phase: 5.1 }
];

function drawLedsAndGifts(time, cosY, sinY, s, treeAlpha) {
    if (treeAlpha <= 0.02) return;
    const ledColors = [sprites.pink, sprites.mint, sprites.gold, sprites.blue];

    // Twinkling LED light strings draped down both sides of the tree
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let r = 0; r < LED_ROWS.length; r++) {
        const row = LED_ROWS[r];
        const count = 8;
        for (let i = 0; i < count; i++) {
            const t = i / (count - 1);
            const lx = row.from + (row.to - row.from) * t;
            const ly = row.y + 3.2 * (1 - Math.pow(2 * t - 1, 2));
            const px = centerX + (lx * cosY) * s;
            const py = centerY - ly * s + Math.sin(time * 1.4 + i * 0.6 + row.offset) * 1.2;
            const blink = 0.45 + 0.55 * Math.sin(time * 2.2 + i * 0.75 + row.offset);
            const size = (1.6 + blink * 0.7) * s;
            ctx.globalAlpha = treeAlpha * (0.4 + blink * 0.55);
            const sp = ledColors[(i + r) % ledColors.length];
            ctx.drawImage(sp, px - size, py - size, size * 2, size * 2);
        }
    }
    ctx.restore();


    // Snowman beside the tree (fades with the tree scene)
    if (snowmanSprite) {
        const smH = 30 * s;
        const smW = smH * 0.8;
        const smX = centerX - (W > H ? 43 : 33) * s;
        const groundY = centerY + 36.5 * s;
        const smY = groundY - smH * 0.5;
        drawSpriteCentered(snowmanSprite, smX, smY, smW, smH, treeAlpha * 0.98, Math.sin(time * 0.9) * 0.016);
    }

    // Gifts at tree base
    if (giftSprite) {
        for (let i = 0; i < TREE_GIFTS.length; i++) {
            const g = TREE_GIFTS[i];
            const rx = g.x * cosY - g.z * sinY;
            const rz = g.x * sinY + g.z * cosY;
            const pScale = 140 / (140 - rz);
            const gx = centerX + rx * pScale * s;
            const gy = centerY - (g.y + Math.sin(time * 1.1 + g.phase) * 0.55) * pScale * s;
            const size = g.scale * pScale * s;
            drawSpriteCentered(giftSprite, gx, gy, size, size, treeAlpha * 0.96, Math.sin(time * 0.8 + g.phase) * 0.04);
        }
    }
}

function updateAndRender(now) {
    rafId = requestAnimationFrame(updateAndRender);
    const dt = Math.min((now - lastT) / 1000 || 0.016, 0.05);
    lastT = now;
    if (document.hidden || !sceneBuilt) return;

    const time = now / 1000;
    perf.tick(dt);
    shadeFrame = !shadeFrame;
    audioLevel = audio.enabled ? audio.level() : 0;

    // Smooth view
    if (!dragging) view.targetRotY += dt * 0.12;
    view.targetRotX = clamp(view.targetRotX, -0.35, 0.35);
    const viewEase = 1 - Math.exp(-7.5 * dt);
    view.rotY += (view.targetRotY - view.rotY) * viewEase;
    view.rotX += (view.targetRotX - view.rotX) * viewEase;
    view.zoom += (view.targetZoom - view.zoom) * (1 - Math.exp(-9 * dt));

    const s = sceneScale * view.zoom;
    const cosY = Math.cos(view.rotY);
    const sinY = Math.sin(view.rotY);
    const cosX = Math.cos(view.rotX);
    const sinX = Math.sin(view.rotX);

    // 1. Background
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = bgLinear || '#05030c';
    ctx.fillRect(0, 0, W, H);
    if (bgGlowA) {
        ctx.fillStyle = bgGlowA;
        ctx.fillRect(0, 0, W, H);
    }
    if (bgGlowB) {
        ctx.fillStyle = bgGlowB;
        ctx.fillRect(0, 0, W, H);
    }
    if (bgDecor) {
        ctx.drawImage(bgDecor, 0, 0, W, H);
    }

    // 2. Twinkling stars
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        const tw = 0.45 + 0.55 * Math.sin(time * st.speed + st.phase);
        const sx = st.u * W;
        const sy = st.v * H;
        const r = st.size * (0.85 + tw * 0.35) * (1 + audioLevel * 0.18);
        ctx.globalAlpha = st.base * (0.35 + tw * 0.65);
        ctx.drawImage(st.sprite, sx - r * 2, sy - r * 2, r * 4, r * 4);
    }
    ctx.restore();

    // 3. Back snow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < snow.length; i++) {
        const fl = snow[i];
        fl.v += fl.speed * dt;
        if (fl.v > 1.04) {
            fl.v = -0.04;
            fl.u = Math.random();
        }
        if (fl.front) continue;
        const sx = (fl.u + Math.sin(time * fl.drift + fl.phase) * fl.sway) * W;
        const sy = fl.v * H;
        const r = fl.size * 3.2;
        ctx.globalAlpha = fl.alpha;
        ctx.drawImage(sprites.snow, sx - r, sy - r, r * 2, r * 2);
    }
    ctx.restore();

    // 4. Particles (morph + 2.5D projection)
    const pEase = 1 - Math.pow(0.0012, dt);
    const isHeart = appState === 'HEART';
    const dimParticles = appState === 'PHOTO' ? 0.4 : appState === 'EXPLODE' ? 0.62 : 1;
    const sparkleBoost = appState === 'EXPLODE' ? 1.65 : appState === 'PHOTO' ? 1.3 : 1;
    const heartBeat = isHeart ? 1 + Math.abs(Math.sin(time * 2.8)) * 0.055 + audioLevel * 0.08 : 1;
    // Heart is a flat, front-facing 2D shape: remove world rotation so it never spins around
    const heartFade = uiAnim.love;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        let tx = p.tx;
        let ty = p.ty;
        let tz = p.tz;
        if (isHeart) {
            tx = p.hx * heartBeat;
            ty = p.hy * heartBeat;
            tz = p.hz * 0.6 * heartBeat;
        } else if (appState === 'EXPLODE' || appState === 'PHOTO') {
            tx = p.ex;
            ty = p.ey;
            tz = p.ez;
        }
        p.x += (tx - p.x) * pEase;
        p.y += (ty - p.y) * pEase;
        p.z += (tz - p.z) * pEase;

        // Blend the world rotation out while showing the heart, keep it otherwise
        const spin = 1 - heartFade;
        const yaw = view.rotY * spin;
        const pitch = view.rotX * spin;
        const cY = Math.cos(yaw), sY = Math.sin(yaw);
        const cX = Math.cos(pitch), sX = Math.sin(pitch);
        const rx = p.x * cY - p.z * sY;
        const rz0 = p.x * sY + p.z * cY;
        const ry = p.y * cX - rz0 * sX;
        const rz = p.y * sX + rz0 * cX;

        const persp = 155 / Math.max(45, 155 - rz);
        const sx = centerX + rx * persp * s;
        const sy = centerY - ry * persp * s;

        if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;

        const tw = 0.68 + 0.32 * Math.sin(time * p.twSpeed + p.phase) + audioLevel * 0.28;
        // Depth fade only applies while rotating; in HEART all particles keep full clarity
        const depthFade = isHeart ? 1 : clamp((rz + 55) / 100, 0.58, 1.0);
        const radius = p.size * persp * s * (0.82 + tw * 0.19) * sparkleBoost;
        ctx.globalAlpha = clamp(depthFade * tw * dimParticles, 0.05, 0.96);
        ctx.drawImage(p.sprite, sx - radius, sy - radius, radius * 2, radius * 2);
    }
    ctx.restore();

    // 5. Tree decorations & titles
    const treeTarget = appState === 'TREE' ? 1 : 0;
    const loveTarget = appState === 'HEART' ? 1 : 0;
    uiAnim.title += (treeTarget - uiAnim.title) * (1 - Math.exp(-7 * dt));
    uiAnim.love += (loveTarget - uiAnim.love) * (1 - Math.exp(-7 * dt));

    if (uiAnim.title > 0.02) {
        drawLedsAndGifts(time, cosY, sinY, s, uiAnim.title);

        // Star topper on the tree apex
        const starY = centerY - 39.5 * cosX * s;
        const starSize = (11.2 + Math.sin(time * 3.2) * 0.6 + Math.min(audioLevel, 1) * 2.0) * s;
        drawSpriteCentered(starSprite, centerX, starY, starSize, starSize, uiAnim.title, Math.sin(time * 0.8) * 0.08);

        // Title sits above the star, never overlapping it or the top HUD.
        // Reserve a fixed star half-size so the title never jitters while the star pulses.
        const starTopY = starY - 6.8 * s;
        const shortLandscape = W > H && H < 520;
        const hudBottom = shortLandscape ? 46 : 84;
        const gap = shortLandscape ? 10 : 16;
        const room = starTopY - gap - hudBottom;

        if (room > 24) {
            const titleW = Math.min(W * 0.88, 72 * s, room * 6.2);
            if (titleW > 90) {
                const titleH = titleW * 0.25;
                const bob = Math.abs(Math.sin(time * 1.1)) * Math.min(2.2, room * 0.03);
                const titleY = starTopY - gap - 0.32 * titleH - bob;
                drawSpriteCentered(titleSprite, centerX, titleY, titleW, titleH, uiAnim.title);
            }
        }
    }

    if (uiAnim.love > 0.02) {
        const beat = 1 + audioLevel * 0.2 + Math.abs(Math.sin(time * 2.6)) * 0.05;
        const heartBottomY = centerY + 31.5 * heartBeat * s;
        const bottomLimit = H - Math.max(16, H * 0.035);
        const room = bottomLimit - 12 - heartBottomY;
        if (room > 24) {
            const loveW = Math.min(W * 0.86, 62 * s, room * 6.2) * beat;
            if (loveW > 90) {
                const loveH = loveW * 0.25;
                const bob = Math.abs(Math.sin(time * 1.2)) * Math.min(2.2, room * 0.03);
                const loveY = heartBottomY + 12 + 0.32 * loveH + bob;
                drawSpriteCentered(loveSprite, centerX, loveY, loveW, loveH, uiAnim.love);
            }
        }
    }

    // 6. Photos (EXPLODE ring / PHOTO zoom)
    const showPhotos = appState === 'EXPLODE' || appState === 'PHOTO';
    const kPhoto = 1 - Math.exp(-8 * dt);
    const nPhotos = photos.length;
    const isPortrait = H > W;
    // No user uploads yet? Show the default gallery so the scene never feels empty.
    const usingDefaultGallery = userImageCount === 0;
    const activePhotos = photos.filter((p) => usingDefaultGallery || p.userSelected);
    const nActive = activePhotos.length;

    for (let i = 0; i < nPhotos; i++) {
        const ph = photos[i];
        if (!showPhotos || !(usingDefaultGallery || ph.userSelected)) {
            ph.alpha += (0 - ph.alpha) * kPhoto;
            ph.sw += (10 - ph.sw) * kPhoto;
            ph.sh += (10 - ph.sh) * kPhoto;
            continue;
        }

        const activeIdx = activePhotos.indexOf(ph);
        if (appState === 'EXPLODE') {
            const angle = time * 0.22 + view.rotY * 0.45 + (activeIdx / Math.max(1, nActive)) * Math.PI * 2;
            const orbitX = isPortrait ? Math.min(W * 0.34, 24 * s) : Math.min(W * 0.33, 32 * s);
            const orbitY = isPortrait ? Math.min(H * 0.16, 13 * s) : Math.min(H * 0.13, 10 * s);
            const front = (Math.cos(angle) + 1) * 0.5;
            const targetX = centerX + Math.sin(angle) * orbitX;
            const targetY = centerY + Math.cos(angle) * orbitY + Math.sin(time * 1.1 + ph.phase) * 6;
            const baseCard = isPortrait ? Math.min(W * 0.33, 148) : Math.min(W * 0.17, 178);
            const scaleFactor = (0.64 + front * 0.52) * clamp(view.zoom, 0.78, 1.35);
            const aspect = clamp(ph.aspect || 1.33, 0.68, 1.6);
            const targetW = baseCard * scaleFactor;
            const targetH = targetW / aspect;
            const targetRot = Math.sin(angle) * 0.11;

            if (ph.alpha < 0.03) {
                ph.sx = centerX;
                ph.sy = centerY;
                ph.sw = targetW * 0.2;
                ph.sh = targetH * 0.2;
            }
            ph.sx += (targetX - ph.sx) * kPhoto;
            ph.sy += (targetY - ph.sy) * kPhoto;
            ph.sw += (targetW - ph.sw) * kPhoto;
            ph.sh += (targetH - ph.sh) * kPhoto;
            ph.srot += (targetRot - ph.srot) * kPhoto;
            ph.alpha += ((0.42 + front * 0.58) - ph.alpha) * kPhoto;
            ph.depth = front;
            if (front > 0.92 && prevState !== 'PHOTO') selectedIndex = i;
        } else {
            const isSel = i === selectedIndex;
            const aspect = clamp(ph.aspect || 1.33, 0.62, 1.75);
            if (isSel) {
                const maxW = W * 0.78;
                const maxH = H * 0.64;
                let targetW = Math.min(maxW, maxH * aspect) * clamp(view.zoom, 0.75, 1.45);
                let targetH = targetW / aspect;
                if (targetH > maxH * 1.1) {
                    targetH = maxH * 1.1;
                    targetW = targetH * aspect;
                }
                ph.sx += (centerX - ph.sx) * kPhoto;
                ph.sy += (centerY - H * 0.02 - ph.sy) * kPhoto;
                ph.sw += (targetW - ph.sw) * kPhoto;
                ph.sh += (targetH - ph.sh) * kPhoto;
                ph.srot += (0 - ph.srot) * kPhoto;
                ph.alpha += (1 - ph.alpha) * kPhoto;
                ph.depth = 10;
            } else {
                ph.alpha += (0.12 - ph.alpha) * kPhoto;
                ph.depth = -1;
            }
        }
    }

    if (showPhotos || photos.some((p) => p.alpha > 0.02)) {
        const ordered = photos.slice().sort((a, b) => a.depth - b.depth);
        for (let i = 0; i < ordered.length; i++) {
            const ph = ordered[i];
            drawPhotoCard(ph, ph.sx, ph.sy, ph.sw, ph.sh, ph.srot, ph.alpha, appState === 'PHOTO' && ph === photos[selectedIndex]);
        }
    }

    // 7. Front snow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < snow.length; i++) {
        const fl = snow[i];
        if (!fl.front) continue;
        const sx = (fl.u + Math.sin(time * fl.drift + fl.phase) * fl.sway) * W;
        const sy = fl.v * H;
        const r = fl.size * 3.4;
        ctx.globalAlpha = fl.alpha;
        ctx.drawImage(sprites.snow, sx - r, sy - r, r * 2, r * 2);
    }
    ctx.restore();

    // 8. Soft vignette
    if (vignetteGrad) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = vignetteGrad;
        ctx.fillRect(0, 0, W, H);
    }

    prevState = appState;
}

/* ---------------- Input manager ---------------- */

const input = {
    pointers: new Map(),
    dragId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    moved: 0,
    multiTouch: false,
    suppressClickUntil: 0,
    pinch: null,
    lastTap: 0,
    lastTapX: 0,
    lastTapY: 0
};

function bindInput() {
    const container = $('canvas-container');
    if (!container) return;
    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('dblclick', (e) => {
        e.preventDefault();
        resetView();
    });
    container.addEventListener('contextmenu', (e) => e.preventDefault());
    container.addEventListener('click', (e) => {
        // Swallow the synthetic click browsers fire after a drag or pinch.
        if (performance.now() < input.suppressClickUntil) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    window.addEventListener('keydown', (e) => {
        if (!appStarted) return;
        if (e.key === 'Escape') {
            closeSettings();
            closeGuide();
        } else if (e.key === 'ArrowRight') {
            cycleScene(1);
        } else if (e.key === 'ArrowLeft') {
            cycleScene(-1);
        } else if (e.key === '+' || e.key === '=') {
            view.targetZoom = clamp(view.targetZoom + 0.12, ZOOM_MIN, ZOOM_MAX);
        } else if (e.key === '-') {
            view.targetZoom = clamp(view.targetZoom - 0.12, ZOOM_MIN, ZOOM_MAX);
        }
    });
}

function onPointerDown(e) {
    if (!appStarted || !sceneBuilt) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    input.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (input.pointers.size === 1) {
        input.dragId = e.pointerId;
        input.startX = input.lastX = e.clientX;
        input.startY = input.lastY = e.clientY;
        input.startTime = performance.now();
        input.moved = 0;
        input.multiTouch = false;
        dragging = true;
        const container = $('canvas-container');
        if (container) container.classList.add('dragging');
        hideHint();
    } else if (input.pointers.size === 2) {
        const pts = [...input.pointers.values()];
        input.pinch = {
            dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
            zoom: view.targetZoom
        };
        input.multiTouch = true;
        input.dragId = null;
        input.suppressClickUntil = performance.now() + 450;
        dragging = false;
        const container = $('canvas-container');
        if (container) container.classList.remove('dragging');
    }
}

function onPointerMove(e) {
    const p = input.pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;

    if (input.pinch && input.pointers.size >= 2) {
        e.preventDefault();
        const pts = [...input.pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        view.targetZoom = clamp(input.pinch.zoom * (d / input.pinch.dist), ZOOM_MIN, ZOOM_MAX);
        return;
    }

    if (input.dragId === e.pointerId) {
        e.preventDefault();
        const dx = e.clientX - input.lastX;
        const dy = e.clientY - input.lastY;
        input.lastX = e.clientX;
        input.lastY = e.clientY;
        input.moved += Math.abs(dx) + Math.abs(dy);
        view.targetRotY += dx * 0.006;
        view.targetRotX += dy * 0.003;
    }
}

function onPointerUp(e) {
    const existed = input.pointers.delete(e.pointerId);
    if (!existed) return;

    if (input.pinch && input.pointers.size < 2) input.pinch = null;

    if (input.dragId === e.pointerId) {
        const now = performance.now();
        const totalX = e.clientX - input.startX;
        const totalY = e.clientY - input.startY;
        const elapsed = now - input.startTime;
        const cancel = e.type === 'pointercancel';
        const multi = input.multiTouch;
        input.dragId = null;
        input.pinch = null;
        dragging = false;
        const container = $('canvas-container');
        if (container) container.classList.remove('dragging');

        if (cancel) {
            input.suppressClickUntil = now + 450;
            return;
        }
        const distance = Math.hypot(totalX, totalY);
        // Only count a real tap: finger/mouse stayed close to where it went down and ended quickly.
        if (!multi && input.moved < 12 && distance < 12 && elapsed < 450) {
            const doubleTap = now - input.lastTap < 320 &&
                Math.hypot(e.clientX - input.lastTapX, e.clientY - input.lastTapY) < 40;
            input.lastTap = now;
            input.lastTapX = e.clientX;
            input.lastTapY = e.clientY;
            if (doubleTap) resetView();
            else handleTap(e.clientX, e.clientY);
        } else if (input.moved >= 12 || distance >= 12 || multi) {
            input.suppressClickUntil = now + 450;
        }
    }
}

function onWheel(e) {
    if (!appStarted) return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0012);
    view.targetZoom = clamp(view.targetZoom * factor, ZOOM_MIN, ZOOM_MAX);
}

function pickPhoto2D(x, y) {
    let best = -1;
    let bestDepth = -Infinity;
    for (let i = 0; i < photos.length; i++) {
        const ph = photos[i];
        if (userImageCount > 0 && !ph.userSelected) continue;
        if (ph.alpha < 0.25 || ph.sw < 20 || ph.sh < 20) continue;
        const pad = Math.max(8, ph.sw * 0.12);
        if (Math.abs(x - ph.sx) <= ph.sw * 0.5 + pad && Math.abs(y - ph.sy) <= ph.sh * 0.55 + pad) {
            if (ph.depth > bestDepth) {
                bestDepth = ph.depth;
                best = i;
            }
        }
    }
    return best;
}

function handleTap(x, y) {
    if (!sceneBuilt) return;
    if (appState === 'PHOTO') {
        setSceneState('EXPLODE', 'input');
    } else if (appState === 'EXPLODE') {
        const idx = pickPhoto2D(x, y);
        if (idx >= 0) {
            selectedIndex = idx;
            setSceneState('PHOTO', 'input');
        } else {
            setSceneState('HEART', 'input');
        }
    } else if (appState === 'HEART') {
        setSceneState('TREE', 'input');
    } else {
        setSceneState('EXPLODE', 'input');
    }
    showHint(sceneTip(appState), 4800);
}

function resetView() {
    setSceneState('TREE', 'reset');
    view.targetZoom = 1;
    view.targetRotY = 0;
    view.targetRotX = 0;
    showHint('Đã trở về cây thông Noel.', 3600);
}

/* ---------------- Camera & hand tracking ---------------- */

const cam = {
    stream: null,
    hands: null,
    running: false,
    starting: false,
    cancel: false,
    video: null,
    canvas: null,
    ctx: null,
    card: null,
    idle: null,
    statusEl: null,
    aiCanvas: null,
    aiCtx: null,
    lastSend: 0,
    sending: false,
    timerId: 0
};

const gesture = {
    candidate: 'NONE',
    since: 0,
    held: false,
    lastFire: 0,
    pinch: { active: false, start: 0, zoom: 1, since: 0, fired: false }
};

function initCameraRefs() {
    cam.video = $('hand-video');
    cam.canvas = $('camera-preview');
    cam.ctx = cam.canvas ? cam.canvas.getContext('2d') : null;
    cam.card = $('camera-card');
    cam.idle = $('cam-idle');
    cam.statusEl = $('cam-status');
    cam.aiCanvas = document.createElement('canvas');
    cam.aiCanvas.width = 256;
    cam.aiCanvas.height = 192;
    cam.aiCtx = cam.aiCanvas.getContext('2d', { alpha: false });
}

function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        if (document.querySelector('script[src="' + src + '"]')) return resolve();
        const s = document.createElement('script');
        s.src = src;
        s.crossOrigin = 'anonymous';
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('script-load'));
        document.body.appendChild(s);
    });
}

async function ensureHands() {
    if (window.Hands) return;
    await loadScriptOnce('https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js');
    if (!window.Hands) throw new Error('hands-missing');
}

function setCameraUI(mode) {
    const btn = $('btnCamera');
    const label = $('camera-label');
    if (btn) {
        btn.classList.toggle('live', mode === 'live');
        btn.classList.toggle('busy', mode === 'busy');
        btn.setAttribute('aria-pressed', mode === 'live' ? 'true' : 'false');
        btn.setAttribute('aria-label', mode === 'live' ? 'Tắt camera' : mode === 'busy' ? 'Hủy bật camera' : 'Bật camera');
    }
    if (label) label.textContent = mode === 'live' ? 'Tắt camera' : mode === 'busy' ? 'Đang bật…' : 'Bật camera';
}

function setElHidden(id, hidden) {
    const el = $(id);
    if (el) el.classList.toggle('hidden', !!hidden);
}

function setCamTitle(text) {
    const el = $('cam-title');
    if (el && el.textContent !== text) el.textContent = text;
}

function setCamCollapsed(collapsed) {
    if (!cam.card) return;
    cam.card.classList.toggle('collapsed', !!collapsed);
    const btn = $('camCollapse');
    if (btn) {
        btn.textContent = collapsed ? '+' : '–';
        btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        btn.setAttribute('aria-label', collapsed ? 'Mở rộng khung camera' : 'Thu gọn khung camera');
    }
}

function setCamStatus(text) {
    if (cam.statusEl) cam.statusEl.textContent = text;
    updateSceneA11y();
}

function setInputMode(mode) {
    inputMode = mode;
    updateHint();
    updateSceneA11y();
}

function isTouchDevice() {
    return DEVICE.isTouch || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

function pointerHintText() {
    return isTouchDevice()
        ? 'Vuốt để xoay · Chạm để đổi cảnh · Chụm hai ngón để zoom'
        : 'Kéo để xoay · Nhấp để đổi cảnh · Cuộn để zoom';
}

function sceneTip(state) {
    const touch = isTouchDevice();
    const tap = touch ? 'Chạm' : 'Nhấp';
    if (state === 'EXPLODE') return 'Chọn một ảnh để xem lớn nhé · ' + tap + ' 2 lần để về cây thông.';
    if (state === 'PHOTO') return tap + ' lần nữa để quay lại thư viện ảnh nhé.';
    if (state === 'HEART') return tap + ' để về cây thông Noel nhé.';
    if (state === 'TREE') {
        return tap + ' để mở thư viện ảnh · ' +
            (touch ? 'Vuốt để xoay · Chụm hai ngón để zoom.' : 'Kéo để xoay · Cuộn để zoom.');
    }
    return '';
}

function updateHint() {
    if (!appStarted) return;
    const msg = inputMode === 'camera'
        ? 'Camera đã bật. Giơ tay vào khung nhé: xòe tay mở thư viện ảnh, chụm ngón chọn ảnh, nắm tay về cây thông.'
        : pointerHintText();
    showHint(msg, 7000);
}

function updateEmptyPhotosState() {
    const el = $('empty-photos');
    if (el) el.classList.add('hidden');
}

function updateSceneA11y() {
    if (!cvs) return;
    let desc = 'Màn hình Giáng Sinh tương tác.';
    if (appState === 'TREE') desc = 'Cây thông Noel lung linh làm từ ngàn hạt sáng.';
    else if (appState === 'EXPLODE') {
        desc = userImageCount === 0
            ? 'Thư viện ảnh mẫu đang bay vòng quanh. Bạn có thể bấm Chọn ảnh ở thanh trên để thêm ảnh riêng.'
            : 'Thư viện ảnh kỷ niệm của bạn đang bay vòng quanh.';
    }
    else if (appState === 'PHOTO') desc = 'Đang xem một tấm ảnh kỷ niệm lớn.';
    else if (appState === 'HEART') desc = 'Một trái tim lớn đập nhịp nhàng từ các hạt sáng.';

    if (cam.running) desc += ' Đang bật camera điều khiển bằng cử chỉ. Trạng thái: ' + (cam.statusEl ? cam.statusEl.textContent : '');
    else desc += ' Đang điều khiển bằng ' + (isTouchDevice() ? 'cảm ứng.' : 'chuột.');

    cvs.setAttribute('aria-label', desc);
}

function updateCameraSwitch(on) {
    const sw = $('setCamera');
    if (!sw) return;
    sw.classList.toggle('on', on);
    sw.setAttribute('aria-checked', on ? 'true' : 'false');
}

async function startCamera() {
    if (cam.running || cam.starting) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        handleCamFailure({ name: 'NotSupportedError' });
        return;
    }
    cam.starting = true;
    cam.cancel = false;
    setCameraUI('busy');
    setCamTitle('Camera đang bật');
    setCamStatus('Đang xin quyền camera');
    if (cam.card) cam.card.classList.remove('hidden');
    if (cam.card) cam.card.setAttribute('data-state', 'busy');
    if (cam.idle) {
        cam.idle.textContent = 'Đợi mình chút nhé, đang xin quyền camera…';
        cam.idle.classList.remove('hidden');
    }
    setCamCollapsed(false);
    setElHidden('camRetry', true);
    setElHidden('camStop', false);
    setElHidden('camGuide', false);

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
            audio: false
        });
        if (cam.cancel) {
            stream.getTracks().forEach((t) => t.stop());
            throw new Error('cancelled');
        }
        cam.stream = stream;
        cam.video.srcObject = stream;
        await cam.video.play();
        await ensureHands();
        if (cam.cancel) throw new Error('cancelled');

        const hands = new Hands({
            locateFile: (file) => 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/' + file
        });
        hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 0,
            minDetectionConfidence: 0.6,
            minTrackingConfidence: 0.55
        });
        hands.onResults(onHandResults);
        cam.hands = hands;

        cam.running = true;
        cam.starting = false;
        if (cam.idle) cam.idle.classList.add('hidden');
        if (cam.card) cam.card.setAttribute('data-state', 'live');
        setCameraUI('live');
        setCamStatus('Chưa thấy tay');
        setInputMode('camera');
        updateCameraSwitch(true);
        if (window.innerWidth <= 760) setCamCollapsed(true);
        else setCamCollapsed(false);
        scheduleNextTrack();
    } catch (err) {
        const cancelled = cam.cancel || (err && err.message === 'cancelled');
        cam.starting = false;
        cam.running = false;
        cleanupCamera();
        setCameraUI('off');
        updateCameraSwitch(false);
        if (cancelled) {
            if (cam.card) cam.card.classList.add('hidden');
            setInputMode('pointer');
            return;
        }
        handleCamFailure(err);
    }
}

function handleCamFailure(err) {
    setInputMode('pointer');
    setCamTitle('Camera chưa bật');
    setCamCollapsed(false);
    if (cam.card) {
        cam.card.classList.remove('hidden');
        cam.card.setAttribute('data-state', 'error');
    }
    const name = err && err.name;
    let msg = 'Tiếc quá, mình không bật được camera.';
    if (name === 'NotSupportedError') {
        msg = 'Trình duyệt này chưa hỗ trợ camera.';
    } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        msg = 'Bạn chưa cho phép mình dùng camera.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
        msg = 'Máy này không tìm thấy camera.';
    } else if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
        msg = 'Camera đang bị ứng dụng khác dùng mất rồi.';
    } else if (err && (err.message === 'script-load' || err.message === 'hands-missing')) {
        msg = 'Mình chưa tải được bộ nhận diện bàn tay.';
    }
    const next = 'Bạn vẫn chơi tiếp bình thường nhé, hoặc bấm "Thử lại camera" sau.';
    setCamStatus(msg);
    if (cam.idle) {
        cam.idle.textContent = msg;
        cam.idle.classList.remove('hidden');
    }
    setElHidden('camStop', true);
    setElHidden('camRetry', false);
    if (cam.ctx && cam.canvas) cam.ctx.clearRect(0, 0, cam.canvas.width, cam.canvas.height);
    showHint(msg + ' ' + next, 6500);
    const retry = $('camRetry');
    if (retry) {
        try { retry.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
}

function cleanupCamera() {
    if (cam.timerId) {
        clearTimeout(cam.timerId);
        cam.timerId = 0;
    }
    if (cam.hands) {
        try { cam.hands.close(); } catch (e) { /* ignore */ }
        cam.hands = null;
    }
    if (cam.stream) {
        cam.stream.getTracks().forEach((t) => t.stop());
        cam.stream = null;
    }
    if (cam.video) cam.video.srcObject = null;
    cam.sending = false;
    cam.lastSend = 0;
    cam.running = false;
    cam.starting = false;
    gesture.candidate = 'NONE';
    gesture.held = false;
    gesture.pinch.active = false;
}

function stopCamera() {
    cam.cancel = true;
    const wasOn = cam.running || cam.starting;
    cleanupCamera();
    setCameraUI('off');
    updateCameraSwitch(false);
    setCamCollapsed(false);
    if (cam.card) {
        cam.card.classList.add('hidden');
        cam.card.setAttribute('data-state', 'idle');
    }
    setCamTitle('Camera đang bật');
    setElHidden('camStop', false);
    setElHidden('camGuide', false);
    setElHidden('camRetry', true);
    if (cam.idle) cam.idle.classList.add('hidden');
    if (cam.ctx && cam.canvas) cam.ctx.clearRect(0, 0, cam.canvas.width, cam.canvas.height);
    setInputMode('pointer');
    if (wasOn) showHint('Camera đã tắt. ' + pointerHintText(), 5200);
}

function toggleCamera() {
    if (cam.running || cam.starting) stopCamera();
    else startCamera();
}

function scheduleNextTrack() {
    if (!cam.running) return;
    const interval = Math.round(1000 / (preset.trackHz || 15));
    cam.timerId = setTimeout(runTrackStep, interval);
}

function runTrackStep() {
    if (!cam.running) return;
    if (document.hidden || cam.sending || !cam.video || cam.video.readyState < 2) {
        scheduleNextTrack();
        return;
    }
    cam.sending = true;
    cam.aiCtx.drawImage(cam.video, 0, 0, cam.aiCanvas.width, cam.aiCanvas.height);
    cam.hands.send({ image: cam.aiCanvas })
        .catch(() => {})
        .finally(() => {
            cam.sending = false;
            scheduleNextTrack();
        });
}

function onHandResults(results) {
    if (!cam.running) return;
    const hands = results.multiHandLandmarks || [];
    drawPreview(hands);
    recognizeGestures(hands);
}

function drawPreview(hands) {
    const cv = cam.canvas;
    const cctx = cam.ctx;
    if (!cv || !cctx || (cam.card && cam.card.classList.contains('collapsed'))) return;
    const vw = 240;
    const vh = 180;
    if (cv.width !== vw || cv.height !== vh) {
        cv.width = vw;
        cv.height = vh;
    }
    cctx.drawImage(cam.video, 0, 0, vw, vh);
    if (!hands.length) return;
    const chains = [
        [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12],
        [0, 13, 14, 15, 16], [0, 17, 18, 19, 20]
    ];
    cctx.strokeStyle = 'rgba(255,217,119,0.85)';
    cctx.lineWidth = 2;
    cctx.fillStyle = '#ffe9a8';
    for (const lm of hands) {
        for (const chain of chains) {
            cctx.beginPath();
            for (let i = 0; i < chain.length; i++) {
                const p = lm[chain[i]];
                const x = p.x * vw;
                const y = p.y * vh;
                if (i === 0) cctx.moveTo(x, y); else cctx.lineTo(x, y);
            }
            cctx.stroke();
        }
        for (let i = 0; i < lm.length; i += 2) {
            const p = lm[i];
            cctx.beginPath();
            cctx.arc(p.x * vw, p.y * vh, 2.4, 0, Math.PI * 2);
            cctx.fill();
        }
    }
}

function handMetrics(lm) {
    const wrist = lm[0];
    const palm = Math.max(0.001, dist2(wrist, lm[9]));
    const pinch = dist2(lm[4], lm[8]) / palm;
    const tips = [8, 12, 16, 20];
    const pips = [6, 10, 14, 18];
    let extended = 0;
    for (let i = 0; i < 4; i++) {
        if (dist2(lm[tips[i]], wrist) > dist2(lm[pips[i]], wrist) * 1.1) extended++;
    }
    return { palm, pinch, extended };
}

function isHeartShape(hands) {
    if (hands.length < 2) return false;
    const a = hands[0];
    const b = hands[1];
    const palmA = Math.max(0.001, dist2(a[0], a[9]));
    const palmB = Math.max(0.001, dist2(b[0], b[9]));
    const palm = (palmA + palmB) / 2;
    const indexGap = dist2(a[8], b[8]) / palm;
    const thumbGap = dist2(a[4], b[4]) / palm;
    const separation = Math.abs(a[9].x - b[9].x) / palm;
    const heightGap = Math.abs(a[9].y - b[9].y) / palm;
    return indexGap < 1.3 && thumbGap < 1.7 && separation > 0.45 && heightGap < 2.2;
}

function recognizeGestures(hands) {
    if (!cam.running) return;
    const now = performance.now();

    if (!hands.length) {
        gesture.candidate = 'NONE';
        gesture.held = false;
        gesture.pinch.active = false;
        setCamStatus('Chưa thấy tay');
        return;
    }

    let candidate = 'NONE';
    if (hands.length >= 2 && isHeartShape(hands)) {
        candidate = 'HEART';
    } else {
        const m = handMetrics(hands[0]);
        if (m.extended === 0 && m.pinch > 0.45) candidate = 'FIST';
        else if (m.extended >= 4 && m.pinch > 0.45) candidate = 'OPEN';
        else if (m.pinch < 0.36 && m.extended >= 1) candidate = 'PINCH';
    }

    if (candidate === 'NONE') setCamStatus('Đã nhận diện tay');
    else if (candidate === 'FIST') setCamStatus('Cử chỉ: nắm tay');
    else if (candidate === 'OPEN') setCamStatus('Cử chỉ: xòe tay');
    else if (candidate === 'PINCH') setCamStatus('Cử chỉ: chụm ngón');
    else if (candidate === 'HEART') setCamStatus('Cử chỉ: trái tim');

    if (candidate === 'PINCH') {
        const raw = dist2(hands[0][4], hands[0][8]);
        if (!gesture.pinch.active) {
            gesture.pinch.active = true;
            gesture.pinch.start = Math.max(raw, 0.01);
            gesture.pinch.zoom = view.targetZoom;
            gesture.pinch.since = now;
            gesture.pinch.fired = false;
        }
        const inPhotos = appState === 'EXPLODE' || appState === 'PHOTO';
        if (!inPhotos) {
            const ratio = gesture.pinch.start / Math.max(raw, 0.008);
            view.targetZoom = clamp(gesture.pinch.zoom * ratio, ZOOM_MIN, ZOOM_MAX);
        }
        gesture.candidate = 'PINCH';
        gesture.since = now;
        gesture.held = false;

        // In photo views, a held pinch works like a click:
        // EXPLODE opens the focused photo big, PHOTO closes it back to the gallery.
        if (inPhotos && !gesture.pinch.fired && now - gesture.pinch.since >= 240 && now - gesture.lastFire >= 900) {
            gesture.pinch.fired = true;
            gesture.lastFire = now;
            gesture.held = true;
            if (appState === 'EXPLODE') {
                let idx = pickPhoto2D(W / 2, H / 2);
                const active = (p) => userImageCount === 0 || (p && p.userSelected);
                if (idx < 0 || !active(photos[idx])) {
                    idx = active(photos[selectedIndex]) ? selectedIndex : photos.findIndex(active);
                }
                selectedIndex = idx >= 0 ? idx : 0;
                setSceneState('PHOTO', 'gesture');
                showHint('🤏 Mở ảnh lớn rồi. Chạm lần nữa hoặc chụm ngón để quay lại thư viện nhé.', 4500);
            } else {
                setSceneState('EXPLODE', 'gesture');
                showHint('🤏 Quay lại thư viện ảnh rồi. Chụm ngón để chọn ảnh nhé.', 4500);
            }
            return;
        }
        return;
    }
    gesture.pinch.active = false;

    if (candidate !== gesture.candidate) {
        gesture.candidate = candidate;
        gesture.since = now;
        gesture.held = false;
        return;
    }
    if (candidate === 'NONE' || gesture.held) return;
    if (now - gesture.since < 280) return;
    if (now - gesture.lastFire < 900) return;

    if (candidate === 'FIST') {
        gesture.held = true;
        gesture.lastFire = now;
        setSceneState('TREE', 'gesture');
        showHint('✊ Về cây thông rồi. Xòe tay để mở thư viện ảnh nhé.', 4500);
    } else if (candidate === 'OPEN') {
        gesture.held = true;
        gesture.lastFire = now;
        setSceneState('EXPLODE', 'gesture');
        showHint('🖐️ Thư viện ảnh đây. Chụm ngón để chọn ảnh, nắm tay để về cây thông nhé.', 4800);
    } else if (candidate === 'HEART') {
        gesture.held = true;
        gesture.lastFire = now;
        setSceneState('HEART', 'gesture');
        showHint('🫶 Một trái tim gửi bạn. Nắm tay để về cây thông nhé.', 4500);
    }
}

/* ---------------- UI manager ---------------- */

let guideReturnFocus = null;

function openSettings() {
    const el = $('settings');
    if (el) el.classList.remove('hidden');
    const btn = $('btnSettings');
    if (btn) btn.setAttribute('aria-expanded', 'true');
}

function closeSettings() {
    const el = $('settings');
    if (el) el.classList.add('hidden');
    const btn = $('btnSettings');
    if (btn) btn.setAttribute('aria-expanded', 'false');
}

function openGuide() {
    const el = $('guide');
    if (!el) return;
    guideReturnFocus = document.activeElement;
    el.classList.remove('hidden');
    const ok = $('guideOk');
    if (ok) {
        try { ok.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
}

function closeGuide() {
    const el = $('guide');
    if (!el || el.classList.contains('hidden')) return;
    el.classList.add('hidden');
    if (guideReturnFocus && typeof guideReturnFocus.focus === 'function') {
        try { guideReturnFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    guideReturnFocus = null;
}

function syncSoundSwitch() {
    const sw = $('setSound');
    if (!sw) return;
    sw.classList.toggle('on', SETTINGS.sound);
    sw.setAttribute('aria-checked', SETTINGS.sound ? 'true' : 'false');
}

function toggleSound() {
    SETTINGS.sound = !SETTINGS.sound;
    store.set('noel.sound', SETTINGS.sound ? '1' : '0');
    audio.toggle(SETTINGS.sound);
    syncSoundSwitch();
    showHint(SETTINGS.sound ? '🔊 Đã bật âm thanh' : '🔇 Đã tắt âm thanh', 3000);
}

function syncFullscreenBtn() {
    const btn = $('setFullscreen');
    if (!btn) return;
    const active = !!document.fullscreenElement;
    btn.textContent = active ? 'Tắt' : 'Bật';
    btn.setAttribute('aria-label', active ? 'Tắt toàn màn hình' : 'Bật toàn màn hình');
}

function toggleFullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) req.call(el).catch(() => showHint('Trình duyệt không cho bật toàn màn hình. Bạn thử phím F11 nhé.', 4800));
    } else {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) exit.call(document);
    }
}

function toggleCamCollapse() {
    if (!cam.card) return;
    setCamCollapsed(!cam.card.classList.contains('collapsed'));
}

function startExperience(camMode) {
    if (appStarted) return;
    appStarted = true;

    const intro = $('intro');
    if (intro) {
        intro.classList.add('leaving');
        intro.setAttribute('aria-hidden', 'true');
        intro.querySelectorAll('button').forEach((btn) => {
            btn.disabled = true;
            btn.tabIndex = -1;
        });
        setTimeout(() => {
            intro.classList.add('hidden');
            intro.classList.remove('leaving');
        }, 700);
    }

    const actions = $('top-actions');
    if (actions) actions.classList.remove('hidden');

    preset = resolvePreset();
    if (!initScene()) {
        showHint('Không khởi tạo được cảnh Noel. Bạn tải lại trang giúp mình nhé.', 6500);
        return;
    }

    if (!rafId) {
        lastT = performance.now();
        rafId = requestAnimationFrame(updateAndRender);
    }

    if (SETTINGS.sound) audio.start();
    syncSoundSwitch();
    syncFullscreenBtn();
    updateImageCount();
    updateSceneA11y();
    setInputMode('pointer');

    if (camMode) startCamera();

    // Hiện hướng dẫn sau khi người dùng đã chọn cách trải nghiệm.
    setTimeout(openGuide, 350);
}

function initApp() {
    initCameraRefs();
    syncSoundSwitch();
    syncFullscreenBtn();

    const on = (id, evt, fn) => {
        const el = $(id);
        if (el) el.addEventListener(evt, fn);
    };

    on('btnStartCam', 'click', () => startExperience(true));
    on('btnStartNoCam', 'click', () => startExperience(false));

    on('btnSettings', 'click', () => {
        const panel = $('settings');
        if (!panel) return;
        const hidden = panel.classList.contains('hidden');
        if (hidden) openSettings();
        else closeSettings();
    });
    on('closeSettings', 'click', closeSettings);

    on('btnCamera', 'click', toggleCamera);
    on('setCamera', 'click', toggleCamera);
    on('camCollapse', 'click', toggleCamCollapse);
    on('camGuide', 'click', openGuide);
    on('camStop', 'click', stopCamera);
    on('camRetry', 'click', startCamera);

    on('setSound', 'click', toggleSound);
    on('setFullscreen', 'click', toggleFullscreen);
    document.addEventListener('fullscreenchange', syncFullscreenBtn);

    on('btnPickImages', 'click', () => {
        const inp = $('imageInput');
        if (inp) inp.click();
    });
    on('imageInput', 'change', (e) => {
        handleImageFiles(e.target.files);
        e.target.value = '';
    });

    on('btnGuide', 'click', openGuide);
    on('closeGuide', 'click', closeGuide);
    on('guideOk', 'click', closeGuide);
    on('guide', 'click', (e) => {
        if (e.target === e.currentTarget) closeGuide();
    });

    window.addEventListener('pagehide', cleanupAll);
    window.addEventListener('beforeunload', cleanupAll);

}

function cleanupAll() {
    cleanupCamera();
    if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
    }
    try { audio.stop(); } catch (e) { /* ignore */ }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
