// Only recordings checked against the full Signbank URL are published.
export const recordings = new Map([
    "https://media.auslan.org.au/mp4video/13/13930_1.mp4",
    "https://media.auslan.org.au/mp4video/16/16230_1.mp4",
    "https://media.auslan.org.au/mp4video/Definition/17/17554.mp4",
    "https://media.auslan.org.au/mp4video/17/17860_1.mp4",
    "https://media.auslan.org.au/mp4video/18/18240.mp4",
    "https://media.auslan.org.au/mp4video/Definition/18/18491.mp4",
    "https://media.auslan.org.au/mp4video/Definition/18/18597.mp4",
    "https://media.auslan.org.au/mp4video/18/1890_1.mp4",
    "https://media.auslan.org.au/auslan/25/25840.mp4",
    "https://media.auslan.org.au/mp4video/30/30840_1.mp4",
    "https://media.auslan.org.au/mp4video/31/31460_1.mp4",
    "https://media.auslan.org.au/mp4video/32/32800_1.mp4",
    "https://media.auslan.org.au/mp4video/33/33130_1.mp4",
    "https://media.auslan.org.au/mp4video/33/33180_1.mp4",
    "https://media.auslan.org.au/mp4video/41/4170_1.mp4",
    "https://media.auslan.org.au/mp4video/Gloss/42/4250.mp4",
    "https://media.auslan.org.au/auslan/46/4690.mp4",
    "https://media.auslan.org.au/mp4video/50/50820_1.mp4",
    "https://media.auslan.org.au/mp4video/51/51800_1.mp4",
    "https://media.auslan.org.au/mp4video/54/54020_1.mp4",
    "https://media.auslan.org.au/mp4video/57/57041_1.mp4",
    "https://media.auslan.org.au/mp4video/57/57230_1.mp4",
    "https://media.auslan.org.au/mp4video/62/62210_1.mp4",
    "https://media.auslan.org.au/mp4video/65/65310_1.mp4",
    "https://media.auslan.org.au/mp4video/Gloss/65/6575.mp4",
    "https://media.auslan.org.au/mp4video/Gloss/66/6670.mp4",
    "https://media.auslan.org.au/mp4video/Gloss/69/6966.mp4"
].map(url => [url, 'clips/' + url.split('/').at(-1)]));

export function playbackURL(url) {
    return recordings.get(url) || url;
}
