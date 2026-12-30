export const DEFAULT_MODEL = 'zai/glm-5.3-flash';
export const FAST_MODEL = DEFAULT_MODEL;

// Do not consume metered AI Gateway credits when Token Pass is unavailable.
export const TOKEN_PASS_PROVIDER_OPTIONS = {
	gateway: { only: ['token-pass'] },
};
