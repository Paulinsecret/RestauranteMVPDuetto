import { readFileSync, writeFileSync, rmSync, mkdirSync, cpSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(rootDir, 'src');
const distDir = resolve(rootDir, 'dist');

const dados = JSON.parse(readFileSync(resolve(rootDir, 'dados.json'), 'utf8'));

function resolveBaseUrl() {
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`.replace(/\/+$/, '');
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`.replace(/\/+$/, '');
  }
  return dados.siteUrl.replace(/\/+$/, '');
}

const baseUrl = resolveBaseUrl();

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function getByPath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc != null ? acc[key] : undefined), obj);
}

function interpolate(template, context, rawKeys = new Set()) {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, key) => {
    const val = key in context ? context[key] : getByPath(context, key);
    if (val === undefined) {
      throw new Error(`Chave ausente no template: {{${key}}}`);
    }
    return rawKeys.has(key) ? String(val) : escapeHtml(val);
  });
}

const HUB_ICONS = {
  delivery: `<svg viewBox="0 0 40 40"><path d="M10 15q1-3 5-3h10q5 0 6 4l2 14q0 2-3 2H11q-3 0-2-3Z"/><path d="M15 13q0-7 6-7t7 7M15 20q2-3 5 0t5 0m-8 5q2-3 5 0t5 0"/><path class="hub-icon-accent" d="m29 7 2-2m2 6 3-1"/></svg>`,
  cardapio: `<svg viewBox="0 0 40 40"><path d="M10 8q0-2 3-2h15q2 0 2 3v23q-2-2-5-1H11q-2 0-2-3Z"/><path d="M14 13q3-3 6 0t6 0m-12 6h12m-12 5h9m-12 7q2-3 5-2"/><path class="hub-icon-accent" d="M15 12q3 4 6 0"/></svg>`,
  maps: `<svg viewBox="0 0 40 40"><defs><linearGradient id="mapsIconGradient" x1="8" y1="8" x2="32" y2="31" gradientUnits="userSpaceOnUse"><stop stop-color="#4285F4"/><stop offset=".34" stop-color="#34A853"/><stop offset=".67" stop-color="#FBBC05"/><stop offset="1" stop-color="#EA4335"/></linearGradient></defs><path d="M20 34s-11-10-11-19a11 11 0 0 1 22 0c0 9-11 19-11 19Z"/><path d="M17 28q3 2 6 0"/><circle class="hub-icon-accent-fill" cx="20" cy="15" r="4"/><path class="hub-icon-accent" d="M6 34q5-3 10 0m9 0q5-3 10 0"/></svg>`,
  whatsapp: `<svg viewBox="0 0 40 40"><path d="M9 29 7 35l8-2q12 4 18-7 5-10-4-17T10 12Q5 20 9 29Z"/><path d="M14 15q1-3 3-1l3 4q1 1-2 3 3 5 7 6l2-3q1-1 2 0l3 2q2 2-1 4-7 3-15-6-5-6-2-9Z"/><path class="hub-icon-accent" d="m8 34 4-1"/></svg>`,
  instagram: `<svg viewBox="0 0 40 40"><defs><linearGradient id="instagramIconGradient" x1="7" y1="7" x2="34" y2="33" gradientUnits="userSpaceOnUse"><stop stop-color="#FEDA75"/><stop offset=".28" stop-color="#FA7E1E"/><stop offset=".56" stop-color="#D62976"/><stop offset=".78" stop-color="#962FBF"/><stop offset="1" stop-color="#4F5BD5"/></linearGradient></defs><path d="M12 7q-5 1-5 6l1 15q1 5 6 5l14-1q5-1 5-6l-1-13q-1-6-6-6Z"/><path d="M14 18q2-6 8-5t6 7q-1 6-7 6t-7-8Z"/><path class="hub-icon-accent-fill" d="M26 10q2-2 4 0t0 4q-3 2-4-1Z"/><path class="hub-icon-accent" d="M10 31q3 2 6 1"/></svg>`,
  site: `<svg viewBox="0 0 40 40"><path d="M10 31V12q0-3 3-3h14q3 0 3 3v19m-24 0h32M15 15h10m-10 5h8m-8 5h6"/><path class="hub-icon-accent" d="m27 4 1 3m5-1-2 3m5 2-3 1"/></svg>`
};

function resolveDestino(destino) {
  if (destino in dados.contato) {
    return dados.contato[destino];
  }
  return destino;
}

function renderHubLinks() {
  return dados.hub.links
    .map(item => {
      const href = escapeHtml(resolveDestino(item.destino));
      const variantClass = item.variante && item.variante !== 'default' ? ` hub-link--${item.variante}` : '';
      const targetAttrs = item.externo ? ` target="_blank" rel="noopener noreferrer"` : '';
      const ariaAttr = item.ariaLabel ? ` aria-label="${escapeHtml(item.ariaLabel)}"` : '';
      const iconSvg = HUB_ICONS[item.icone] || '';
      return `          <a class="hub-link${variantClass}" href="${href}"${targetAttrs}${ariaAttr}>
            <img class="hub-link-photo" src="${escapeHtml(item.thumb)}" width="480" height="320" alt="" aria-hidden="true">
            <span class="hub-link-shade" aria-hidden="true"></span>
            <span class="hub-link-label">${escapeHtml(item.rotulo)}</span>
            <span class="hub-icon" aria-hidden="true">${iconSvg}</span>
          </a>`;
    })
    .join('\n');
}

function renderPatrocinadores() {
  return dados.hub.patrocinadores
    .map((item, idx) => {
      const label = escapeHtml(item.nome || `Parceiro ${idx + 1}`);
      const inner = item.logo
        ? `<img src="${escapeHtml(item.logo)}" alt="${label}" loading="lazy">`
        : `<span class="hub-sponsor-placeholder">${label}</span>`;
      const content = item.url
        ? `<a class="hub-sponsor-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
        : inner;
      return `          <li class="hub-sponsor">${content}</li>`;
    })
    .join('\n');
}

function renderCategorias() {
  const ifoodHref = escapeHtml(dados.contato.ifoodUrl);
  return dados.categoriasCardapio
    .map(
      cat => `            <a class="panel" href="${ifoodHref}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(cat.ariaLabel)}">
              <img src="${escapeHtml(cat.imagem)}" loading="lazy" alt="">
              <h3>${escapeHtml(cat.titulo)}</h3>
              <span class="btn btn--light panel-cta">Ver no iFood</span>
            </a>`
    )
    .join('\n');
}

function renderRecomendacoes() {
  return dados.recomendacoes
    .map(rec => {
      const revClass = rec.reverso ? ' reverse' : '';
      return `      <article class="spread${revClass}" id="${escapeHtml(rec.id)}">
        <img loading="lazy" src="${escapeHtml(rec.imagem)}" alt="${escapeHtml(rec.alt)}">
        <div>
          <h3>${escapeHtml(rec.titulo)}</h3>
          <p>${escapeHtml(rec.descricao)}</p>
          <img class="doodle product-friend" src="${escapeHtml(rec.mascote)}" alt="" loading="lazy" aria-hidden="true">
        </div>
      </article>`;
    })
    .join('\n');
}

function renderHorarios() {
  return dados.horarios
    .map(h => {
      const attrs =
        h.abre != null && h.fecha != null
          ? ` data-day="${h.diaIndex}" data-opens="${h.abre}" data-closes="${h.fecha}"`
          : ` data-day="${h.diaIndex}"`;
      return `              <li${attrs}><span>${escapeHtml(h.dia)}</span><span>${escapeHtml(h.texto)}</span></li>`;
    })
    .join('\n');
}

function buildSchemaJson() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: dados.marca.nome,
    url: `${baseUrl}/`,
    image: `${baseUrl}/assets/og-cover.jpg`,
    servesCuisine: dados.marca.cozinha,
    telephone: dados.contato.telefoneSchema,
    address: {
      '@type': 'PostalAddress',
      streetAddress: `${dados.endereco.rua}, ${dados.endereco.bairro}`,
      addressLocality: dados.endereco.cidade,
      addressRegion: dados.endereco.uf,
      postalCode: dados.endereco.cep,
      addressCountry: dados.endereco.pais
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: dados.endereco.latitude,
      longitude: dados.endereco.longitude
    },
    hasMenu: dados.contato.ifoodUrl,
    sameAs: [dados.contato.instagramUrl, ...dados.contato.sameAsExtras]
  };
  return '  ' + JSON.stringify(schema);
}

const headTemplate = readFileSync(resolve(srcDir, 'partials/head-common.html'), 'utf8');
const ogImageUrl = `${baseUrl}/assets/og-cover.jpg`;

// Clean & recreate dist/
rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

// Copy static layers
cpSync(resolve(srcDir, 'assets'), resolve(distDir, 'assets'), { recursive: true });
cpSync(resolve(srcDir, 'css'), resolve(distDir, 'css'), { recursive: true });
cpSync(resolve(srcDir, 'js'), resolve(distDir, 'js'), { recursive: true });

// Build index.html (/)
const headSite = interpolate(headTemplate, {
  pageTitle: `${dados.marca.nome} | ${dados.marca.cozinha} em ${dados.endereco.bairro}, ${dados.endereco.cidade}`,
  pageDescription: dados.marca.descricaoSite,
  themeColor: '#f8f3e6',
  canonicalUrl: `${baseUrl}/`,
  ogTitle: `${dados.marca.slogan} | ${dados.marca.nome} ${dados.endereco.cidade}`,
  ogDescription: dados.marca.descricaoCurta,
  ogImageUrl
});

const indexTemplate = readFileSync(resolve(srcDir, 'index.html'), 'utf8');
const indexHtml = interpolate(
  indexTemplate,
  {
    ...dados,
    headCommon: headSite,
    schemaJson: buildSchemaJson(),
    categoriasHtml: renderCategorias(),
    recomendacoesHtml: renderRecomendacoes(),
    horariosHtml: renderHorarios()
  },
  new Set(['headCommon', 'schemaJson', 'categoriasHtml', 'recomendacoesHtml', 'horariosHtml'])
);
writeFileSync(resolve(distDir, 'index.html'), indexHtml, 'utf8');

// Build links.html (/links)
const headLinks = interpolate(headTemplate, {
  pageTitle: `Links | ${dados.marca.nome} ${dados.endereco.cidade}`,
  pageDescription: dados.marca.descricaoLinks,
  themeColor: '#411354',
  canonicalUrl: `${baseUrl}/links`,
  ogTitle: `${dados.marca.slogan} | Links da ${dados.marca.nome}`,
  ogDescription: dados.marca.descricaoLinks,
  ogImageUrl
});

const linksTemplate = readFileSync(resolve(srcDir, 'links.html'), 'utf8');
const linksHtml = interpolate(
  linksTemplate,
  {
    ...dados,
    headCommon: headLinks,
    hubLinksHtml: renderHubLinks(),
    patrocinadoresHtml: renderPatrocinadores()
  },
  new Set(['headCommon', 'hubLinksHtml', 'patrocinadoresHtml'])
);
writeFileSync(resolve(distDir, 'links.html'), linksHtml, 'utf8');

console.log(`Build concluído em dist/ (baseUrl: ${baseUrl})`);
