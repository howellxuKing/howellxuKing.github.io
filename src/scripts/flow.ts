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
  float w = max(0.7, uWidth * mix(1.0, 0.22, t));
  float core = exp(-(side * side) / (w * w));
  float sheath = exp(-(side * side) / (w * w * 22.0)) * 0.42;
  float body = (core + sheath) * exp(-t * 1.45) * smoothstep(1.02, 0.88, t);
  float head = exp(-dot(rel, rel) / (max(uWidth, 1.1) * max(uWidth, 1.1) * 9.0));
  float I = (body + head * 1.7) * uBright;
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

type Meteor = {
	x: number;
	y: number;
	tx: number;
	ty: number;
	age: number;
	life: number;
	len: number;
	width: number;
	bright: number;
	curve: number;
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

function spawn(now: number) {
	const cap = mobile() ? 4 : 8;
	if (meteors.length >= cap || now < nextSpawn) return;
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
	const dist = Math.hypot(tx - x, ty - y) || 1;
	const fast = Math.random() < 0.18;
	const speed = (mobile() ? 210 : 260) * (fast ? 1.35 + Math.random() * 0.7 : 0.42 + Math.random() * 0.55);
	const span = mobile() ? 90 : 150;
	meteors.push({
		x,
		y,
		tx,
		ty,
		age: 0,
		life: dist / speed,
		len: span * (0.55 + Math.random() * (fast ? 0.7 : 1.15)),
		width: 0.85 + Math.random() * (fast ? 0.55 : 0.9),
		bright: fast ? 0.85 + Math.random() * 0.35 : 0.38 + Math.random() * 0.4,
		curve: (Math.random() - 0.5) * (mobile() ? 28 : 56),
	});
	const wait = (mobile() ? 900 : 520) + Math.random() * (mobile() ? 1400 : 1100);
	nextSpawn = now + (Math.random() < 0.16 ? wait * 0.45 : wait);
}

function drawStreak(head: { x: number; y: number }, tail: { x: number; y: number }, width: number, bright: number) {
	const pad = Math.max(36, width * 16);
	const x0 = Math.min(head.x, tail.x) - pad;
	const y0 = Math.min(head.y, tail.y) - pad;
	const x1 = Math.max(head.x, tail.x) + pad;
	const y1 = Math.max(head.y, tail.y) + pad;
	gl.uniform4f(gl.getUniformLocation(streakProg, 'uBox'), x0, y0, x1 - x0, y1 - y0);
	gl.uniform2f(gl.getUniformLocation(streakProg, 'uHead'), head.x, head.y);
	gl.uniform2f(gl.getUniformLocation(streakProg, 'uTail'), tail.x, tail.y);
	gl.uniform1f(gl.getUniformLocation(streakProg, 'uWidth'), width);
	gl.uniform1f(gl.getUniformLocation(streakProg, 'uBright'), bright);
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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

	const ui = reduced
		? []
		: [...document.querySelectorAll<HTMLElement>('.mod, .tile, .topbar, .hero-copy, .cta, .cta-ghost')].map(
				(el) => el.getBoundingClientRect(),
			);
	if (!reduced) {
		gl.useProgram(streakProg);
		gl.uniform2f(gl.getUniformLocation(streakProg, 'uRes'), w, h);
		for (const meteor of meteors) {
			const u = meteor.age / meteor.life;
			const ease = u * u * (3 - 2 * u);
			const dx = meteor.tx - meteor.x;
			const dy = meteor.ty - meteor.y;
			const len = Math.hypot(dx, dy) || 1;
			const nx = -dy / len;
			const ny = dx / len;
			const bow = Math.sin(Math.PI * ease) * meteor.curve;
			const hx = meteor.x + dx * ease + nx * bow;
			const hy = meteor.y + dy * ease + ny * bow;
			const back = meteor.len / len;
			const tx = hx - dx * back;
			const ty = hy - dy * back;
			const fade = smooth(u);
			let cover = 1;
			for (const t of [0, 0.4, 0.85]) {
				const sx = hx + (tx - hx) * t;
				const sy = hy + (ty - hy) * t;
				if (ui.some((box) => sx >= box.left && sx <= box.right && sy >= box.top && sy <= box.bottom)) {
					cover *= 0.28;
				}
			}
			drawStreak({ x: hx, y: hy }, { x: tx, y: ty }, meteor.width, meteor.bright * fade * cover);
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

function smooth(u: number) {
	const enter = Math.sin(Math.min(1, u / 0.12) * Math.PI * 0.5);
	return enter * (1 - u * u * u);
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
		for (let i = 0; i < (mobile() ? 3 : 6); i += 1) {
			nextSpawn = 0;
			spawn(now);
			const born = meteors[meteors.length - 1];
			if (born) born.age = born.life * (0.35 + Math.random() * 0.4);
		}
		nextSpawn = now + 600;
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
