export function regionLabel(region = '') {
    const value = region.replace(/^.*\//, '').replace(/\.png.*$/i, '').replace(/[-_]?distribution.*$/i, '');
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
