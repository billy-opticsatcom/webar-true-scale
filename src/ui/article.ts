/** Text pages: the export guide and the About page. All content comes from the text file. */
import { siteFooter, siteHeader, type PageName } from './site.ts';
import { connectThemeButton } from './theme.ts';

/** Strings may contain HTML, because they are only ever written by us. */
export type Block =
  | string
  | { steps: string[] }
  | { list: string[] }
  | { checklist: string[] }
  | { note: string }
  | { table: { caption: string; head: string[]; rows: string[][] } };

export interface Article {
  title: string;
  intro: string;
  contents: string;
  sections: { id: string; title: string; blocks: Block[] }[];
}

const items = (list: string[]) => list.map((item) => `<li>${item}</li>`).join('');

export function renderBlock(block: Block): string {
  if (typeof block === 'string') return `<p>${block}</p>`;
  if ('steps' in block) return `<ol>${items(block.steps)}</ol>`;
  if ('list' in block) return `<ul>${items(block.list)}</ul>`;
  if ('note' in block) return `<p class="notice">${block.note}</p>`;
  if ('checklist' in block) {
    const boxes = block.checklist.map((item) => `<li><label><input type="checkbox" /><span>${item}</span></label></li>`);
    // Safari stops announcing lists without bullets, unless the role is written out.
    return `<ul class="checklist" role="list">${boxes.join('')}</ul>`;
  }
  const { caption, head, rows } = block.table;
  return `
    <table>
      <caption>${caption}</caption>
      <thead><tr>${head.map((cell) => `<th scope="col">${cell}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([first, ...rest]) => `
        <tr><th scope="row">${first}</th>${rest.map((cell, i) => `<td data-label="${head[i + 1]}">${cell}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>`;
}

export function renderArticle(app: HTMLElement, page: PageName, article: Article, base: string): void {
  const { title, intro, contents, sections } = article;
  app.innerHTML = `
    ${siteHeader(page)}
    <main class="article" id="content" tabindex="-1">
      <h1>${title}</h1>
      <p class="lead">${intro}</p>
      <nav class="contents" aria-label="${contents}">
        <ul role="list">${sections.map(({ id, title }) => `<li><a href="#${id}">${title}</a></li>`).join('')}</ul>
      </nav>
      <div class="sections">
        ${sections.map(({ id, title, blocks }) => `
          <section aria-labelledby="${id}">
            <h2 id="${id}">${title}</h2>
            ${blocks.map(renderBlock).join('')}
          </section>`).join('')}
      </div>
    </main>
    ${siteFooter()}`.replaceAll('href="~/', `href="${base}`);
  connectThemeButton(app);
  // The page is built after loading, so the browser could not jump to a linked section itself.
  if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
