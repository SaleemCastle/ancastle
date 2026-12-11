/** Derive stable retry keys from a server-generated UUID and command identity. */
export function deriveIdempotencyKey(seed: string): string {
    const offsets = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
    const words = offsets.map((offset, index) => {
        let hash = offset;
        for (const character of `${index}:${seed}`) {
            hash ^= character.charCodeAt(0);
            hash = Math.imul(hash, 0x01000193);
        }
        return (hash >>> 0).toString(16).padStart(8, '0');
    });
    const hex = words.join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
