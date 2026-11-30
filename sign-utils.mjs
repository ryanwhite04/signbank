export function regionCode(region = '') {
    const name = region.replace(/^.*\//, '').replace(/\s+/g, '');
    return name.match(/^(AustraliaWide|Northern|Southern|NSW|QLD|SA|TAS|VIC|WA|ACT|NT)(?=$|[-_.])/i)?.[1]
        .replace(/^australiawide$/i, 'AustraliaWide').replace(/^northern$/i, 'Northern')
        .replace(/^southern$/i, 'Southern') || region;
}

export function regionLabel(region = '') {
    const value = regionCode(region);
    return ({
        AustraliaWide: 'Australia wide', 'Australia Wide': 'Australia wide',
        Northern: 'Northern Australia', Southern: 'Southern Australia',
        NSW: 'New South Wales', QLD: 'Queensland', SA: 'South Australia',
        TAS: 'Tasmania', VIC: 'Victoria', WA: 'Western Australia',
        ACT: 'Australian Capital Territory', NT: 'Northern Territory',
    })[value] || value || 'Region not specified';
}

export function videosForSign(sign) {
    return [...new Set([sign.video, ...(sign.variants || [])].filter(url => {
        try {
            return ['https:', 'http:'].includes(new URL(url).protocol);
        } catch {
            return false;
        }
    }))];
}

export function normalizeSearch(value = '') {
    return value.normalize('NFKC').toLocaleLowerCase('en-AU').trim().replace(/\s+/g, ' ');
}

export function searchableEntries(dictionary) {
    return Object.entries(dictionary).map(([word, signs]) => ({
        word, signs, normalizedWord: normalizeSearch(word),
        searchText: normalizeSearch([word, ...signs.flatMap(sign => sign.keywords || [])].join(' ')),
    }));
}

export function filterEntries(entries, query = '', region = '') {
    const normalized = normalizeSearch(query);
    const terms = normalized.split(' ').filter(Boolean);
    return entries.map(entry => ({ ...entry, signs: region ? entry.signs.filter(sign =>
        regionCode(sign.region) === regionCode(region) || regionCode(sign.region) === 'AustraliaWide'
    ) : entry.signs })).filter(entry => entry.signs.length && terms.every(term =>
        normalizeSearch([entry.word, ...entry.signs.flatMap(sign => sign.keywords || [])].join(' ')).includes(term)
    )).sort((a, b) => {
        const rank = item => item.normalizedWord === normalized ? 0 : item.normalizedWord.startsWith(normalized) ? 1 : 2;
        return rank(a) - rank(b) || a.word.localeCompare(b.word, 'en-AU');
    });
}
