// spec/projects/index.md, "Story: Start a project from a prompt"; spec/billing/index.md, "Story: Know what everything costs"; spec/identity/index.md, "Story: Work as a team"
import type { Plugin } from "vite";

const site = "https://slop.tech";
const about = "Describe an app. Review its plan, try the design, check the build and publish with Slop.";

const pages = [
  { path: "/", title: "slop.tech", description: about },
  {
    path: "/pricing", title: "Pricing · slop.tech",
    description: "Try your first project free, no card required. Pro and Business include generation, builds, hosting and every builder in the workspace.",
  },
  {
    path: "/pricing/usage", title: "Usage estimator · slop.tech",
    description: "Estimate the infrastructure your app would use and how much of it each plan includes.",
  },
  {
    path: "/connect", title: "Use your agent · slop.tech",
    description: "Work on a Slop project from the coding agent you already use, with your own account.",
  },
  {
    path: "/examples", title: "Explore · slop.tech",
    description: "Look through the plan, design and build of example projects. No sign-in required.",
  },
  ...([["feed", "The Feed"], ["cash", "slop.cash"], ["operator", "Sloperator"]] as const).map(([project, name]) => ({
    path: `/examples/${project}`, title: "Explore · slop.tech",
    description: `Look through the plan, design and build of ${name}. No sign-in required.`,
  })),
];

const marker = "<!-- page -->";

function head(pathname: string) {
  const page = pages.find(({ path }) => path === pathname);
  const { title, description } = page ?? pages[0];
  const url = site + pathname;
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    ...(page ? [
      `<link rel="canonical" href="${url}" />`,
      '<meta property="og:type" content="website" />',
      '<meta property="og:site_name" content="slop.tech" />',
      `<meta property="og:title" content="${title}" />`,
      `<meta property="og:description" content="${description}" />`,
      `<meta property="og:url" content="${url}" />`,
      `<meta property="og:image" content="${site}/share.png" />`,
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      '<meta property="og:image:alt" content="slop.tech: What will you build?" />',
      '<meta name="twitter:card" content="summary_large_image" />',
    ] : ['<meta name="robots" content="noindex" />']),
  ].join("\n    ");
}

export function documents(): Plugin {
  return {
    name: "slop-documents",
    enforce: "post",
    transformIndexHtml: (html, { server, originalUrl = "/" }) =>
      server ? html.replace(marker, head(new URL(originalUrl, site).pathname)) : html,
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset" || !String(index.source).includes(marker)) this.error("The web build has no page to describe.");
      const html = String(index.source);
      const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });
      for (const { path } of pages.slice(1)) emit(`${path.slice(1)}.html`, html.replace(marker, head(path)));
      emit("app.shell.html", html.replace(marker, head("/app.shell")));
      emit("sitemap.xml", [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...pages.map(({ path }) => `  <url><loc>${site}${path}</loc></url>`),
        "</urlset>\n",
      ].join("\n"));
      index.source = html.replace(marker, head("/"));
    },
  };
}
