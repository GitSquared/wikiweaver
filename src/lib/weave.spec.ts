import { beforeEach, describe, expect, test, vi } from 'vitest';

const generateText = vi.fn();
const objectOutput = vi.fn((options) => options);
const createArticleStream = vi.fn();
const searchArticles = vi.fn();

vi.mock('ai', () => ({
	generateText,
	Output: { object: objectOutput },
}));

vi.mock('./articleStream', () => ({ createArticleStream }));

vi.mock('./search', () => ({
	searchArticles,
}));

describe('weave model selection', () => {
	beforeEach(() => {
		generateText.mockReset();
		objectOutput.mockClear();
		createArticleStream.mockReset();
		searchArticles.mockReset();
	});

	test('uses Token Pass GLM for both structured generation and articles', async () => {
		const { weaveFirstArticleTitle, weaveUniverseName, weaveWikiArticle } =
			await import('./weave');

		generateText
			.mockResolvedValueOnce({
				output: { universeName: 'Moss Cartographers', shouldAbort: false },
			})
			.mockResolvedValueOnce({
				output: { title: 'Silver Road Gardens' },
			});
		createArticleStream.mockReturnValue(new ReadableStream<string>());
		searchArticles.mockResolvedValue([]);
		const onEnd = vi.fn();
		const onError = vi.fn();

		const universe = {
			id: 'universe-id',
			createdAt: new Date(),
			name: 'Moss Cartographers',
			slug: 'moss-cartographers',
			prompt: 'A quiet moon where cartographers grow roads from silver moss',
		};

		await weaveUniverseName({ prompt: universe.prompt });
		await weaveFirstArticleTitle({ universe });
		await weaveWikiArticle({
			universe,
			title: 'Silver Road Gardens',
			onEnd,
			onError,
		});

		expect(generateText).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				model: 'zai/glm-5.3-flash',
				providerOptions: { gateway: { only: ['token-pass'] } },
			}),
		);
		expect(generateText).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				model: 'zai/glm-5.3-flash',
				providerOptions: { gateway: { only: ['token-pass'] } },
			}),
		);
		expect(createArticleStream).toHaveBeenCalledWith(
			expect.objectContaining({
				model: 'zai/glm-5.3-flash',
				onEnd,
				onError,
			}),
		);
	});

	test('still rejects universe name generation when the model flags the prompt', async () => {
		const { weaveUniverseName } = await import('./weave');
		generateText.mockResolvedValue({
			output: { universeName: 'ABORT', shouldAbort: true },
		});
		await expect(
			weaveUniverseName({ prompt: 'Blocked test prompt' }),
		).rejects.toThrow('Harmful prompt detected');
	});

	test('requires an explicit abort decision for universe names', async () => {
		const { weaveUniverseName } = await import('./weave');
		generateText.mockResolvedValue({
			output: { universeName: 'Moss Cartographers', shouldAbort: false },
		});

		await weaveUniverseName({
			prompt: 'A quiet moon where cartographers grow roads from silver moss',
		});

		const [{ schema }] = objectOutput.mock.calls[0];
		expect(
			schema.safeParse({ universeName: 'Moss Cartographers' }).success,
		).toBe(false);
		expect(
			schema.safeParse({
				universeName: 'Moss Cartographers',
				shouldAbort: false,
			}).success,
		).toBe(true);
	});
});
