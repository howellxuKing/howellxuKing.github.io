const canvas = document.querySelector<HTMLCanvasElement>('#flow');
if (!canvas) throw new Error('flow canvas missing');

type GL = WebGL2RenderingContext;
const gl = canvas.getContext('webgl2', {
	alpha: true,
	premultipliedAlpha: true,
	preserveDrawingBuffer: true,
	antialias: false,
	depth: false,
	stencil: false,
	powerPreference: 'low-power',
}) as GL | null;
if (!gl) throw new Error('webgl2 missing');

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function compile(type: number, source: string) {
	const shader = gl.createShader(type);
	if (!shader) throw new Error('shader');
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		throw new Error(gl.getShaderInfoLog(shader) || 'shader');
	}
	return shader;
}

function program(vs: string, fs: string) {
	const p = gl.createProgram();
	if (!p) throw new Error('program');
	gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
	gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
	gl.linkProgram(p);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
		throw new Error(gl.getProgramInfoLog(p) || 'link');
	}
	return p;
}

const quadVs = `#version 300 es
layout(location=0) in vec2 a;
uniform vec4 uBox;
uniform vec2 uRes;
out vec2 vPx;
void main() {
  vec2 px = uBox.xy + a * uBox.zw;
  vPx = px;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const streakFs = `#version 300 es
precision highp float;
in vec2 vPx;
uniform vec2 uHead;
uniform vec2 uTail;
uniform float uWidth;
uniform float uBright;
uniform float uTailBright;
uniform float uSpark;
uniform vec4 uMask[6];
uniform int uMaskN;
out vec4 o;
void main() {
  vec2 axis = uHead - uTail;
  float len = max(length(axis), 0.001);
  vec2 dir = axis / len;
  vec2 n = vec2(-dir.y, dir.x);
  vec2 rel = vPx - uHead;
  float along = dot(rel, -dir);
  float side = dot(rel, n);
  float t = clamp(along / len, 0.0, 1.0);
  float w = max(0.9, uWidth * mix(1.0, 0.34, t));
  float core = exp(-(side * side) / (w * w));
  float sheath = exp(-(side * side) / (w * w * 14.0)) * 0.5;
  float body = (core + sheath) * smoothstep(1.04, 0.86, t);
  float head = exp(-dot(rel, rel) / (max(uWidth, 1.05) * max(uWidth, 1.05) * 4.8)) * uSpark;
  float amp = mix(uBright, uTailBright, t);
  float I = body * amp + head * amp * 1.05;
  float shade = 1.0;
  for (int i = 0; i < 6; i++) {
    if (i >= uMaskN) break;
    vec2 c = (uMask[i].xy + uMask[i].zw) * 0.5;
    vec2 e = max((uMask[i].zw - uMask[i].xy) * 0.5, vec2(1.0));
    vec2 q = abs(vPx - c) / e;
    float hit = 1.0 - smoothstep(0.72, 1.06, max(q.x, q.y));
    shade = min(shade, mix(1.0, 0.04, hit));
  }
  I *= shade;
  vec3 hot = vec3(1.0, 0.86, 0.78);
  vec3 red = vec3(1.0, 0.09, 0.025);
  vec3 col = mix(red, hot, clamp(head * 1.5, 0.0, 1.0)) * I;
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  o = vec4(min(col, vec3(a)), a);
}`;

const glowFs = `#version 300 es
precision highp float;
in vec2 vPx;
uniform vec2 uCore;
uniform float uRadius;
uniform float uTime;
out vec4 o;
void main() {
  float d = distance(vPx, uCore);
  float pulse = 0.82 + 0.18 * sin(uTime * 1.15);
  float halo = exp(-pow(d / (uRadius * 1.55), 2.0));
  float tight = exp(-pow(d / (uRadius * 0.42), 2.0));
  vec3 col = vec3(0.95, 0.08, 0.02) * halo * 0.7 * pulse
    + vec3(1.0, 0.45, 0.24) * tight * 0.55 * pulse;
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  o = vec4(min(col, vec3(a)), a);
}`;

const passVs = `#version 300 es
layout(location=0) in vec2 a;
out vec2 vUv;
void main() {
  vUv = a;
  gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0);
}`;

const extractFs = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 o;
void main() {
  vec4 c = texture(uTex, vUv);
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(0.05, 0.42, l);
  vec3 b = c.rgb * k;
  float a = clamp(max(b.r, max(b.g, b.b)), 0.0, 1.0);
  o = vec4(b, a);
}`;

const blurFs = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 o;
void main() {
  vec2 t = uDir;
  vec3 c = texture(uTex, vUv).rgb * 0.227;
  c += texture(uTex, vUv + t * 1.4).rgb * 0.194;
  c += texture(uTex, vUv - t * 1.4).rgb * 0.194;
  c += texture(uTex, vUv + t * 3.2).rgb * 0.122;
  c += texture(uTex, vUv - t * 3.2).rgb * 0.122;
  c += texture(uTex, vUv + t * 5.4).rgb * 0.071;
  c += texture(uTex, vUv - t * 5.4).rgb * 0.071;
  float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
  o = vec4(c, a);
}`;

const compositeFs = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uCore;
uniform vec2 uRes;
out vec4 o;
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 col = scene + bloom * 1.8;
  vec2 d = (px - uCore) / uRes;
  float fromTop = px.y / uRes.y;
  float belowNav = smoothstep(0.055, 0.12, fromTop);
  float titleBand = smoothstep(0.1, 0.16, fromTop) * (1.0 - smoothstep(0.28, 0.36, fromTop));
  float mid = abs(px.x / uRes.x - 0.5);
  float title = titleBand * smoothstep(0.42, 0.18, mid);
  col *= belowNav * (1.0 - title * 0.82);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  o = vec4(min(col, vec3(1.0)) * a, a);
}`;

const streakProg = program(quadVs, streakFs);
const glowProg = program(quadVs, glowFs);
const extractProg = program(passVs, extractFs);
const blurProg = program(passVs, blurFs);
const compositeProg = program(passVs, compositeFs);

const quad = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, quad);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);

function target(w: number, h: number) {
	const tex = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	const fb = gl.createFramebuffer();
	gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
	gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
	return { tex, fb, w, h };
}

let scene = target(4, 4);
let bright = target(2, 2);
let blurA = target(2, 2);
let blurB = target(2, 2);
let dpr = 1;

function resizeTargets(w: number, h: number) {
	const mobile = window.innerWidth < 760;
	dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.35);
	const rw = Math.max(2, Math.floor(w * dpr));
	const rh = Math.max(2, Math.floor(h * dpr));
	canvas.width = rw;
	canvas.height = rh;
	canvas.style.width = `${w}px`;
	canvas.style.height = `${h}px`;
	scene = target(rw, rh);
	const bw = Math.max(2, Math.floor(rw / 4));
	const bh = Math.max(2, Math.floor(rh / 4));
	bright = target(bw, bh);
	blurA = target(bw, bh);
	blurB = target(bw, bh);
}

type Pt = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };
type Kind = 'gutter' | 'top' | 'bottom';
type Side = 'left' | 'right';
type Meteor = {
	pts: Pt[];
	lengths: number[];
	total: number;
	age: number;
	life: number;
	len: number;
	width: number;
	bright: number;
	lane: 'gutter' | 'corner' | 'free';
};

const meteors: Meteor[] = [];
let nextSpawn = 0;

function mobile() {
	return window.innerWidth < 760;
}

function readCore() {
	const el = document.querySelector<HTMLElement>('[data-core]');
	if (!el) {
		return {
			x: window.innerWidth / 2,
			y: window.innerHeight * 0.48,
			r: 48,
		};
	}
	const box = el.getBoundingClientRect();
	return {
		x: box.left + box.width / 2,
		y: box.top + box.height / 2,
		r: Math.max(28, Math.min(box.width, box.height) * 0.42),
	};
}

function desktop() {
	return window.innerWidth > 980;
}

function trace(pts: Pt[]) {
	const lengths: number[] = [];
	let total = 0;
	for (let i = 1; i < pts.length; i += 1) {
		const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
		lengths.push(d);
		total += d;
	}
	return { pts, lengths, total };
}

function pointAt(meteor: Meteor, dist: number): Pt {
	let d = Math.max(0, Math.min(meteor.total, dist));
	for (let i = 0; i < meteor.lengths.length; i += 1) {
		const seg = meteor.lengths[i];
		if (d <= seg || i === meteor.lengths.length - 1) {
			const t = seg === 0 ? 0 : d / seg;
			const a = meteor.pts[i];
			const b = meteor.pts[i + 1];
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		}
		d -= seg;
	}
	return meteor.pts[meteor.pts.length - 1];
}

function corridor(kind: Kind, side: Side, jitter: number) {
	if (!desktop()) return null;
	const coreEl = document.querySelector<HTMLElement>('[data-core]');
	if (!coreEl) return null;
	const box = coreEl.getBoundingClientRect();
	if (box.width < 20) return null;
	const mods = [...document.querySelectorAll<HTMLElement>('.constellation .mod')].map((el) => el.getBoundingClientRect());
	const sideMods = mods.filter((b) => (side === 'left' ? b.right < box.left + 4 : b.left > box.right - 4));
	if (sideMods.length < 2) return null;
	const sorted = [...sideMods].sort((a, b) => a.top - b.top);
	const coreY = box.top + box.height / 2;
	let gapY = (sorted[0].bottom + sorted[1].top) / 2;
	let best = Infinity;
	for (let i = 0; i < sorted.length - 1; i += 1) {
		const open = sorted[i + 1].top - sorted[i].bottom;
		if (open < 8) continue;
		const y = (sorted[i].bottom + sorted[i + 1].top) / 2;
		const dist = Math.abs(y - coreY);
		if (dist < best) {
			best = dist;
			gapY = y;
		}
	}
	const gapOpen =
		sorted.reduce((best, _, i) => {
			if (i === 0) return best;
			const open = sorted[i].top - sorted[i - 1].bottom;
			const y = (sorted[i - 1].bottom + sorted[i].top) / 2;
			return Math.abs(y - gapY) < 1 ? open : best;
		}, 28) || 28;
	gapY += Math.max(-gapOpen * 0.22, Math.min(gapOpen * 0.22, jitter));
	const outer = side === 'left' ? Math.min(...sideMods.map((b) => b.left)) : Math.max(...sideMods.map((b) => b.right));
	const topY = Math.min(...sideMods.map((b) => b.top));
	const botY = Math.max(...sideMods.map((b) => b.bottom));
	const w = window.innerWidth;
	const h = window.innerHeight;
	const marginX = side === 'left' ? Math.min(outer - 18, 42) : Math.max(outer + 18, w - 42);
	const tx = side === 'left' ? box.left - 1 : box.right + 1;
	const tip = { x: tx, y: gapY };
	if (kind === 'gutter') {
		const startX = side === 'left' ? -56 : w + 56;
		return trace([{ x: startX, y: gapY }, tip]);
	}
	if (kind === 'top') {
		const yAbove = Math.max(92, topY - 36);
		const startX = side === 'left' ? -40 : w + 40;
		return trace([
			{ x: startX, y: -32 },
			{ x: marginX, y: yAbove },
			{ x: marginX, y: gapY },
			tip,
		]);
	}
	const yBelow = Math.min(h - 16, botY + Math.max(36, (h - botY) * 0.45));
	const startX = side === 'left' ? w * (0.05 + Math.random() * 0.22) : w * (0.73 + Math.random() * 0.22);
	return trace([
		{ x: startX, y: h + 32 },
		{ x: marginX, y: yBelow },
		{ x: marginX, y: gapY },
		tip,
	]);
}

function pushMeteor(
	pts: Pt[],
	speed: number,
	len: number,
	width: number,
	bright: number,
	ageU: number,
	lane: Meteor['lane'],
) {
	const path = trace(pts);
	if (path.total < 40) return false;
	const life = path.total / speed;
	meteors.push({
		...path,
		age: life * ageU,
		life,
		len,
		width,
		bright,
		lane,
	});
	return true;
}

function launch(kind: Kind, side: Side, ageU: number) {
	const built = corridor(kind, side, (Math.random() - 0.5) * 16);
	if (!built) return false;
	const fast = Math.random() < 0.22;
	const speed = (fast ? 420 : 240) * (0.88 + Math.random() * 0.26);
	const len = (fast ? 170 : 260) * (0.82 + Math.random() * 0.42);
	const width = (fast ? 1.05 : 1.25) + Math.random() * (fast ? 0.4 : 0.6);
	const bright = (fast ? 1.28 : 1.08) + Math.random() * 0.28;
	return pushMeteor(built.pts, speed, len, width, bright, ageU, kind === 'gutter' ? 'gutter' : 'corner');
}

function spawnFree(ageU: number) {
	const core = readCore();
	const w = window.innerWidth;
	const h = window.innerHeight;
	const edge = Math.random();
	let x = 0;
	let y = 0;
	const pad = 36;
	if (edge < 0.4) {
		x = -pad;
		y = h * (0.3 + Math.random() * 0.5);
	} else if (edge < 0.8) {
		x = w + pad;
		y = h * (0.3 + Math.random() * 0.5);
	} else if (edge < 0.92) {
		x = Math.random() < 0.5 ? Math.random() * w * 0.22 : w * 0.78 + Math.random() * w * 0.22;
		y = -pad;
	} else {
		x = Math.random() < 0.5 ? Math.random() * w * 0.22 : w * 0.78 + Math.random() * w * 0.22;
		y = h + pad;
	}
	const jitter = core.r * (0.04 + Math.random() * 0.22);
	const ang = Math.random() * Math.PI * 2;
	const tx = core.x + Math.cos(ang) * jitter;
	const ty = core.y + Math.sin(ang) * jitter;
	const dx = tx - x;
	const dy = ty - y;
	const dist = Math.hypot(dx, dy) || 1;
	const nx = -dy / dist;
	const ny = dx / dist;
	const curve = (Math.random() - 0.5) * (mobile() ? 28 : 40);
	const fast = Math.random() < 0.18;
	const speed = (mobile() ? 220 : 280) * (fast ? 1.35 + Math.random() * 0.55 : 0.7 + Math.random() * 0.4);
	const len = (mobile() ? 140 : 200) * (0.7 + Math.random() * (fast ? 0.4 : 0.7));
	const width = 1.05 + Math.random() * (fast ? 0.45 : 0.8);
	const bright = (fast ? 1.05 : 0.78) + Math.random() * 0.35;
	return pushMeteor(
		[
			{ x, y },
			{ x: (x + tx) / 2 + nx * curve, y: (y + ty) / 2 + ny * curve },
			{ x: tx, y: ty },
		],
		speed,
		len,
		width,
		bright,
		ageU,
		'free',
	);
}

function pickSide(): Side {
	const left = meteors.filter((m) => m.lane !== 'free' && m.pts[0].x < window.innerWidth / 2).length;
	const right = meteors.filter((m) => m.lane !== 'free' && m.pts[0].x >= window.innerWidth / 2).length;
	if (left === right) return Math.random() < 0.5 ? 'left' : 'right';
	return left < right ? 'left' : 'right';
}

function spawn(now: number) {
	const desk = desktop();
	const cap = desk ? 5 : 4;
	if (meteors.length >= cap) return;
	const hasLanes = !!document.querySelector('.constellation .mod');
	const gutters = meteors.filter((m) => m.lane === 'gutter').length;
	const force = desk && hasLanes && gutters < 2;
	if (!force && now < nextSpawn) return;
	if (desk && hasLanes) {
		const corners = meteors.filter((m) => m.lane === 'corner').length;
		const roll = Math.random();
		const kind: Kind = !force && corners < 1 && roll > 0.68 ? (roll > 0.84 ? 'top' : 'bottom') : 'gutter';
		if (launch(kind, pickSide(), 0)) {
			nextSpawn = now + 280 + Math.random() * 380;
			return;
		}
	}
	spawnFree(0);
	nextSpawn = now + (desk ? 420 : 460) + Math.random() * (desk ? 500 : 620);
}

let maskCache: Box[] = [];
let maskAt = 0;
function textMasks() {
	const now = performance.now();
	if (now - maskAt < 200 && maskCache.length) return maskCache;
	maskAt = now;
	maskCache = [
		...document.querySelectorAll<HTMLElement>(
			'.hero-copy, .topbar, .cta, .cta-ghost, .colophon, h1, h2, h3, p, li, .domain, .pill',
		),
	]
		.map((el) => {
			const b = el.getBoundingClientRect();
			return { left: b.left - 8, top: b.top - 6, right: b.right + 8, bottom: b.bottom + 6 };
		})
		.filter((b) => b.right - b.left > 2 && b.bottom - b.top > 2);
	return maskCache;
}

function drawStreak(
	head: Pt,
	tail: Pt,
	width: number,
	bright: number,
	tailBright: number,
	spark: number,
	masks: Box[],
) {
	const pad = Math.max(40, width * 18);
	const x0 = Math.min(head.x, tail.x) - pad;
	const y0 = Math.min(head.y, tail.y) - pad;
	const x1 = Math.max(head.x, tail.x) + pad;
	const y1 = Math.max(head.y, tail.y) + pad;
	gl.uniform4f(gl.getUniformLocation(streakProg, 'uBox'), x0, y0, x1 - x0, y1 - y0);
	gl.uniform2f(gl.getUniformLocation(streakProg, 'uHead'), head.x, head.y);
	gl.uniform2f(gl.getUniformLocation(streakProg, 'uTail'), tail.x, tail.y);
	gl.uniform1f(gl.getUniformLocation(streakProg, 'uWidth'), width);
	gl.uniform1f(gl.getUniformLocation(streakProg, 'uBright'), bright);
	gl.uniform1f(gl.getUniformLocation(streakProg, 'uTailBright'), tailBright);
	gl.uniform1f(gl.getUniformLocation(streakProg, 'uSpark'), spark);
	const near = masksNear(head, tail, masks);
	const n = Math.min(6, near.length);
	gl.uniform1i(gl.getUniformLocation(streakProg, 'uMaskN'), n);
	for (let i = 0; i < 6; i += 1) {
		const b = i < n ? near[i] : undefined;
		gl.uniform4f(
			gl.getUniformLocation(streakProg, `uMask[${i}]`),
			b ? b.left : 0,
			b ? b.top : 0,
			b ? b.right : 0,
			b ? b.bottom : 0,
		);
	}
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function masksNear(head: Pt, tail: Pt, all: Box[]) {
	const pad = 28;
	const left = Math.min(head.x, tail.x) - pad;
	const right = Math.max(head.x, tail.x) + pad;
	const top = Math.min(head.y, tail.y) - pad;
	const bottom = Math.max(head.y, tail.y) + pad;
	const hit = all.filter((b) => b.right > left && b.left < right && b.bottom > top && b.top < bottom);
	if (hit.length <= 6) return hit;
	const mx = (head.x + tail.x) / 2;
	const my = (head.y + tail.y) / 2;
	hit.sort((a, b) => {
		const acx = (a.left + a.right) / 2 - mx;
		const acy = (a.top + a.bottom) / 2 - my;
		const bcx = (b.left + b.right) / 2 - mx;
		const bcy = (b.top + b.bottom) / 2 - my;
		return acx * acx + acy * acy - (bcx * bcx + bcy * bcy);
	});
	return hit.slice(0, 6);
}

function bind(fb: WebGLFramebuffer | null, w: number, h: number) {
	gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
	gl.viewport(0, 0, w, h);
}

let last = performance.now();
function frame(now: number) {
	const dt = Math.min(0.05, (now - last) / 1000);
	last = now;
	const w = window.innerWidth;
	const h = window.innerHeight;
	const core = readCore();
	if (!reduced) spawn(now);

	for (let i = meteors.length - 1; i >= 0; i -= 1) {
		meteors[i].age += dt;
		if (meteors[i].age >= meteors[i].life) meteors.splice(i, 1);
	}

	const rw = scene.w;
	const rh = scene.h;
	bind(scene.fb, rw, rh);
	gl.clearColor(0, 0, 0, 0);
	gl.clear(gl.COLOR_BUFFER_BIT);
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.ONE, gl.ONE);

	gl.useProgram(glowProg);
	gl.bindBuffer(gl.ARRAY_BUFFER, quad);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.uniform2f(gl.getUniformLocation(glowProg, 'uRes'), w, h);
	gl.uniform4f(gl.getUniformLocation(glowProg, 'uBox'), 0, 0, w, h);
	gl.uniform2f(gl.getUniformLocation(glowProg, 'uCore'), core.x, core.y);
	gl.uniform1f(gl.getUniformLocation(glowProg, 'uRadius'), core.r);
	gl.uniform1f(gl.getUniformLocation(glowProg, 'uTime'), now / 1000);
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

	if (!reduced) {
		gl.useProgram(streakProg);
		gl.uniform2f(gl.getUniformLocation(streakProg, 'uRes'), w, h);
		const masks = textMasks();
		for (const meteor of meteors) {
			const u = meteor.age / meteor.life;
			const fade = lifeFade(u);
			const headDist = Math.min(meteor.total, u * meteor.total);
			const tailDist = Math.max(0, headDist - meteor.len);
			let acc = 0;
			for (let i = 0; i < meteor.lengths.length; i += 1) {
				const segStart = acc;
				const segEnd = acc + meteor.lengths[i];
				acc = segEnd;
				const a = Math.max(tailDist, segStart);
				const b = Math.min(headDist, segEnd);
				if (b - a < 0.8) continue;
				const headT = (headDist - b) / Math.max(meteor.len, 1);
				const tailT = (headDist - a) / Math.max(meteor.len, 1);
				const headB = meteor.bright * fade * Math.exp(-headT * 0.7);
				const tailB = meteor.bright * fade * Math.exp(-tailT * 0.7) * 0.7;
				drawStreak(pointAt(meteor, b), pointAt(meteor, a), meteor.width, headB, tailB, headT < 0.05 ? 1 : 0, masks);
			}
		}
	}

	blit(bright, scene.tex, extractProg, bright.w, bright.h);
	gl.useProgram(blurProg);
	passBlur(blurA, bright.tex, 1 / bright.w, 0);
	passBlur(blurB, blurA.tex, 0, 1 / bright.h);
	passBlur(blurA, blurB.tex, 0.65 / bright.w, 0.65 / bright.h);

	bind(null, rw, rh);
	gl.disable(gl.BLEND);
	gl.useProgram(compositeProg);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, scene.tex);
	gl.uniform1i(gl.getUniformLocation(compositeProg, 'uScene'), 0);
	gl.activeTexture(gl.TEXTURE1);
	gl.bindTexture(gl.TEXTURE_2D, blurA.tex);
	gl.uniform1i(gl.getUniformLocation(compositeProg, 'uBloom'), 1);
	gl.uniform2f(gl.getUniformLocation(compositeProg, 'uCore'), core.x, core.y);
	gl.uniform2f(gl.getUniformLocation(compositeProg, 'uRes'), w, h);
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

	if (!reduced && document.visibilityState === 'visible') requestAnimationFrame(frame);
}

function lifeFade(u: number) {
	const enter = Math.sin(Math.min(1, u / 0.05) * Math.PI * 0.5);
	const exit = Math.cos(Math.max(0, Math.min(1, (u - 0.93) / 0.07)) * Math.PI * 0.5);
	return enter * exit;
}

function blit(
	dest: { fb: WebGLFramebuffer | null; w: number; h: number },
	tex: WebGLTexture | null,
	prog: WebGLProgram,
	w: number,
	h: number,
) {
	bind(dest.fb, w, h);
	gl.disable(gl.BLEND);
	gl.useProgram(prog);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.uniform1i(gl.getUniformLocation(prog, 'uTex'), 0);
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function passBlur(
	dest: { fb: WebGLFramebuffer | null; w: number; h: number },
	tex: WebGLTexture | null,
	dx: number,
	dy: number,
) {
	bind(dest.fb, dest.w, dest.h);
	gl.useProgram(blurProg);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.uniform1i(gl.getUniformLocation(blurProg, 'uTex'), 0);
	gl.uniform2f(gl.getUniformLocation(blurProg, 'uDir'), dx, dy);
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function boot() {
	resizeTargets(window.innerWidth, window.innerHeight);
	gl.bindBuffer(gl.ARRAY_BUFFER, quad);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	if (!reduced) {
		const now = performance.now();
		if (desktop()) {
			const seeds: { kind: Kind; side: Side; u: number }[] = [
				{ kind: 'gutter', side: 'left', u: 0.22 },
				{ kind: 'gutter', side: 'right', u: 0.58 },
				{ kind: 'gutter', side: 'left', u: 0.74 },
				{ kind: 'bottom', side: 'right', u: 0.36 },
			];
			for (const seed of seeds) launch(seed.kind, seed.side, seed.u);
		} else {
			for (let i = 0; i < 3; i += 1) spawnFree(0.18 + Math.random() * 0.4);
		}
		nextSpawn = now + (desktop() ? 260 : 320);
	}
	if (reduced) frame(performance.now());
	else requestAnimationFrame(frame);
}

let resizeTimer = 0;
window.addEventListener('resize', () => {
	window.clearTimeout(resizeTimer);
	resizeTimer = window.setTimeout(() => {
		resizeTargets(window.innerWidth, window.innerHeight);
		if (reduced) frame(performance.now());
	}, 80);
});

boot();
