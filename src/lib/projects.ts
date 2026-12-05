import { getCollection, type CollectionEntry } from 'astro:content';

export type Project = CollectionEntry<'projects'>;

export async function loadProjects(): Promise<Project[]> {
	const projects = await getCollection('projects', ({ data }) => data.listed !== false);
	return projects.sort((a, b) => a.data.order - b.data.order);
}
