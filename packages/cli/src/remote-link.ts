/** A reviewed, local, same-document route. Never persist user-supplied labels or fragments. */
export interface RemoteLink {
  readonly from: string;
  readonly href: string;
  readonly label: string;
}

const fragment = /^#\/[a-z][a-z0-9-]{0,47}$/u;
const unsafe = /account|auth|approve|billing|buy|cancel|checkout|clear|confirm|connect|creat|delet|disconnect|download|erase|install|join|login|logout|order|pay|purchas|remove|reset|revoke|save|send|sign|submit|subscri|transfer|upgrad|wipe/iu;

export function reviewedRemoteLink(value: unknown, target: URL): RemoteLink | null {
  if (!["127.0.0.1", "localhost", "[::1]"].includes(target.hostname)
    || !["http:", "https:"].includes(target.protocol) || target.username || target.password
    || target.search || target.hash || !value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).length !== 3) return null;
  const { from, href, label } = value as Partial<RemoteLink>;
  if (typeof from !== "string" || (from !== "" && !fragment.test(from))
    || typeof href !== "string" || !fragment.test(href) || href === from
    || typeof label !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N} -]{0,79}$/u.test(label)
    || label !== label.trim() || [href, label].some(part => unsafe.test(part.replace(/[ -]/gu, "")))) return null;
  return { from, href, label };
}
