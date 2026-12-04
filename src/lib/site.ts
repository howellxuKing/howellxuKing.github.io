export const styleIds = ['runlog', 'cyber', 'pulsar'] as const;

export type StyleId = (typeof styleIds)[number];

export const styleMeta: Record<StyleId, { label: string; short: string }> = {
	runlog: { label: 'A · 运行日志', short: 'A' },
	cyber: { label: 'B · 赛博', short: 'B' },
	pulsar: { label: 'C · 开发者工具', short: 'C' },
};

export function isStyleId(value: string | undefined): value is StyleId {
	return styleIds.includes(value as StyleId);
}

/** Root is '' on the default site (style A) and '/preview/runlog' on a comparison copy. */
export function sitePaths(root = '') {
	const base = root.replace(/\/$/, '');
	return {
		home: base ? `${base}/` : '/',
		projects: `${base}/#projects`,
		about: `${base}/about/`,
		missing: `${base}/missing/`,
		project: (id: string) => `${base}/projects/${id}/`,
	};
}
