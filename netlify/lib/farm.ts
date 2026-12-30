/** A farm's blob key: the same person however they typed their name, safe in URLs and blob paths */
export const farmKey = (name: string) => Buffer.from(name.trim().toLowerCase().replace(/\s+/g, ' ')).toString('base64url');
