import { LitElement, css, html, repeat, Task } from './modules.bundle.js';
import { filterEntries, searchableEntries } from './sign-utils.mjs';

class SignBank extends LitElement {
    static properties = { letter: {}, saved: { attribute: false }, src: {}, search: {}, region: {}, limit: { state: true }, reload: { state: true } };

    constructor() {
        super();
        this.search = '';
        this.region = '';
        this.limit = 100;
        this.reload = 0;
    }

    task = new Task(this, async ([src]) => {
        const response = await fetch(src);
        if (!response.ok) throw new Error(`Dictionary request failed (${response.status}).`);
        const data = await response.json();
        if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('Invalid dictionary.');
        return searchableEntries(data);
    }, () => [this.src, this.reload]);

    static styles = css`
        :host { display: block; }

        ul { display:grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap:0 32px; padding:0; margin:0 0 26px; list-style:none }
        button { cursor:pointer; font:inherit; color:inherit; border:1px solid #cfcac0; border-radius:12px; background:transparent; padding:14px }
        li { border-top:1px solid #dedbd1 }
        li button { display:flex; align-items:center; gap:12px; width:100%; height:100%; min-height:63px; border:0; border-radius:0; text-align:left; font-weight:550; padding:12px 4px }
        span { overflow-wrap:anywhere; margin-right:auto }
        small { font-size:13px; white-space:nowrap; color:#706e66; font-weight:400 }
        li button::after { content:''; width:7px; height:7px; flex:none; border:solid #a34833; border-width:1.5px 1.5px 0 0; transform:rotate(45deg); margin-right:5px }
        button:hover { color:#a43224; background:#f8eee3 }
        button:focus-visible { outline:3px solid #ad3928 }
        @media(max-width:850px){ul{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:540px){ul{display:block}}
    `;

    willUpdate(changed) {
        if (changed.has('search') || changed.has('region') || changed.has('letter') || changed.has('saved')) this.limit = 100;
    }

    report(detail) {
        this.dispatchEvent(new CustomEvent('results', { detail }));
    }

    render() {
        return this.task.render({
            pending: () => {
                this.report({ loading: true });
                return html`<p>Loading dictionary…</p>`;
            },
            error: () => {
                this.report({ error: true });
                return html`<p role="alert">The dictionary could not be loaded. Check your connection and try again.</p>
                    <button @click=${() => this.reload++}>Try again</button>`;
            },
            complete: entries => {
                let pool = entries;
                if (this.letter) pool = pool.filter(entry => entry.normalizedWord.startsWith(this.letter));
                if (this.saved) pool = pool.map(entry => ({
                    ...entry, signs: entry.signs.filter(sign => this.saved.has(sign.url)),
                })).filter(entry => entry.signs.length);
                const items = filterEntries(pool, this.search, this.region);
                this.report({ count: items.length, total: entries.length });
                return html`
                    ${items.length ? html`<ul aria-label="Matching words">
                        ${repeat(items.slice(0, this.limit), item => item.word, ({ word, signs }) => html`
                            <li><button @click=${() => this.dispatchEvent(new CustomEvent('toggle', { detail: { word, signs } }))}>
                                <span>${word}</span><small>${signs.length} ${signs.length === 1 ? 'sign' : 'signs'}</small>
                            </button></li>`)}
                    </ul>` : html`<p>${this.saved && !this.saved.size ? 'Open a word and choose Save sign to keep it in this browser.' : 'No matching words. Try another spelling, keyword, or region.'}</p>`}
                    ${items.length > this.limit ? html`<button @click=${() => { this.limit += 100; }}>
                        Show more words (${Math.min(this.limit, items.length)} of ${items.length})
                    </button>` : ''}`;
            },
        });
    }
}
customElements.define('sign-bank', SignBank);
