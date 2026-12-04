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
	'dist/about/index.html',
	'dist/auto/index.html',
	'dist/client/index.html',
	'dist/game/index.html',
	'dist/stock/index.html',
	'dist/brand/wordmark-dark.webp',
	'dist/brand/mark.webp',
	'dist/install.sh',
	'dist/CNAME',
]) {
	statSync(file);
}

const home = readFileSync('dist/index.html', 'utf8');
for (const phrase of [
	'一个人，指挥一整支 AI 团队',
	'四条业务，一套体系。',
	'电商全自动终端',
	'auto.xwarp.cc',
	'使用中',
	'Xwarp 面板',
	'client.xwarp.cc',
	'公开使用',
	'AI 游戏终端',
	'game.xwarp.cc',
	'筹备中',
	'AI 大A 股市方案',
	'stock.xwarp.cc',
	'方案',
	'SYSTEM ONLINE',
]) {
	if (!home.includes(phrase)) fail(`dist/index.html is missing ${phrase}`);
}

const stock = readFileSync('dist/stock/index.html', 'utf8');
if (!stock.includes('不构成投资建议')) fail('stock page is missing the disclaimer');

const banned = ['aa.xwarp.me', 'tools.xwarp.cc', '50240', ':8888', '规划中', 'pinyin-park', 'XWARP://', 'FIRP', 'FERI'];
const liveHosts = ['https://auto.xwarp.cc', 'https://client.xwarp.cc', 'https://game.xwarp.cc', 'https://stock.xwarp.cc', 'http://auto.xwarp.cc', 'http://game.xwarp.cc'];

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
		for (const host of liveHosts) {
			if (text.includes(host)) fail(`${path} links a planned hostname as live: ${host}`);
		}
		if (path.includes(`${join('dist', 'preview')}`)) fail(`old preview gallery still built: ${path}`);
	}
}

walk('dist');
console.log('dist OK: CNAME, install.sh, system pages');
