import { about } from './text/about.en.ts';
import { renderArticle } from './ui/article.ts';
import './styles/main.css';

renderArticle(document.querySelector<HTMLElement>('#app')!, 'about', about, import.meta.env.BASE_URL);
