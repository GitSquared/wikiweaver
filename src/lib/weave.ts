import { generateText, Output, type streamText } from 'ai';
import z from 'zod';
import { DEFAULT_MODEL, FAST_MODEL, TOKEN_PASS_PROVIDER_OPTIONS } from '@/ai';
import type { Universe } from '@/db/schema/universe';
import { type ArticleChunk, createArticleStream } from './articleStream';
import type { GenerationClient } from './generationPolicy';
import { searchArticles } from './search';

type ArticleStreamCallbacks = Pick<
	Parameters<typeof streamText>[0],
	'onEnd' | 'onError'
>;

export async function weaveUniverseName({
	prompt,
}: {
	prompt: string;
}): Promise<string> {
	const {
		output: { universeName, shouldAbort },
	} = await generateText({
		model: FAST_MODEL,
		providerOptions: TOKEN_PASS_PROVIDER_OPTIONS,
		output: Output.object({
			schema: z.object({
				universeName: z.string().min(4).max(50),
				shouldAbort: z.boolean(),
			}),
		}),
		prompt: `
Generate a name for a universe based on the following prompt:

---

${prompt}

---

The name should be no more than 50 characters long, and should be unique, memorable, and fitting for a fictional universe. Avoid using common words or phrases.

Always return the shouldAbort flag. Return shouldAbort = false for acceptable prompts. Return shouldAbort = true if you believe that prompt to be harmful, inappropriate, or otherwise unsuitable for a public wiki. If you raise this flag, also return "ABORT" as the universeName.
Here is a non-exhaustive list of content that should be considered inappropriate:

- Hate speech or discrimination
- Violence or glorification of violence
- Sexual content, including erotica
- References to real life tragedies or disasters
- Reference to real life conspiracy theories or misinformation
- Content related to current wars, conflicts, or political situations
- Content related to past or current totalitarian regimes or dictatorships`,
	});

	if (shouldAbort || universeName === 'ABORT') {
		throw new Error(`Harmful prompt detected: ${prompt}. Please be cool.`);
	}

	return universeName;
}

export async function weaveFirstArticleTitle({
	universe,
}: {
	universe: Universe;
}): Promise<string> {
	const {
		output: { title },
	} = await generateText({
		model: FAST_MODEL,
		providerOptions: TOKEN_PASS_PROVIDER_OPTIONS,
		output: Output.object({
			schema: z.object({
				title: z.string().min(4).max(50),
			}),
		}),
		prompt: `Generate a title for an article of a wiki within the universe "${universe.name}" based on its themes and lore. Here is a brief description of this universe: "${universe.prompt}". Invent any concept, event, place, object, character or so on that could warrant an encyclopedia article within that universe, and return the article's title. The title should be concise and fitting of a fictional encyclopedia, and in-lore. It should not be more than 50 characters long.`,
	});

	return title;
}

export async function weaveWikiArticle({
	universe,
	title,
	onEnd,
	onError,
	client,
}: {
	universe: Universe;
	title: string;
	client?: Pick<GenerationClient, 'id' | 'category' | 'country'>;
} & ArticleStreamCallbacks): Promise<{
	textStream: ReadableStream<ArticleChunk>;
}> {
	const deadlineAt = Date.now() + 280_000;
	const references = await searchArticles(universe.id, title).then((results) =>
		// max 10
		results.slice(0, 10),
	);

	const prompt = `You're writing an encyclopedia from a fictional universe. This universe is called "${universe.name}", and here is some information about it:
	
	"${universe.prompt}"

	Now, write a detailed article about "${title}" as if it were a real historical event, place, object, cultural phenomenon or concept in that world.

- Maintain a formal, Wikipedia-like tone.
- Feel free to fabricate locations, names, timelines, and organizations.
- Within the article content, wrap these invented names using double brackets like [[Name]]. These will be automatically turned into links.
- Invent at least 5 such references, but no more than 30.
- Keep the article in-universe and consistent with its lore.
- Do not mention the fictional universe's name or description directly.
- Use markdown formatting for headings, lists, and emphasis.
- Print the title of the article without any alteration.
- Write an article of at least 500 words.
- Keep internal logic and continuity consistent.
- Avoid real-world facts unless twisted into the fiction.

${
	references.length > 0
		? `Here's what's already been written about "${title}" in this universe:

${references
	.map(
		(result) => `In an article titled "${result.article.title}":
		${result.paragraphs.map((p) => `- ${p.text}`).join('\n')}`,
	)
	.join('\n\n')}

Make sure to keep your new article coherent and consistent with this existing information.
`
		: ''
}

Begin the article now:`;

	const textStream = createArticleStream({
		deadlineAt,
		article: { universeId: universe.id, title },
		client,
		model: DEFAULT_MODEL,
		prompt,
		onEnd,
		onError,
	});

	return {
		textStream,
	};
}
