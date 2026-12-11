/**
 * Keeps tabs in sync: signing out (or in) in one tab is mirrored in the others.
 * Only an event name crosses tabs - never a token.
 */
type AuthEvent = { type: 'logout'; notice?: string } | { type: 'login' };

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rbac-auth') : null;

export const authChannel = {
  post(event: AuthEvent) {
    channel?.postMessage(event);
  },
  subscribe(handler: (event: AuthEvent) => void): () => void {
    if (!channel) return () => {};
    const listener = (e: MessageEvent<AuthEvent>) => handler(e.data);
    channel.addEventListener('message', listener);
    return () => channel.removeEventListener('message', listener);
  },
};
