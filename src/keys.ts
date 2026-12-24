/** The host's key for each room stays in this browser. */
export const saveHostKey = (code: string, key: string) => localStorage.setItem(`wall:${code}`, key);
export const hostKeyFor = (code: string) => localStorage.getItem(`wall:${code}`);
export const forgetHostKey = (code: string) => localStorage.removeItem(`wall:${code}`);
