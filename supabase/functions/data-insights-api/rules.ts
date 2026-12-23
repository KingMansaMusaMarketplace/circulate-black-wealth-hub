/** Insights need their own explicit key permission; unrelated key permissions never grant it. */
export const canReadInsights = (scopes: unknown) => Array.isArray(scopes) && scopes.includes('insights');
