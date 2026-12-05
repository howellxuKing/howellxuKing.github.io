import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projects = defineCollection({
	loader: glob({ base: './src/content/projects', pattern: '**/*.md' }),
	schema: z
		.object({
			title: z.string(),
			description: z.string(),
			status: z.enum(['使用中', '筹备中']),
			statusDetail: z.string().optional(),
			order: z.number().int(),
			featured: z.boolean().default(false),
			modest: z.boolean().default(false),
			listed: z.boolean().default(true),
			tags: z.array(z.string()).default([]),
			links: z
				.array(
					z.object({
						label: z.string(),
						href: z.string().url(),
					}),
				)
				.default([]),
			screenshot: z.enum(['pending', 'none']).default('none'),
			image: z.string().optional(),
			imageAlt: z.string().optional(),
			cardNote: z.string().optional(),
		})
		.refine((data) => !(data.featured && data.modest), {
			message: 'A project cannot be both featured and modest.',
		})
		.refine((data) => !data.image || Boolean(data.imageAlt?.trim()), {
			message: 'Set imageAlt when image is set.',
			path: ['imageAlt'],
		}),
});

export const collections = { projects };
