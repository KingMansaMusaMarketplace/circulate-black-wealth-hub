/** The same search has a separate cache row for each caller. */
export const privateCacheKey = (userId: string, queryHash: string) => `${userId}:${queryHash}`;
