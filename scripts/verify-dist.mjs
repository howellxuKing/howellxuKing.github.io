import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const expectedInstall =
	'24477c665ac81dfa952ca0e1c00a5aeb25a098e70468559b6ba1ddbd193a7494';

function fail(message) {
	console.error(message);
	process.exit(1);
}

function sha256(buffer) {
	return createHash('sha256').update(buffer).digest('hex');
}

const cname = readFileSync('dist/CNAME');
if (!cname.equals(Buffer.from('xwarp.cc'))) {
	fail(`dist/CNAME must be exactly xwarp.cc with no extra newline, got ${JSON.stringify(cname.toString())}`);
}

const install = readFileSync('dist/install.sh');
const installHash = sha256(install);
if (installHash !== expectedInstall) {
	fail(`dist/install.sh hash ${installHash} does not match the preserved script ${expectedInstall}`);
}
if (!install.equals(readFileSync('public/install.sh'))) {
	fail('dist/install.sh differs from public/install.sh');
}

for (const file of [
	'dist/index.html',
	'dist/404.html',
	'dist/projects/xwarp-panel/index.html',
	'dist/projects/ecommerce-terminal/index.html',
	'dist/projects/xwarp-game/index.html',
	'dist/brand/wordmark.webp',
	'dist/brand/symbol.webp',
	'dist/brand/mark.webp',
	'dist/favicon.png',
]) {
	statSync(file);
}

const home = readFileSync('dist/index.html', 'utf8');
for (const phrase of ['电商自动终端', 'xwarp 面板', 'xwarp game', '筹备中', 'https://aba.xwarp.cc']) {
	if (!home.includes(phrase)) fail(`dist/index.html is missing ${phrase}`);
}

const commerce = readFileSync('dist/projects/ecommerce-terminal/index.html', 'utf8');
if (!commerce.includes('已在使用，持续开发')) {
	fail('ecommerce page is missing its in-use status');
}
if (!commerce.includes('截图占位')) fail('ecommerce page is missing the screenshot placeholder');

const banned = ['aa.xwarp.me', 'tools.xwarp.cc', 'game.xwarp.cc', '50240', ':8888', '规划中', 'pinyin-park', 'XWARP://'];

function walk(dir) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			walk(path);
			continue;
		}
		if (!entry.name.endsWith('.html')) continue;
		const text = readFileSync(path, 'utf8');
		for (const term of banned) {
			if (text.includes(term)) fail(`${path} contains ${term}`);
		}
	}
}

walk('dist');
console.log('dist OK: CNAME, install.sh, project pages');
