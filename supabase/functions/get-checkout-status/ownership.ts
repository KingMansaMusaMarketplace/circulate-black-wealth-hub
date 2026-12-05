// Look only inside customer collections verified by the server, never retrieve
// a caller-selected global session before establishing authority.
export async function findOwnedCheckout<T extends { id: string }>(
  sessionId: string,
  customerIds: string[],
  list: (customerId: string, after?: string) => Promise<{ data: T[]; has_more: boolean }>,
): Promise<T | null> {
  for (const customerId of customerIds) {
    let after: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await list(customerId, after);
      const match = result.data.find((session) => session.id === sessionId);
      if (match) return match;
      if (!result.has_more || !result.data.length) break;
      after = result.data[result.data.length - 1]?.id;
    }
  }
  return null;
}