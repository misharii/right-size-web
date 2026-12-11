// Serve the research paper from the site: copy paper/*.pdf to public/paper/.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/paper', { recursive: true });
cpSync('paper/right-sizing-the-web.pdf', 'public/paper/right-sizing-the-web.pdf');
