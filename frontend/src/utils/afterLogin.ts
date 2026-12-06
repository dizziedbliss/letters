// Where a signed-out visitor was headed (say, a link to the jigsaw), so signing in can take them there.

export const AFTER_LOGIN = 'after-login';

/** The page a signed-out visitor was heading for, once; only paths inside this site. */
export function takeAfterLogin(): string | null {
  try {
    const path = sessionStorage.getItem(AFTER_LOGIN);
    sessionStorage.removeItem(AFTER_LOGIN);
    return path && path.startsWith('/') && !path.startsWith('//') ? path : null;
  } catch {
    return null;
  }
}
