const canvas = document.querySelector<HTMLCanvasElement>('#flow');
if (!canvas) {
	throw new Error('flow canvas missing');
}
const ctx = canvas.getContext('2d');
if (!ctx) {
	throw new Error('flow context missing');
}
const context = ctx;

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const red = '225, 6, 0';

type Point = { x: number; y: number };
const packets = Array.from({ length: 48 }, () => ({
	angle: Math.random() * Math.PI * 2,
	offset: Math.random(),
	speed: 0.08 + Math.random() * 0.22,
}));

function resize() {
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	canvas.width = Math.floor(window.innerWidth * dpr);
	canvas.height = Math.floor(window.innerHeight * dpr);
	canvas.style.width = `${window.innerWidth}px`;
	canvas.style.height = `${window.innerHeight}px`;
	context.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function core(): Point {
	const el = document.querySelector<HTMLElement>('[data-core]');
	if (!el) return { x: window.innerWidth / 2, y: window.innerHeight * 0.46 };
	const box = el.getBoundingClientRect();
	return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function rays(): Point[] {
	const nodes = [...document.querySelectorAll<HTMLElement>('[data-ray]')];
	if (nodes.length) {
		return nodes.map((el) => {
			const box = el.getBoundingClientRect();
			return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
		});
	}
	const w = window.innerWidth;
	const h = window.innerHeight;
	return [
		{ x: w * 0.16, y: h * 0.3 },
		{ x: w * 0.84, y: h * 0.3 },
		{ x: w * 0.16, y: h * 0.72 },
		{ x: w * 0.84, y: h * 0.72 },
	];
}

function drawFloor(origin: Point, time: number) {
	const w = window.innerWidth;
	const h = window.innerHeight;
	const vanish = { x: origin.x, y: Math.min(origin.y + 8, h * 0.62) };
	const bottom = h + 20;
	context.save();
	context.strokeStyle = `rgba(${red}, 0.34)`;
	context.lineWidth = 1;
	context.setLineDash([7, 11]);
	context.lineDashOffset = -time * 220;

	for (let i = -14; i <= 14; i += 1) {
		const spread = i * Math.max(70, w * 0.055);
		context.beginPath();
		context.moveTo(vanish.x + spread, bottom);
		context.lineTo(vanish.x, vanish.y);
		context.stroke();
	}

	for (let i = 0; i < 18; i += 1) {
		const u = (((i / 18) - time * 0.35) % 1 + 1) % 1;
		const depth = u ** 1.7;
		const y = vanish.y + depth * (bottom - vanish.y);
		const half = 24 + depth * w * 0.72;
		context.beginPath();
		context.moveTo(vanish.x - half, y);
		context.lineTo(vanish.x + half, y);
		context.stroke();
	}
	context.restore();
}

function drawPackets(origin: Point, time: number) {
	const reach = Math.hypot(window.innerWidth, window.innerHeight) * 0.62;
	context.save();
	context.fillStyle = `rgba(${red}, 0.75)`;
	for (const packet of packets) {
		const travel = ((packet.offset - time * packet.speed) % 1 + 1) % 1;
		const radius = travel * reach;
		const x = origin.x + Math.cos(packet.angle) * radius;
		const y = origin.y + Math.sin(packet.angle) * radius * 0.62;
		context.globalAlpha = 0.15 + travel * 0.55;
		context.fillRect(x, y, 2, 7);
	}
	context.restore();
}

function drawBeams(origin: Point, points: Point[], time: number) {
	context.save();
	points.forEach((point, index) => {
		context.strokeStyle = `rgba(${red}, 0.45)`;
		context.lineWidth = 1.25;
		context.setLineDash([2, 7]);
		context.lineDashOffset = -time * 160 - index * 12;
		context.beginPath();
		context.moveTo(point.x, point.y);
		context.lineTo(origin.x, origin.y);
		context.stroke();

		const travel = ((time * 0.22 + index * 0.17) % 1 + 1) % 1;
		const x = point.x + (origin.x - point.x) * travel;
		const y = point.y + (origin.y - point.y) * travel;
		context.setLineDash([]);
		context.fillStyle = '#ff3b30';
		context.globalAlpha = 0.35 + (1 - travel) * 0.65;
		context.beginPath();
		context.arc(x, y, 2.4, 0, Math.PI * 2);
		context.fill();
		context.globalAlpha = 1;
	});
	context.restore();
}

let clock = 0;
function paint() {
	context.clearRect(0, 0, window.innerWidth, window.innerHeight);
	const origin = core();
	drawFloor(origin, reduced ? 0 : clock);
	drawPackets(origin, reduced ? 0.2 : clock);
	drawBeams(origin, rays(), reduced ? 0.4 : clock);
}

function loop(now: number) {
	clock = now / 1000;
	paint();
	if (!reduced) requestAnimationFrame(loop);
}

resize();
window.addEventListener('resize', () => {
	resize();
	if (reduced) paint();
});
if (reduced) paint();
else requestAnimationFrame(loop);
