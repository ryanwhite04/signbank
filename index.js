import { LitElement, css, html, repeat, Task } from './modules.bundle.js';
import { filterEntries, searchableEntries } from './sign-utils.mjs';

class SignBank extends LitElement {
    static properties = { src: {}, search: {}, region: {}, limit: { state: true }, reload: { state: true } };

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
        ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: .5rem; list-style: none; padding: 0; }
        button { font: inherit; cursor: pointer; border: 1px solid #b4bbc4; border-radius: .3rem; background: white; color: #14344b; padding: .8rem; }
        li button { display: flex; justify-content: space-between; gap: 1rem; width: 100%; height: 100%; text-align: left; }
        button:hover { background: #eef6fc; }
        button:focus-visible { outline: 3px solid #1565c0; outline-offset: 2px; }
        small { color: #465665; white-space: nowrap; }
    `;

    willUpdate(changed) {
        if (changed.has('search') || changed.has('region')) this.limit = 100;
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
                const items = filterEntries(entries, this.search, this.region);
                this.report({ count: items.length, total: entries.length });
                return html`
                    ${items.length ? html`<ul aria-label="Matching words">
                        ${repeat(items.slice(0, this.limit), item => item.word, ({ word, signs }) => html`
                            <li><button @click=${() => this.dispatchEvent(new CustomEvent('toggle', { detail: { word, signs } }))}>
                                <span>${word}</span><small>${signs.length} ${signs.length === 1 ? 'sign' : 'signs'}</small>
                            </button></li>`)}
                    </ul>` : html`<p>No matching words. Try another spelling, keyword, or region.</p>`}
                    ${items.length > this.limit ? html`<button @click=${() => { this.limit += 100; }}>
                        Show more words (${Math.min(this.limit, items.length)} of ${items.length})
                    </button>` : ''}`;
            },
        });
    }
}
customElements.define('sign-bank', SignBank);
