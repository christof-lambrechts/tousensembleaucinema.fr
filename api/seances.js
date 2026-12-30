// Programmation « Tous Ensemble au Cinéma ».
// Source 1 (prioritaire) : l'onglet public du tableau des inscriptions Google, publié en CSV (variable SHEET_CSV_URL).
//   Chaque nouvelle réponse au formulaire devient une fiche cinéma sur la page.
// Source 2 (secours) : le tableau de l'article Culture Relax (Strapi),
// cinémas placés sur la carte grâce à la base officielle des communes (geo.api.gouv.fr).
// Mise en cache 10 minutes par Vercel : une modification de l'article apparaît sur la page dans ce délai.
const LIENS = require('../data/liens.json');
// Liens par début de nom et de ville (clés qui commencent par « * »)
// Sites officiels vérifiés par Culture Relax (TEAC_2027_URL_cinemas.xlsx) : prioritaires
const SITES = require('../data/sites-cinemas.json');
const CORRECTIONS = require('../data/corrections.json').filter(x => x.nom);
const MOTS_VIDES = new Set(['cinema', 'cine', 'cinemas', 'le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'et', 'salle', 'espace', 'theatre', 'my']);
const motsNom = s => norm(s).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w && !MOTS_VIDES.has(w));
function siteOfficiel(c) {
  const cp = c.cpSource || c.cp || '', vv = norm(c.ville), vs = norm(c.villeSource);
  const cands = SITES.filter(x => (cp && x.cp === cp) || norm(x.ville) === vv || norm(x.ville) === vs);
  if (!cands.length) return null;
  const a = new Set(motsNom(c.nom));
  let best = null, score = 0;
  for (const x of cands) {
    const b = motsNom(x.nom), commun = b.filter(w => a.has(w) || [...a].some(y => y.length > 3 && (y.startsWith(w) || w.startsWith(y)))).length;
    const sc = commun / Math.max(1, Math.min(a.size, b.length));
    if (sc > score) { score = sc; best = x; }
  }
  if (best && score >= 0.5) return best.url;
  // un seul cinéma inscrit avec ce code postal : c'est lui
  const memeCp = cp ? cands.filter(x => x.cp === cp) : [];
  return memeCp.length === 1 ? memeCp[0].url : null;
}
const PREFIXES = Object.entries(LIENS).filter(([k, v]) => k.startsWith('*') && typeof v === 'string').map(([k, url]) => { const [n, v] = k.slice(1).split('|'); return { n, v, url }; });

const SLUG = 'tous-ensemble-au-cinema-revient-les-9-et-10-janvier-2027-pour-sa-deuxieme-edition';
const STRAPI = process.env.STRAPI_URL || 'https://strapi.culture-relax.org';
const REGIONS = {
  'auvergne rhone alpes': ['Auvergne-Rhône-Alpes', '84'], 'bourgogne franche comte': ['Bourgogne-Franche-Comté', '27'],
  'bretagne': ['Bretagne', '53'], 'centre val de loire': ['Centre-Val de Loire', '24'], 'corse': ['Corse', '94'],
  'grand est': ['Grand Est', '44'], 'hauts de france': ['Hauts-de-France', '32'], 'ile de france': ['Île-de-France', '11'],
  'normandie': ['Normandie', '28'], 'nouvelle aquitaine': ['Nouvelle-Aquitaine', '75'], 'occitanie': ['Occitanie', '76'],
  'pays de la loire': ['Pays de la Loire', '52'], "provence alpes cote d'azur": ["Provence-Alpes-Côte d'Azur", '93'],
};
const SHEET_CSV_URL = process.env.SHEET_CSV_URL || '';
const geoCache = new Map(); // garde les villes déjà placées tant que la fonction reste active

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[-’]/g, m => (m === '-' ? ' ' : "'")).replace(/\s+/g, ' ').trim();
const decode = s => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&rsquo;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
// Noms écrits en capitales : remis en casse normale (« GRAND ECRAN VICHY » → « Grand Ecran Vichy »)
const pretty = s => (/[a-zà-ÿ]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s'’-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()));

async function geocode(ville, codeRegion) {
  const key = norm(ville) + '|' + codeRegion;
  if (geoCache.has(key)) return geoCache.get(key);
  const ask = async withRegion => {
    const nomCommune = ville.replace(/-/g, ' ').replace(/\bste\b\.?/i, 'Sainte').replace(/\bst\b\.?/i, 'Saint');
    const u = `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(nomCommune)}&fields=nom,codesPostaux,centre&boost=population&limit=1${withRegion && codeRegion ? '&codeRegion=' + codeRegion : ''}`;
    const r = await fetch(u); const j = await r.json(); return j && j[0];
  };
  let c = null;
  try { c = (await ask(true)) || (await ask(false)); } catch (e) { c = null; }
  const out = c && c.centre ? { ville: c.nom, cp: (c.codesPostaux || [''])[0], lat: c.centre.coordinates[1], lng: c.centre.coordinates[0] } : null;
  geoCache.set(key, out);
  return out;
}

// Lecture CSV (guillemets, retours à la ligne dans les cellules)
function parseCSV(txt) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"' && txt[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

// Onglet public du tableau : colonnes reconnues par leur intitulé (l'ordre importe peu).
// Seules les colonnes publiques sont lues ; les coordonnées des responsables ne doivent pas figurer dans cet onglet.
// Accepte le lien « Publier sur le Web » (CSV ou page web) ou le lien d'édition de l'onglet
function lienCSV(u) {
  const m = u.match(/docs\.google\.com\/spreadsheets\/d\/(e\/)?([^/]+)\/([a-z]+)/i);
  if (!m) return u;
  const gid = (u.match(/gid=(\d+)/) || [])[1];
  if (m[1]) return `https://docs.google.com/spreadsheets/d/e/${m[2]}/pub?output=csv${gid ? '&single=true&gid=' + gid : ''}`;
  return `https://docs.google.com/spreadsheets/d/${m[2]}/export?format=csv${gid ? '&gid=' + gid : ''}`;
}

async function lignesTableau() {
  const txt = await (await fetch(lienCSV(SHEET_CSV_URL), { redirect: 'follow' })).text();
  if (/^\s*<(!doctype|html)/i.test(txt)) throw new Error(/accounts\.google|ServiceLogin|signin/i.test(txt) ? 'le tableau demande une connexion Google : publier l’onglet Site sur le Web (format CSV)' : 'le lien renvoie une page web et non un fichier CSV : publier l’onglet Site sur le Web au format CSV');
  const [tete, ...data] = parseCSV(txt);
  const h = tete.map(norm);
  const col = (...mots) => h.findIndex(x => mots.some(m => x.includes(m)));
  const C = { region: col('region'), nom: col('nom de votre cinema', 'nom du cinema'), rue: col('rue', 'adresse'), cp: col('code postal'), ville: col('ville'),
    participe: col('je participe'), jour: col('jour'), heure: col('horaire', 'heure'), film: col('film'), pmr: col('pmr'), site: col('site', 'lien', 'reservation'), afficher: col('afficher', 'valide') };
  if (C.nom < 0 || C.ville < 0 || C.jour < 0) throw new Error('Colonnes du tableau non reconnues : ' + tete.slice(0, 14).map(x => String(x).split('\n')[0].slice(0, 40)).join(' | ') + ' (' + data.length + ' lignes)');
  const v = (r, k) => (C[k] >= 0 ? String(r[C[k]] || '').trim() : '');
  return data
    .filter(r => v(r, 'nom') && (C.participe < 0 || /^oui/i.test(v(r, 'participe'))) && !/^non/i.test(v(r, 'afficher')))
    .map(r => ({ region: v(r, 'region'), nom: v(r, 'nom'), ville: v(r, 'ville'), cp: v(r, 'cp').replace(/\D/g, '').padStart(5, '0').slice(0, 5), rue: v(r, 'rue'),
      date: v(r, 'jour'), heure: v(r, 'heure'), film: v(r, 'film').replace(/\s+:\s+/, ' : '), pmr: /^oui/i.test(v(r, 'pmr')) ? true : (/^non/i.test(v(r, 'pmr')) ? false : null), site: v(r, 'site') }));
}

async function lignesArticle() {
  const r = await fetch(`${STRAPI}/api/articles?filters[slug][$eq]=${SLUG}&fields[0]=editor&fields[1]=updatedAt`);
  const j = await r.json();
  const art = j && j.data && j.data[0] && j.data[0].attributes;
  if (!art || !art.editor) throw new Error('Article introuvable');
  const rows = [...art.editor.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => decode(c[1])))
    .filter(c => c.length >= 6 && /janvier/i.test(c[3]))
    .map(([region, nom, ville, date, heure, film]) => ({ region, nom, ville, cp: '', rue: '', date, heure, film, pmr: null, site: '' }));
  return { rows, maj: art.updatedAt };
}

module.exports = async (req, res) => {
  try {
    let rows, source = `https://culture-relax.org/post/${SLUG}`, maj = null, tableau = SHEET_CSV_URL ? 'configuré' : 'non configuré';
    if (SHEET_CSV_URL) {
      try { rows = await lignesTableau(); source = 'tableau des inscriptions'; tableau = 'ok, ' + rows.length + ' lignes'; } catch (e) { rows = null; tableau = 'erreur : ' + String(e.message || e); }
    }
    if (!rows || !rows.length) { const a = await lignesArticle(); rows = a.rows; maj = a.maj; }

    const cinemas = [];
    for (const { region, nom: nomBrut, ville: villeBrute, cp, rue, date, heure, film, pmr, site } of rows) {
      const [regionNom, codeRegion] = REGIONS[norm(region).replace(/'/g, "'")] || [region, ''];
      let ville = villeBrute;
      const mobile = nomBrut.match(/^Cin[ée]mobile\s*-\s*(.+)$/i); // le Cinémobile s'arrête dans la commune citée dans son nom
      if (mobile) ville = mobile[1];
      if (/quend/i.test(villeBrute)) ville = 'Quend';
      const nom = pretty(nomBrut);
      const s = { jour: /dimanche/i.test(date) ? 'dim' : 'sam', heure: (heure.match(/\d{1,2}[:h]\d{2}/) || [heure])[0].replace('h', ':').padStart(5, '0'), film: pretty(film) };
      // Même cinéma écrit deux fois de façon proche (« Megarama Chalon » / « Mégarama ») : regroupé
      let c = cinemas.find(x => norm(x.villeSource) === norm(ville) && (norm(x.nom).includes(norm(nom)) || norm(nom).includes(norm(x.nom))));
      if (!c) { c = { nom, villeSource: ville, cpSource: cp, rue: pretty(rue), region: regionNom, codeRegion, site, pmr, seances: [] }; cinemas.push(c); }
      else { if (nom.length > c.nom.length) c.nom = nom; if (!c.site && site) c.site = site; if (c.pmr == null) c.pmr = pmr; }
      if (!c.seances.some(x => x.jour === s.jour && x.heure === s.heure && x.film === s.film)) c.seances.push(s);
    }

    // Toutes les villes en une seule requête (géocodage groupé de la Base adresse nationale)
    const cle = c => norm(c.villeSource) + '|' + (c.cpSource || '');
    const villes = [...new Map(cinemas.map(c => [cle(c), c])).values()].filter(c => !geoCache.has(cle(c)));
    if (villes.length) {
      try {
        const csv = 'ville,cp\n' + villes.map(c => '"' + c.villeSource.replace(/"/g, '') + '",' + (c.cpSource || '')).join('\n');
        const fd = new FormData();
        fd.append('data', new Blob([csv], { type: 'text/csv' }), 'villes.csv');
        fd.append('columns', 'ville');
        fd.append('postcode', 'cp');
        fd.append('result_type', 'municipality');
        const out = await (await fetch('https://api-adresse.data.gouv.fr/search/csv/', { method: 'POST', body: fd })).text();
        const lignes = out.trim().split(/\r?\n/);
        const tete = lignes.shift().split(',');
        const col = k => tete.indexOf(k);
        for (const l of lignes) {
          const cells = []; let cur = '', q = false;
          for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { cells.push(cur); cur = ''; } else cur += ch; }
          cells.push(cur);
          const score = parseFloat(cells[col('result_score')]);
          if (score >= 0.5 && cells[col('latitude')]) geoCache.set(norm(cells[0]) + '|' + (cells[1] || ''), { ville: cells[col('result_city')] || cells[0], cp: cells[col('result_postcode')] || '', lat: +cells[col('latitude')], lng: +cells[col('longitude')], ctx: cells[col('result_context')] || '' });
        }
      } catch (e) { /* repli ville par ville ci-dessous */ }
    }

    await Promise.all(cinemas.map(async (c, i) => {
      // Homonymes (deux communes du même nom) : on garde le résultat groupé seulement s'il est dans la bonne région
      // et seulement si la commune trouvée porte bien le nom demandé (« Le Pontet » ne doit pas donner « Lambesc »)
      const brut = geoCache.get(cle(c));
      const nomOk = x => { const a = norm(x.ville).replace(/\bst\b/g, 'saint'), b = norm(c.villeSource).replace(/\bst\b/g, 'saint'); return a === b || a.startsWith(b + ' ') || b.startsWith(a + ' '); };
      let g = brut && (c.cpSource ? brut.cp === c.cpSource || norm(brut.ctx).includes(norm(c.region)) : norm(brut.ctx).includes(norm(c.region))) && nomOk(brut) ? brut : null;
      if (!g) g = await geocode(c.villeSource, c.codeRegion);
      if (!g && brut && nomOk(brut)) g = brut;
      if (g) { g = { ...g }; delete g.ctx; }
      c.id = 'c' + i;
      Object.assign(c, g || { ville: pretty(c.villeSource), cp: '', lat: null, lng: null });
      // Fiche complémentaire du cinéma (data/liens.json) : un lien, ou { url, lat, lng } pour le placer précisément
      let fiche = LIENS[norm(c.nom) + '|' + norm(c.ville)] || LIENS[norm(c.nom) + '|' + norm(c.villeSource)] || null;
      if (typeof fiche === 'string') fiche = { url: fiche };
      if (!fiche || !fiche.url) {
        const nn = norm(c.nom), vv = norm(c.ville), vs = norm(c.villeSource);
        const p = PREFIXES.find(x => nn.startsWith(x.n) && (vv.startsWith(x.v) || vs.startsWith(x.v)));
        if (p) fiche = Object.assign({}, fiche || {}, { url: p.url });
      }
      // Lien du cinéma : colonne « site » du tableau, sinon data/liens.json
      const site = /^https?:\/\//i.test(c.site || '') ? c.site : (c.site && /\./.test(c.site) ? 'https://' + c.site.replace(/^\/+/, '') : '');
      c.url = site || siteOfficiel(c) || (fiche && fiche.url) || null;
      if (fiche && fiche.lat != null) { c.lat = fiche.lat; c.lng = fiche.lng; }
      // Corrections envoyées directement par un cinéma : prioritaires sur tout le reste
      const corr = CORRECTIONS.find(x => norm(c.nom).includes(norm(x.nom)) && (!x.cp || (c.cpSource || c.cp) === x.cp));
      if (corr) { if (corr.url) c.url = corr.url; if (corr.rue) c.rue = corr.rue; if (corr.lat != null) { c.lat = corr.lat; c.lng = corr.lng; } }
      const ordre = s => (s.jour === 'sam' ? '0' : '1') + s.heure;
      c.seances.sort((a, b) => ordre(a).localeCompare(ordre(b)));
      if (c.cpSource) c.cp = c.cpSource;
      if (!c.rue) delete c.rue;
      if (c.pmr == null) delete c.pmr;
      delete c.villeSource; delete c.codeRegion; delete c.cpSource; delete c.site;
    }));

    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=86400');
    res.status(200).json({ source, tableau, majArticle: maj, cinemas });
  } catch (e) {
    res.setHeader('Cache-Control', 's-maxage=60');
    res.status(502).json({ erreur: String(e.message || e) });
  }
};
