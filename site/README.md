# Midas.js documentation site

The tutorial, guide, and reference for Midas.js, built as a Midas app. Every page is rendered to static HTML at build time; live examples are islands.

```bash
npm run dev -w site        # development server
npm run build -w site      # static pages and sitemap.xml in site/dist
npx mds guide --root site  # how to work on this project with the mds AUI
```

Pages are Markdown in `content/` (see "Documentation" in the repository's CONTRIBUTING.md). `src/docs/` reads them: `markdown.ts` parses the subset the docs use into structured blocks, `DocsService` loads and orders them, and `DocPageBase` renders a page; the tutorial, guide, and reference pages specialize it.
