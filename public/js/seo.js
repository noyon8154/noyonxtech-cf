// The single source of SEO metadata. Used by worker.js (first HTML response) and by site.js (in-app navigation).

// Main address of the site. If the main domain changes, change it here, in public/robots.txt and in public/index.html.
export const SITE_URL = "https://www.noyonxtech.cyou";

const BRAND = "NOYON X TECH";
const PHONE = "+8801765228154";
const SAME_AS = ["https://facebook.com/noyonxtech", "https://wa.me/8801765228154"];
const OG_IMAGE = SITE_URL + "/og-image.png";
const INDEX = "index, follow, max-image-preview:large";
const PRIVATE = "noindex, nofollow, noarchive";

export const PUBLIC_PAGES = {
  "/": {
    title: "NOYON X TECH | Web Development & Digital Technology Solutions",
    description: "NOYON X TECH provides modern web development, website design, custom software solutions and digital technology services. Explore projects and connect with us.",
    keywords: "NOYON X TECH, web development Bangladesh, website design, custom software, web app developer, digital technology services"
  },
  "/about": {
    name: "About",
    description: "Meet Noyon, the full-stack web and app developer behind NOYON X TECH: front end, back end, mobile apps, databases and deployment skills.",
    keywords: "about NOYON X TECH, full-stack developer Bangladesh, React, Node.js, PHP, Python, Flutter developer"
  },
  "/services": {
    name: "Services",
    description: "Website development, backend and API development, web apps and dashboards, mobile apps, databases, redesign and support by NOYON X TECH.",
    keywords: "website development service, API development, dashboard development, mobile app development, WordPress, e-commerce, website redesign"
  },
  "/workhistory": {
    name: "Work History",
    description: "Browse projects built by NOYON X TECH, including websites, web apps and APIs, with the technologies used in each one.",
    keywords: "NOYON X TECH portfolio, work history, web development projects, developer portfolio Bangladesh"
  },
  "/contact": {
    name: "Contact",
    description: "Contact NOYON X TECH on WhatsApp 01765228154, Facebook or live chat to discuss your website, web app or mobile app project.",
    keywords: "contact NOYON X TECH, hire web developer Bangladesh, WhatsApp web developer"
  }
};

// Mirrors the tiles on the services page, for structured data.
const SERVICE_LIST = [
  ["Website development", "Business sites, portfolios, landing pages and online stores."],
  ["Backend & API development", "Server-side code and REST APIs in Node.js, PHP or Python."],
  ["Web apps & dashboards", "Admin panels, management systems and workflow tools."],
  ["Mobile apps", "Android and iOS apps with Flutter or React Native."],
  ["Databases & security", "MySQL, PostgreSQL or MongoDB databases with safe access and backups."],
  ["Redesign, fixes & support", "Modernising old sites, bug fixing, hosting and deployment."]
];

const PRIVATE_PAGES = {
  "/login": ["Login", "Log in to your NOYON X TECH account."],
  "/signup": ["Create Account", "Create a NOYON X TECH account."],
  "/forgot": ["Reset Password", "Reset your NOYON X TECH password."],
  "/chat": ["Chat", "Private messages."],
  "/profile": ["Profile", "Your account settings."]
};

export const normalizePath = p => p.replace(/\/+$/, "") || "/";
export const projectId = path => /^\/workhistory\/([^/]+)$/.exec(normalizePath(path))?.[1] || null;

/** "public" | "project" | "private" | "unknown" */
export function pageKind(pathname) {
  const p = normalizePath(pathname);
  if (Object.hasOwn(PUBLIC_PAGES, p)) return "public";
  if (projectId(p)) return "project";
  if (["/login", "/signup", "/forgot", "/chat", "/profile"].includes(p) || /^\/chat\/[^/]+$/.test(p) || /^\/profile\/(edit|password|appearance)$/.test(p)) return "private";
  return "unknown";
}

const clip = (text, n = 160) => {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s;
};
const crumbs = list => ({
  "@type": "BreadcrumbList",
  itemListElement: list.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE_URL + path }))
});
const organization = { "@type": "Organization", "@id": SITE_URL + "/#organization", name: BRAND, url: SITE_URL + "/", logo: SITE_URL + "/icon-512.png", telephone: PHONE, sameAs: SAME_AS };
const website = { "@type": "WebSite", "@id": SITE_URL + "/#website", name: BRAND, alternateName: ["NoyonX Tech", "noyonxtech.cyou"], url: SITE_URL + "/", inLanguage: "en", publisher: { "@id": organization["@id"] } };
const person = { "@type": "Person", "@id": SITE_URL + "/#noyon", name: "Noyon", jobTitle: "Full-Stack Web & App Developer", worksFor: { "@id": organization["@id"] }, telephone: PHONE, sameAs: SAME_AS };

/**
 * Metadata for an address. `project` is a published project row (only for /workhistory/:id);
 * pass notFound when the page does not exist.
 */
export function seoFor(pathname, { project = null, notFound = false } = {}) {
  const path = normalizePath(pathname), kind = pageKind(path);

  if (!notFound && kind === "private") {
    const [name, description] = PRIVATE_PAGES["/" + path.split("/")[1]];
    return { title: `${name} | ${BRAND}`, description, robots: PRIVATE };
  }
  if (notFound || kind === "unknown")
    return { title: `Page not found | ${BRAND}`, description: "This page does not exist.", robots: "noindex, follow" };

  const base = { robots: INDEX, canonical: SITE_URL + (path === "/" ? "/" : path), image: OG_IMAGE, type: "website" };

  if (kind === "project") {
    // not loaded (for example the database is unreachable): neutral metadata, no indexing signal either way
    if (!project) return { title: `Project | ${BRAND}`, description: PUBLIC_PAGES["/workhistory"].description };
    const tech = Array.isArray(project.technologies) ? project.technologies : [];
    const image = /^https:\/\//.test(project.image_url || "") ? project.image_url : OG_IMAGE;
    const description = clip(project.description) || `${project.title}: a project by ${BRAND}.`;
    return {
      ...base, type: "article", image,
      title: `${clip(project.title, 60)} | ${BRAND}`, description,
      keywords: [project.title, project.category, ...tech, BRAND].filter(Boolean).join(", "),
      jsonld: [
        { "@type": "CreativeWork", name: project.title, description, url: base.canonical, image, keywords: tech.join(", ") || undefined, creator: { "@id": organization["@id"] } },
        organization,
        crumbs([["Home", "/"], ["Work History", "/workhistory"], [project.title, path]])
      ]
    };
  }

  const page = PUBLIC_PAGES[path];
  const jsonld = path === "/" ? [organization, website, person]
    : [organization, crumbs([["Home", "/"], [page.name, path]])];
  if (path === "/about") jsonld.push(person);
  if (path === "/services") for (const [name, description] of SERVICE_LIST) jsonld.push({ "@type": "Service", name, description, provider: { "@id": organization["@id"] } });
  return { ...base, title: page.title || `${page.name} | ${BRAND}`, description: page.description, keywords: page.keywords, jsonld };
}

/** The head tags (except <title>) as [tag, attributes, text]. */
export function headTags(m) {
  const meta = (key, name, content) => ["meta", { [key]: name, content }];
  const tags = [meta("name", "description", m.description)];
  if (m.keywords) tags.push(meta("name", "keywords", m.keywords));
  if (m.robots) tags.push(meta("name", "robots", m.robots));
  if (m.canonical) tags.push(
    ["link", { rel: "canonical", href: m.canonical }],
    meta("property", "og:site_name", BRAND),
    meta("property", "og:locale", "en_US"),
    meta("property", "og:type", m.type),
    meta("property", "og:title", m.title),
    meta("property", "og:description", m.description),
    meta("property", "og:url", m.canonical),
    meta("property", "og:image", m.image),
    meta("property", "og:image:alt", m.title),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", m.title),
    meta("name", "twitter:description", m.description),
    meta("name", "twitter:image", m.image)
  );
  if (m.jsonld) tags.push(["script", { type: "application/ld+json" },
    JSON.stringify({ "@context": "https://schema.org", "@graph": m.jsonld }).replace(/</g, "\\u003c")]);
  return tags;
}

const attr = s => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML for the server: goes between the seo markers in index.html. */
export function headHtml(m) {
  return [`<title>${attr(m.title)}</title>`, ...headTags(m).map(([tag, a, text]) => {
    const open = `<${tag} data-seo ${Object.entries(a).map(([k, v]) => `${k}="${attr(v)}"`).join(" ")}>`;
    return tag === "script" ? `${open}${text}</script>` : open;
  })].join("\n");
}

/** Browser side: replace every managed tag, so nothing from the previous route is left behind. */
export function applySeo(m) {
  document.title = m.title;
  document.head.querySelectorAll("[data-seo]").forEach(el => el.remove());
  for (const [tag, a, text] of headTags(m)) {
    const el = document.createElement(tag);
    el.setAttribute("data-seo", "");
    for (const [k, v] of Object.entries(a)) el.setAttribute(k, v);
    if (text) el.textContent = text;
    document.head.appendChild(el);
  }
}
