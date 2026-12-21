import { SITE } from './site';

/** JSON-LD 조립 함수 모음. 모든 URL 은 Astro.site 기준 절대 주소로 넘긴다. */
type LD = Record<string, unknown>;
const CTX = 'https://schema.org';

export const abs = (path: string, site: URL | undefined) => new URL(path, site).toString();

const publisher = (site: URL | undefined): LD => ({
  '@type': 'Organization',
  name: SITE.name,
  url: abs('/', site),
  logo: { '@type': 'ImageObject', url: abs('/icon-512.png', site) },
});

export function webSite(site: URL | undefined): LD {
  return { '@context': CTX, '@type': 'WebSite', name: SITE.name, url: abs('/', site), description: SITE.description, inLanguage: 'ko-KR', publisher: publisher(site) };
}

export function breadcrumb(site: URL | undefined, trail: { name: string; path: string }[]): LD {
  return {
    '@context': CTX,
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: abs(t.path, site) })),
  };
}

export function faqPage(faq: { q: string; a: string }[]): LD {
  return {
    '@context': CTX,
    '@type': 'FAQPage',
    mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

export function itemList(site: URL | undefined, name: string, items: { name: string; path: string }[], total?: number): LD {
  return {
    '@context': CTX,
    '@type': 'ItemList',
    name,
    numberOfItems: total ?? items.length,
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, url: abs(it.path, site) })),
  };
}

export function webPage(site: URL | undefined, o: { type?: string; name: string; description: string; path: string; dateModified?: string }): LD {
  return {
    '@context': CTX,
    '@type': o.type ?? 'WebPage',
    name: o.name,
    description: o.description,
    url: abs(o.path, site),
    inLanguage: 'ko-KR',
    ...(o.dateModified ? { dateModified: o.dateModified } : {}),
    isPartOf: { '@type': 'WebSite', name: SITE.name, url: abs('/', site) },
  };
}

export function article(
  site: URL | undefined,
  o: { headline: string; description: string; path: string; image: string; datePublished: string; dateModified?: string },
): LD {
  return {
    '@context': CTX,
    '@type': 'Article',
    headline: o.headline.slice(0, 110),
    description: o.description,
    image: [abs(o.image, site)],
    datePublished: o.datePublished,
    dateModified: o.dateModified ?? o.datePublished,
    inLanguage: 'ko-KR',
    mainEntityOfPage: { '@type': 'WebPage', '@id': abs(o.path, site) },
    author: { '@type': 'Organization', name: SITE.author, url: abs('/about/', site) },
    publisher: publisher(site),
  };
}

export function webApplication(site: URL | undefined, o: { name: string; description: string; path: string }): LD {
  return {
    '@context': CTX,
    '@type': 'WebApplication',
    name: o.name,
    description: o.description,
    url: abs(o.path, site),
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'All',
    inLanguage: 'ko-KR',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
  };
}

/** KST 날짜(YYYY-MM-DD) → ISO 8601 (+09:00) */
export const kstIso = (date: string, time = '00:00:00') => `${date}T${time}+09:00`;
