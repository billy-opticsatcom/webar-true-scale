import { guide } from './text/guide.en.ts';
import { renderArticle } from './ui/article.ts';
import './styles/main.css';

renderArticle(document.querySelector<HTMLElement>('#app')!, 'guide', guide, import.meta.env.BASE_URL);
