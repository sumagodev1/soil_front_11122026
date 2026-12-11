/**
 * The access token lives only in memory (never localStorage), so an XSS payload cannot read a
 * long-lived credential from storage. On a page reload it is re-obtained from the HTTP-only
 * refresh cookie via POST /auth/refresh.
 */
let accessToken: string | null = null;

export const tokenStore = {
  get: () => accessToken,
  set: (token: string | null) => {
    accessToken = token;
  },
};
