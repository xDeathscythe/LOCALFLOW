// `code` values are listed in docs/link-protocol.md; `status` is used for clear-text answers.
export const linkError = (code, message, status = 400) => Object.assign(new Error(message), { code, status, link: true });
