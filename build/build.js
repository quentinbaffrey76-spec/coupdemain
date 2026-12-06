#!/usr/bin/env node
/* Générateur du site Coup de Main.
   Lit contenu.json (modifié depuis l'admin Pages CMS) et donnees/communes.json,
   puis fabrique des pages HTML statiques dans dist/ : Google lit tout le contenu
   directement, sans attendre le JavaScript (meilleur référencement).
   Lancé automatiquement par GitHub à chaque modification (.github/workflows/deploy.yml).
   En local, pour tester sur http://localhost : BASE=/ node build/build.js            */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const RACINE = path.resolve(__dirname, "..");
const SORTIE = path.join(RACINE, "dist");
const lireJSON = f => JSON.parse(fs.readFileSync(path.join(RACINE, f), "utf8"));
const C = lireJSON("contenu.json");
const GEO = lireJSON("donnees/communes.json");

/* ───────────── Outils ───────────── */
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const txt = (v, defaut = "") => (typeof v === "string" && v.trim() ? v.trim() : defaut);
const slugifier = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "service";
const slugSur = (s, repli) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(s || "")) ? String(s) : slugifier(repli));
const aChiffrer = o => !o || o.aChiffrer === true || o.prix === null || o.prix === undefined || o.prix === "" || isNaN(Number(o.prix));
const euros = n => `${Math.round(Number(n))} €`;
const urlHttps = u => { try { const x = new URL(String(u || "").trim()); return x.protocol === "https:" ? x : null; } catch { return null; } };
const cheminImage = p => String(p || "").replace(/^\/+/, "");
const imageSure = p => /^[\w\-./]+\.(jpe?g|png|webp|gif|avif)$/i.test(cheminImage(p)) && !cheminImage(p).includes("..");
const couper = (t, max) => { t = String(t).replace(/\s+/g, " ").trim(); if (t.length <= max) return t; const c = t.slice(0, max - 1); return c.slice(0, c.lastIndexOf(" ")).replace(/[,;:\s]+$/, "") + "…"; };
const jsonScript = o => JSON.stringify(o).replace(/</g, "\\u003c").replace(new RegExp("\\u2028", "g"), "\\u2028").replace(new RegExp("\\u2029", "g"), "\\u2029");
const empreinte = f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex").slice(0, 10);

/* ───────────── Réglages ───────────── */
const cfg = C.config || {};
const NOM = txt(cfg.nomService, "Coup de Main");
const PRENOM = txt(cfg.prenom, "Quentin");
const NOM_COMPLET = txt(cfg.nomComplet, PRENOM);
const VILLE = txt(cfg.ville, "Saint-Ouen-du-Breuil");
const VILLE_H = `<span class="insecable">${esc(VILLE)}</span>`;   // pour les titres : pas de retour à la ligne au milieu du nom
const CP = /^\d{5}$/.test(txt(cfg.codePostal)) ? txt(cfg.codePostal) : "76890";
const DEPT_NUM = CP.slice(0, 2);
const DEPT = txt(cfg.departement, "Seine-Maritime");
const RAYON = txt(cfg.rayon, "20 km");
const RAYON_KM = parseFloat(RAYON.replace(",", ".")) || 20;
const DISPOS = txt(cfg.disponibilites);
const TEL = txt(cfg.telephone);
const TEL_NUM = TEL.replace(/[^\d+]/g, "");
const TEL_INTER = "+" + TEL_NUM.replace(/^\+/, "").replace(/^0/, "33");
const EMAIL = /^[^\s@<>"'()]+@[^\s@<>"'()]+\.[a-z]{2,}$/i.test(txt(cfg.email)) ? txt(cfg.email) : "";
const SIRET = /^[\d ]{9,20}$/.test(txt(cfg.siret)) ? txt(cfg.siret) : "";
const TARIF_PLUS = txt(String(cfg.tarifTempsEnPlus ?? ""), "15");
const SITE_URL = urlHttps(cfg.adresseSite) || new URL("https://quentinbaffrey76-spec.github.io/coupdemain/");
const SITE = SITE_URL.origin + SITE_URL.pathname.replace(/\/*$/, "/");            // adresse publique, finit par « / »
const BASE = (process.env.BASE || SITE_URL.pathname).replace(/\/*$/, "/");         // chemin des liens internes
const FORM_URL = urlHttps(cfg.adresseFormulaire);
const FORM_ORIGINE = FORM_URL ? FORM_URL.origin : "";
const GOOGLE = (() => { const v = txt(cfg.googleVerification); const m = v.match(/content=["']?([\w-]+)/); const c = m ? m[1] : v; return /^[\w-]{10,100}$/.test(c) ? c : ""; })();
const ANNEE = new Date().getFullYear();
const AUJOURDHUI = new Date().toISOString().slice(0, 10);
const VARIABLES = { ville: VILLE, rayon: RAYON, disponibilites: DISPOS, tarifTempsEnPlus: TARIF_PLUS, prenom: PRENOM, telephone: TEL, nom: NOM };
const remplir = t => String(t || "").replace(/\{(\w+)\}/g, (m, k) => (k in VARIABLES ? VARIABLES[k] : m));
const lien = (chemin = "") => BASE + chemin;
const absolu = (chemin = "") => SITE + chemin;

/* ───────────── Contenu ───────────── */
const CATEGORIES = { jardin: "Jardin", nettoyage: "Nettoyage", maison: "Maison", animaux: "Animaux", quotidien: "Au quotidien" };
const nettoyerQuestion = q => ({
  q: txt(q.q, "Question"),
  multiplie: q.multiplie === true,
  options: q.options.map(o => ({ texte: txt(o.texte, "—"), prix: aChiffrer(o) ? 0 : Number(o.prix), aChiffrer: aChiffrer(o), kmMax: Number(o.kmMax) || null })),
});
const questionValide = q => q && Array.isArray(q.options) && q.options.length > 0;

const DEPLACEMENT = C.deplacement && questionValide(C.deplacement) ? nettoyerQuestion(C.deplacement) : null;

const slugsVus = new Set(), idsVus = new Set();
const unique = (base, vus) => { let v = base, i = 2; while (vus.has(v)) v = `${base}-${i++}`; vus.add(v); return v; };
const SERVICES = (Array.isArray(C.services) ? C.services : []).filter(s => s && txt(s.titre)).map(s => {
  const questions = (Array.isArray(s.questions) ? s.questions : []).filter(questionValide).map(nettoyerQuestion);
  let somme = 0, facteur = 1;
  for (const q of questions) {
    const possibles = q.options.filter(o => !o.aChiffrer).map(o => o.prix);
    if (!possibles.length) { somme = null; break; }
    if (q.multiplie) facteur *= Math.min(...possibles); else somme += Math.min(...possibles);
  }
  return {
    id: unique(slugSur(s.id, s.titre), idsVus),
    slug: unique(slugSur(s.slug, s.titre), slugsVus),
    titre: txt(s.titre),
    categorie: CATEGORIES[s.categorie] ? s.categorie : "maison",
    icone: /^[a-z]+$/.test(String(s.icone || "")) ? s.icone : "bulle",
    texte: txt(s.texte),
    description: txt(s.description, txt(s.texte)),
    inclus: (Array.isArray(s.inclus) ? s.inclus : []).map(i => txt(typeof i === "string" ? i : i && i.texte)).filter(Boolean),
    sansDeplacement: s.sansDeplacement === true,
    questions,
    prixMin: somme === null || !questions.length ? null : Math.round(somme * facteur),
  };
});
const FAQ = (Array.isArray(C.faq) ? C.faq : []).filter(f => f && txt(f.question) && txt(f.reponse))
  .map(f => ({ question: remplir(f.question), reponse: remplir(f.reponse) }));
const CRENEAUX = (Array.isArray(C.creneaux) ? C.creneaux : []).map(c => txt(typeof c === "string" ? c : c && c.texte)).filter(Boolean);
const REALISATIONS = (Array.isArray(C.realisations) ? C.realisations : []).filter(r => r && imageSure(r.avant) && imageSure(r.apres));
const AVIS = (Array.isArray(C.avis) ? C.avis : []).filter(a => a && txt(a.texte) && txt(a.nom));
const PHOTO_PROFIL = imageSure(cfg.photoProfil) ? cheminImage(cfg.photoProfil) : "";
const COMMUNES = (Array.isArray(GEO.communes) ? GEO.communes : []).filter(c => c && txt(c.nom) && isFinite(c.km));
const GRANDES_VILLES = COMMUNES.filter(c => c.population >= 1500 && c.nom !== VILLE).sort((a, b) => a.km - b.km).slice(0, 6).map(c => c.nom);

const etiquettePrix = (q, o, base, deplacement) => {
  if (o.aChiffrer) return "sur devis";
  if (q.multiplie) return `× ${o.prix}`;
  if (deplacement) return o.prix > 0 ? `+ ${euros(o.prix)}` : "offert";
  if (base) return euros(o.prix);
  return o.prix > 0 ? `+ ${euros(o.prix)}` : "";
};

/* ───────────── Icônes (dessinées en traits, style Lucide, licence ISC) ───────────── */
const SYMBOLES = {
  patte: '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.05Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>',
  maison: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  herbe: '<path d="M2 21h20"/><path d="M5 21c0-4 .6-7.5 2.5-10"/><path d="M9.5 21c0-5.5.4-10 2.5-14"/><path d="M14.5 21c0-5.5-.4-10-2.5-14"/><path d="M19 21c0-4-.6-7.5-2.5-10"/>',
  ciseaux: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  gouttes: '<path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z"/><path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"/>',
  pousse: '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
  pelle: '<path d="M2 22v-5l5-5 5 5-5 5z"/><path d="M9.5 14.5 16 8"/><path d="m17 2 5 5-.5.5a3.53 3.53 0 0 1-5 0a3.53 3.53 0 0 1 0-5L17 2"/>',
  camion: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  canape: '<path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M4 18v2"/><path d="M20 18v2"/>',
  carton: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  feuille: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  voiture: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  sac: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  bulle: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  tel: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  sms: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  fleche: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  retour: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  lieu: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  horloge: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  etiquette: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1"/>',
  eclair: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  bouclier: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  calendrier: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  portefeuille: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  fermer: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  etoile: '<path d="M11.5 2.3a.5.5 0 0 1 .9 0l2.3 4.7a2 2 0 0 0 1.5 1.1l5.2.8a.5.5 0 0 1 .3.9l-3.8 3.7a2 2 0 0 0-.6 1.8l.9 5.2a.5.5 0 0 1-.8.5l-4.6-2.5a2 2 0 0 0-1.9 0l-4.6 2.5a.5.5 0 0 1-.8-.5l.9-5.2a2 2 0 0 0-.6-1.8L2.3 9.8a.5.5 0 0 1 .3-.9l5.2-.8a2 2 0 0 0 1.5-1.1z"/>',
  main: '<path d="M18 11V6a2 2 0 0 0-4 0v1"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
};
const SPRITE = `<svg class="sprite" aria-hidden="true" focusable="false">${Object.entries(SYMBOLES).map(([n, d]) => `<symbol id="i-${n}" viewBox="0 0 24 24">${d}</symbol>`).join("")}</svg>`;
const ico = (nom, cls = "ico") => `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#i-${SYMBOLES[nom] ? nom : "bulle"}"/></svg>`;

/* ───────────── Morceaux communs ───────────── */
const fichiersPublics = path.join(RACINE, "public");
const V_CSS = empreinte(path.join(fichiersPublics, "site.css"));
const V_JS = empreinte(path.join(fichiersPublics, "site.js"));
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data:",
  `connect-src 'self'${FORM_ORIGINE ? " " + FORM_ORIGINE : ""}`,
  `form-action 'self'${FORM_ORIGINE ? " " + FORM_ORIGINE : ""}`,
  "base-uri 'none'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

function tete({ titre, description, chemin, robots, jsonld = [], type = "website" }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${esc(CSP)}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(titre)}</title>
<meta name="description" content="${esc(description)}">
${robots ? `<meta name="robots" content="${esc(robots)}">` : `<link rel="canonical" href="${esc(absolu(chemin))}">`}
${GOOGLE ? `<meta name="google-site-verification" content="${esc(GOOGLE)}">` : ""}
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(NOM)}">
<meta property="og:locale" content="fr_FR">
<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(absolu(chemin))}">
<meta property="og:image" content="${esc(absolu("og.png"))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`${NOM} · petits travaux et services à ${VILLE}`)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0f3324">
<meta name="format-detection" content="telephone=no">
<link rel="icon" href="${lien("favicon.svg")}" type="image/svg+xml">
<link rel="icon" href="${lien("icone-192.png")}" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="${lien("apple-touch-icon.png")}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;display=swap">
<link rel="stylesheet" href="${lien("site.css")}?v=${V_CSS}">
<script src="${lien("site.js")}?v=${V_JS}" defer></script>
${jsonld.map(j => `<script type="application/ld+json">${jsonScript(j)}</script>`).join("\n")}
</head>`.replace(/\n{2,}/g, "\n");
}

function entete(avecDevis) {
  const devis = avecDevis ? "#devis" : lien("#devis");
  return `<a class="aller-contenu" href="#contenu">Aller au contenu</a>
<header class="entete" id="entete">
  <div class="conteneur entete-in">
    <a class="logo" href="${lien()}" aria-label="${esc(NOM)}, accueil">
      <span class="logo-marque" aria-hidden="true">${ico("main")}</span>
      <span class="logo-texte">${esc(NOM)}<small>${esc(VILLE)}</small></span>
    </a>
    <nav class="nav" id="nav" aria-label="Menu principal">
      <a href="${lien("#services")}">Services</a>
      <a href="${devis}">Tarifs</a>
      <a href="${lien("#zone")}">Zone</a>
      <a href="${lien("#apropos")}">Qui suis-je</a>
      <a href="${lien("#faq")}">Questions</a>
      <a class="nav-tel" href="tel:${esc(TEL_NUM)}">${ico("tel")}${esc(TEL)}</a>
    </nav>
    <div class="entete-actions">
      <a class="entete-tel" href="tel:${esc(TEL_NUM)}">${ico("tel")}<span>${esc(TEL)}</span></a>
      <a class="btn btn-principal btn-petit" href="${devis}">Devis gratuit</a>
      <button class="burger" type="button" aria-controls="nav" aria-expanded="false" aria-label="Ouvrir le menu">${ico("menu", "ico ico-menu")}${ico("fermer", "ico ico-fermer")}</button>
    </div>
  </div>
</header>`;
}

function pied(avecDevis) {
  const devis = avecDevis ? "#devis" : lien("#devis");
  return `<footer class="pied">
  <div class="conteneur pied-grille">
    <div class="pied-marque">
      <a class="logo logo-clair" href="${lien()}"><span class="logo-marque" aria-hidden="true">${ico("main")}</span><span class="logo-texte">${esc(NOM)}<small>${esc(VILLE)}</small></span></a>
      <p>Petits travaux et services à domicile pour les particuliers, à ${esc(VILLE)} (${esc(CP)}) et dans un rayon de ${esc(RAYON)} en ${esc(DEPT)}.</p>
      <a class="pied-tel" href="tel:${esc(TEL_NUM)}">${ico("tel")}${esc(TEL)}</a>
      ${EMAIL ? `<a class="pied-tel" href="mailto:${esc(EMAIL)}">${ico("mail")}${esc(EMAIL)}</a>` : ""}
      ${DISPOS ? `<p class="pied-dispo">${ico("horloge")}${esc(DISPOS)}</p>` : ""}
    </div>
    <nav class="pied-col" aria-label="Services">
      <p class="pied-titre">Services</p>
      <ul>${SERVICES.map(s => `<li><a href="${lien(`services/${s.slug}/`)}">${esc(s.titre)}</a></li>`).join("")}</ul>
    </nav>
    <nav class="pied-col" aria-label="Informations">
      <p class="pied-titre">Infos</p>
      <ul>
        <li><a href="${devis}">Calculer mon prix</a></li>
        <li><a href="${lien("#zone")}">Zone d'intervention</a></li>
        <li><a href="${lien("#apropos")}">Qui suis-je</a></li>
        <li><a href="${lien("#faq")}">Questions fréquentes</a></li>
        <li><a href="${lien("mentions-legales/")}">Mentions légales et confidentialité</a></li>
      </ul>
    </nav>
  </div>
  <div class="conteneur pied-bas">
    <p>© ${ANNEE} ${esc(NOM)} · ${esc(NOM_COMPLET)}${SIRET ? ` · Micro-entreprise, SIRET ${esc(SIRET)}` : ""}</p>
    <a class="lien-admin" href="${lien("admin/")}" rel="nofollow">Espace admin</a>
  </div>
</footer>
<nav class="barre-mobile" id="barre-mobile" aria-label="Contact rapide">
  <a class="btn btn-contour" href="tel:${esc(TEL_NUM)}">${ico("tel")}Appeler</a>
  <a class="btn btn-principal" href="${devis}">Mon prix en 2 min</a>
</nav>`;
}

const donneesDevis = serviceDefaut => `<script type="application/json" id="donnees">${jsonScript({
  prenom: PRENOM,
  telephone: TEL,
  telInter: TEL_INTER.replace("+", ""),
  formulaire: FORM_URL ? FORM_URL.href : "",
  confidentialite: lien("mentions-legales/#donnees"),
  serviceDefaut: serviceDefaut || "",
  deplacement: DEPLACEMENT,
  ville: VILLE,
  creneaux: CRENEAUX,
  services: SERVICES.map(s => ({ id: s.id, titre: s.titre, icone: s.icone, sansDeplacement: s.sansDeplacement, prixMin: s.prixMin, questions: s.questions })),
  communes: COMMUNES.map(c => [c.nom, c.km]),
})}</script>`;

function page(o) {
  return `${tete(o)}
<body class="${o.classe || ""}">
${SPRITE}
${entete(o.devis)}
<main id="contenu">
${o.contenu}
</main>
${pied(o.devis)}
${o.devis ? donneesDevis(o.serviceDefaut) : ""}
</body>
</html>
`;
}

/* ───────────── Blocs réutilisés ───────────── */
const sectionTete = (surTitre, titre, chapo, id) => `<div class="section-tete">
      <p class="sur-titre">${esc(surTitre)}</p>
      <h2${id ? ` id="${id}"` : ""}>${titre}</h2>
      ${chapo ? `<p class="section-chapo">${chapo}</p>` : ""}
    </div>`;

const prixDes = s => (s.prixMin != null ? `<span class="prix">dès <b>${euros(s.prixMin)}</b></span>` : `<span class="prix"><b>Sur devis</b></span>`);

const carteService = (s, titreNiveau = "h3") => `<li class="carte-service" data-categorie="${s.categorie}">
        <a href="${lien(`services/${s.slug}/`)}">
          <span class="pastille-ico">${ico(s.icone)}</span>
          <${titreNiveau}>${esc(s.titre)}</${titreNiveau}>
          <p>${esc(s.texte)}</p>
          <span class="carte-pied">${prixDes(s)}<span class="carte-lien">Voir le détail${ico("fleche")}</span></span>
        </a>
      </li>`;

function blocDevis(serviceDefaut) {
  return `<section class="section section-devis" id="devis" aria-labelledby="devis-titre">
  <div class="conteneur">
    ${sectionTete("Devis gratuit et immédiat", "Votre prix en 2 minutes", `Répondez à quelques questions, le prix s'affiche tout de suite. ${esc(PRENOM)} vous le confirme avant de commencer : pas de surprise.`, "devis-titre")}
    <div class="devis" id="devis-app"${serviceDefaut ? ` data-service="${esc(serviceDefaut)}"` : ""}>
      <noscript><p class="devis-noscript">Le calculateur a besoin de JavaScript. Appelez ou envoyez un SMS au <a href="tel:${esc(TEL_NUM)}">${esc(TEL)}</a> : je vous donne votre prix tout de suite.</p></noscript>
    </div>
  </div>
</section>`;
}

function blocFAQ(liste, titre = "Questions fréquentes") {
  if (!liste.length) return "";
  return `<section class="section" id="faq" aria-labelledby="faq-titre">
  <div class="conteneur conteneur-etroit">
    ${sectionTete("Questions", esc(titre), "", "faq-titre")}
    <div class="faq">
      ${liste.map(f => `<details class="faq-item">
        <summary><span>${esc(f.question)}</span>${ico("plus")}</summary>
        <div class="faq-reponse"><p>${esc(f.reponse)}</p></div>
      </details>`).join("\n      ")}
    </div>
  </div>
</section>`;
}

const blocAppel = (avecDevis) => `<section class="appel" aria-labelledby="appel-titre">
  <div class="conteneur appel-in">
    <div>
      <h2 id="appel-titre">Besoin d'un coup de main ?</h2>
      <p>Prix immédiat en ligne, ou appelez directement ${esc(PRENOM)}. ${DISPOS ? `Disponible ${esc(DISPOS.charAt(0).toLowerCase() + DISPOS.slice(1))}.` : ""}</p>
    </div>
    <div class="appel-actions">
      <a class="btn btn-accent btn-grand" href="${avecDevis ? "#devis" : lien("#devis")}">Calculer mon prix${ico("fleche")}</a>
      <a class="btn btn-clair btn-grand" href="tel:${esc(TEL_NUM)}">${ico("tel")}${esc(TEL)}</a>
    </div>
  </div>
</section>`;

/* ───────────── Données structurées (Google) ───────────── */
const entreprise = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "@id": absolu("#entreprise"),
  name: NOM,
  description: `Petits travaux et services à domicile pour les particuliers à ${VILLE} et alentours : jardin, nettoyage haute pression, déménagement, courses, garde et promenade d'animaux. Prix fixe à la tâche.`,
  url: SITE,
  telephone: TEL_INTER,
  ...(EMAIL ? { email: EMAIL } : {}),
  image: absolu("og.png"),
  logo: absolu("icone-512.png"),
  priceRange: "€",
  currenciesAccepted: "EUR",
  paymentAccepted: "Espèces, virement",
  address: { "@type": "PostalAddress", addressLocality: VILLE, postalCode: CP, addressRegion: "Normandie", addressCountry: "FR" },
  geo: { "@type": "GeoCoordinates", latitude: GEO.centre && GEO.centre.lat, longitude: GEO.centre && GEO.centre.lon },
  areaServed: [
    { "@type": "GeoCircle", geoMidpoint: { "@type": "GeoCoordinates", latitude: GEO.centre && GEO.centre.lat, longitude: GEO.centre && GEO.centre.lon }, geoRadius: Math.round(RAYON_KM * 1000) },
    ...[VILLE, ...GRANDES_VILLES].map(n => ({ "@type": "City", name: n })),
  ],
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Services",
    itemListElement: SERVICES.map(s => ({
      "@type": "Offer",
      itemOffered: { "@type": "Service", name: s.titre, url: absolu(`services/${s.slug}/`) },
      ...(s.prixMin != null ? { priceSpecification: { "@type": "PriceSpecification", minPrice: s.prixMin, priceCurrency: "EUR" } } : {}),
    })),
  },
};
const siteWeb = { "@context": "https://schema.org", "@type": "WebSite", name: NOM, url: SITE, inLanguage: "fr-FR" };
const faqLD = liste => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: liste.map(f => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.reponse } })),
});

/* ───────────── Page d'accueil ───────────── */
function pageAccueil() {
  const groupes = [];
  if (DEPLACEMENT) {
    let min = -Infinity;
    for (const o of DEPLACEMENT.options) {
      if (!o.kmMax) continue;
      const max = o.kmMax;
      const communes = COMMUNES.filter(c => c.km > min && c.km <= max && c.km <= RAYON_KM && c.nom !== VILLE).map(c => c.nom).sort((a, b) => a.localeCompare(b, "fr"));
      min = max;
      if (communes.length && !o.aChiffrer) groupes.push({ titre: o.texte, prix: o.prix, communes });
    }
  }
  const zone = `<section class="section section-zone" id="zone" aria-labelledby="zone-titre">
  <div class="conteneur">
    ${sectionTete("Zone d'intervention", `${VILLE_H} et ${esc(RAYON)} autour`, `Je me déplace chez vous dans toutes les communes à moins de ${esc(RAYON)} de ${esc(VILLE)}. Les frais de déplacement sont fixes et s'ajoutent tout seuls dans le calculateur.`, "zone-titre")}
    <div class="zone-grille">
      ${DEPLACEMENT ? `<div class="zone-tarifs">
        <h3>Frais de déplacement</h3>
        <table>
          <tbody>
            ${DEPLACEMENT.options.map(o => `<tr><th scope="row">${esc(o.texte)}</th><td${o.aChiffrer ? ' class="sur-devis"' : ""}>${esc(etiquettePrix(DEPLACEMENT, o, false, true))}</td></tr>`).join("\n            ")}
          </tbody>
        </table>
        <p class="zone-note">${ico("lieu")}<span>Plus loin ? Demandez quand même, je vous dis si c'est possible.</span></p>
      </div>` : ""}
      <div class="zone-listes">
        ${groupes.map(g => `<div class="zone-bloc">
          <div class="zone-bloc-tete"><h3>${esc(g.titre)} <span class="zone-compte">${g.communes.length} communes</span></h3><span class="badge${g.prix ? "" : " badge-vert"}">${g.prix ? `+ ${euros(g.prix)}` : "offert"}</span></div>
          <ul class="communes">${g.communes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>
        </div>`).join("\n        ")}
      </div>
    </div>
  </div>
</section>`;

  const realisations = REALISATIONS.length ? `<section class="section" id="realisations" aria-labelledby="real-titre">
  <div class="conteneur">
    ${sectionTete("Réalisations", "Avant, après", "Quelques travaux réalisés près de chez vous.", "real-titre")}
    <div class="galerie">
      ${REALISATIONS.map(r => `<figure class="realisation">
        <div class="avant-apres">
          <div><img src="${esc(lien(cheminImage(r.avant)))}" alt="Avant${r.titre ? " : " + esc(r.titre) : ""}" loading="lazy" decoding="async"><span>Avant</span></div>
          <div><img src="${esc(lien(cheminImage(r.apres)))}" alt="Après${r.titre ? " : " + esc(r.titre) : ""}" loading="lazy" decoding="async"><span>Après</span></div>
        </div>
        ${txt(r.titre) ? `<figcaption>${esc(r.titre)}</figcaption>` : ""}
      </figure>`).join("\n      ")}
    </div>
  </div>
</section>` : "";

  const avis = AVIS.length ? `<section class="section section-douce" id="avis" aria-labelledby="avis-titre">
  <div class="conteneur">
    ${sectionTete("Avis", "Ce qu'en disent les clients", "", "avis-titre")}
    <div class="grille-avis">
      ${AVIS.map(a => `<figure class="avis">
        <div class="etoiles" aria-label="5 étoiles sur 5">${ico("etoile").repeat(5)}</div>
        <blockquote><p>${esc(a.texte)}</p></blockquote>
        <figcaption><b>${esc(a.nom)}</b>${txt(a.lieu) ? ` · ${esc(a.lieu)}` : ""}</figcaption>
      </figure>`).join("\n      ")}
    </div>
  </div>
</section>` : "";

  const contenu = `<section class="hero">
  <div class="conteneur hero-grille">
    <div class="hero-texte">
      <p class="sur-titre sur-titre-lieu">${ico("lieu")}${esc(VILLE)} (${esc(DEPT_NUM)}) et ${esc(RAYON)} autour</p>
      <h1>${esc(txt(cfg.titreAccueil, "Vos petits travaux, faits avec soin. Au prix annoncé."))}</h1>
      <p class="chapo">${esc(txt(cfg.texteAccueil))}</p>
      <div class="hero-actions">
        <a class="btn btn-accent btn-grand" href="#devis">Calculer mon prix${ico("fleche")}</a>
        <a class="btn btn-contour btn-grand" href="tel:${esc(TEL_NUM)}">${ico("tel")}Appeler ${esc(PRENOM)}</a>
      </div>
      <ul class="hero-points">
        <li>${ico("check")}Prix fixe, annoncé avant</li>
        <li>${ico("check")}Devis gratuit</li>
        <li>${ico("check")}Paiement à la fin</li>
      </ul>
    </div>
    <div class="express" aria-labelledby="express-titre">
      <div class="express-tete">
        <p class="express-titre" id="express-titre">De quoi avez-vous besoin ?</p>
        <span class="badge badge-vert">${ico("eclair")}Prix immédiat</span>
      </div>
      <ul class="express-liste">
        ${SERVICES.map(s => `<li><a href="${lien(`services/${s.slug}/`)}#devis" data-choisir="${esc(s.id)}"><span class="express-ico">${ico(s.icone)}</span><span class="express-nom">${esc(s.titre)}</span><span class="express-prix">${s.prixMin != null ? `dès ${euros(s.prixMin)}` : "sur devis"}</span></a></li>`).join("\n        ")}
        <li><a href="#devis" data-choisir="autre"><span class="express-ico">${ico("bulle")}</span><span class="express-nom">Autre demande</span><span class="express-prix">prix sur mesure</span></a></li>
      </ul>
      ${DISPOS ? `<p class="express-pied">${ico("calendrier")}${esc(DISPOS)}</p>` : ""}
    </div>
  </div>
</section>

<section class="preuves" aria-label="Mes engagements">
  <ul class="conteneur preuves-liste">
    <li>${ico("etiquette")}<div><b>Prix à la tâche</b><span>Pas de compteur horaire : le prix annoncé est le prix payé.</span></div></li>
    <li>${ico("eclair")}<div><b>Réponse rapide</b><span>Par téléphone, SMS ou WhatsApp, souvent dans la journée.</span></div></li>
    <li>${ico("bouclier")}<div><b>Travail soigné</b><span>Vos lieux respectés, tout est rangé et nettoyé à la fin.</span></div></li>
    <li>${ico("portefeuille")}<div><b>Paiement à la fin</b><span>Rien à avancer. Vous payez une fois satisfait.</span></div></li>
  </ul>
</section>

<section class="section" id="services" aria-labelledby="services-titre">
  <div class="conteneur">
    ${sectionTete("Services", `Mes services à ${VILLE_H} et alentours`, "Jardin, nettoyage, maison, animaux, courses : un seul contact pour tout ce qui vous prend du temps.", "services-titre")}
    <div class="filtres" role="group" aria-label="Filtrer les services" hidden>
      <button type="button" class="filtre" data-filtre="" aria-pressed="true">Tout</button>
      ${Object.entries(CATEGORIES).filter(([k]) => SERVICES.some(s => s.categorie === k)).map(([k, v]) => `<button type="button" class="filtre" data-filtre="${k}" aria-pressed="false">${esc(v)}</button>`).join("\n      ")}
    </div>
    <ul class="grille-services">
      ${SERVICES.map(s => carteService(s)).join("\n      ")}
      <li class="carte-service carte-autre">
        <a href="#devis" data-choisir="autre">
          <span class="pastille-ico">${ico("bulle")}</span>
          <h3>Autre chose ?</h3>
          <p>Votre besoin n'est pas dans la liste ? Décrivez-le, je vous propose un prix sur mesure.</p>
          <span class="carte-pied"><span class="prix"><b>Sur mesure</b></span><span class="carte-lien">Me demander${ico("fleche")}</span></span>
        </a>
      </li>
    </ul>
  </div>
</section>

<section class="section section-douce" id="fonctionnement" aria-labelledby="fonct-titre">
  <div class="conteneur">
    ${sectionTete("Comment ça marche", "Simple, rapide, sans surprise", "", "fonct-titre")}
    <ol class="etapes">
      <li><span class="etape-num">1</span><h3>Vous calculez votre prix</h3><p>Choisissez le service, répondez à 2 ou 3 questions : le prix s'affiche tout de suite, déplacement compris.</p></li>
      <li><span class="etape-num">2</span><h3>Je vous confirme</h3><p>Je vous rappelle rapidement pour valider le prix et caler le jour qui vous arrange.</p></li>
      <li><span class="etape-num">3</span><h3>Le travail est fait</h3><p>Je fais le travail avec soin. Vous payez à la fin, le prix annoncé, en espèces ou par virement.</p></li>
    </ol>
    <div class="prix-fixe">
      ${ico("etiquette")}
      <div>
        <p><b>Le prix annoncé, c'est le prix payé.</b> Je suis payé à la tâche, pas à l'heure : si je finis plus vite, vous ne payez pas plus.</p>
        <p class="prix-fixe-note">Le prix couvre le travail tel qu'il a été décrit. Si sur place le chantier est nettement plus gros, je vous préviens avant de continuer : le temps en plus est compté ${esc(TARIF_PLUS)} €/h, uniquement avec votre accord.</p>
      </div>
    </div>
  </div>
</section>

${blocDevis("")}

<section class="section" id="apropos" aria-labelledby="apropos-titre">
  <div class="conteneur apropos">
    <div class="apropos-visuel">
      ${PHOTO_PROFIL ? `<img src="${esc(lien(PHOTO_PROFIL))}" alt="${esc(PRENOM)}" loading="lazy" decoding="async" width="480" height="560">` : `<div class="monogramme" aria-hidden="true"><span>${esc(PRENOM.charAt(0))}</span></div>`}
    </div>
    <div class="apropos-texte">
      <p class="sur-titre">Qui suis-je ?</p>
      <h2 id="apropos-titre">${esc(PRENOM)}, votre coup de main à ${VILLE_H}</h2>
      <p>${esc(txt(cfg.presentation))}</p>
      <ul class="faits">
        <li>${ico("lieu")}<span>Habite à <b>${esc(VILLE)}</b></span></li>
        ${DISPOS ? `<li>${ico("horloge")}<span>Disponible <b>${esc(DISPOS.charAt(0).toLowerCase() + DISPOS.slice(1))}</b></span></li>` : ""}
        <li>${ico("sms")}<span>Répond par <b>téléphone, SMS ou WhatsApp</b></span></li>
      </ul>
      <a class="btn btn-principal" href="tel:${esc(TEL_NUM)}">${ico("tel")}${esc(TEL)}</a>
    </div>
  </div>
</section>

${realisations}
${avis}
${zone}
${blocFAQ(FAQ)}
${blocAppel(true)}`;

  return page({
    titre: `Petits travaux à domicile à ${VILLE} (${DEPT_NUM}) | ${NOM}`,
    description: couper(`Tonte, haies, Kärcher, déménagement, courses, garde d'animaux à ${VILLE} et ${RAYON} autour (${GRANDES_VILLES.slice(0, 3).join(", ")}…). Prix fixe affiché en ligne, devis gratuit.`, 160),
    chemin: "",
    jsonld: [entreprise, siteWeb, ...(FAQ.length ? [faqLD(FAQ)] : [])],
    devis: true,
    classe: "accueil",
    contenu,
  });
}

/* ───────────── Pages services ───────────── */
function pageService(s) {
  const premiere = s.questions.findIndex(q => !q.multiplie);
  const tableau = (q, i, deplacement) => `<div class="tarif-bloc">
          <h3>${esc(q.q)}</h3>
          <table>
            <tbody>
              ${q.options.map(o => { const e = etiquettePrix(q, o, i === premiere, deplacement); return `<tr><th scope="row">${esc(o.texte)}</th><td${o.aChiffrer ? ' class="sur-devis"' : ""}>${esc(e || "sans supplément")}</td></tr>`; }).join("\n              ")}
            </tbody>
          </table>
        </div>`;
  const autres = [...SERVICES.filter(x => x !== s && x.categorie === s.categorie), ...SERVICES.filter(x => x !== s && x.categorie !== s.categorie)].slice(0, 6);
  const faq = FAQ.slice(0, 3);
  const villes = GRANDES_VILLES.slice(0, 4).join(", ");

  const contenu = `<nav class="fil conteneur" aria-label="Fil d'Ariane">
  <ol>
    <li><a href="${lien()}">Accueil</a></li>
    <li><a href="${lien("#services")}">Services</a></li>
    <li aria-current="page">${esc(s.titre)}</li>
  </ol>
</nav>

<section class="hero hero-service">
  <div class="conteneur hero-service-grille">
    <div class="hero-texte">
      <span class="pastille-ico pastille-grande">${ico(s.icone)}</span>
      <h1>${esc(s.titre)} <span class="h1-lieu">à ${VILLE_H} et alentours</span></h1>
      <p class="chapo">${esc(s.description)}</p>
      <div class="hero-actions">
        <a class="btn btn-accent btn-grand" href="#devis">Calculer mon prix${ico("fleche")}</a>
        <a class="btn btn-contour btn-grand" href="tel:${esc(TEL_NUM)}">${ico("tel")}Appeler ${esc(PRENOM)}</a>
      </div>
    </div>
    <aside class="carte-prix" aria-label="Prix">
      <p class="carte-prix-label">${s.prixMin != null ? "À partir de" : "Prix"}</p>
      <p class="carte-prix-montant">${s.prixMin != null ? euros(s.prixMin) : "Sur devis"}</p>
      <p class="carte-prix-note">Prix fixe pour la tâche${s.sansDeplacement ? "" : ", déplacement selon votre commune"}. Annoncé avant, payé à la fin.</p>
      ${s.inclus.length ? `<ul class="liste-check">${s.inclus.map(i => `<li>${ico("check")}${esc(i)}</li>`).join("")}</ul>` : ""}
    </aside>
  </div>
</section>

${s.questions.length ? `<section class="section section-douce" id="tarifs" aria-labelledby="tarifs-titre">
  <div class="conteneur">
    ${sectionTete("Tarifs", `Les prix de ${esc(s.titre.charAt(0).toLowerCase() + s.titre.slice(1))}, en toute transparence`, "Le prix dépend de vos réponses ci-dessous. Le calculateur fait le total pour vous.", "tarifs-titre")}
    <div class="tarifs">
        ${s.questions.map((q, i) => tableau(q, i, false)).join("\n        ")}
        ${DEPLACEMENT && !s.sansDeplacement ? tableau(DEPLACEMENT, -1, true) : ""}
    </div>
    <p class="tarifs-note">Si le travail est nettement plus gros que décrit, je vous préviens avant de continuer : temps en plus à ${esc(TARIF_PLUS)} €/h, seulement avec votre accord.</p>
  </div>
</section>` : ""}

${blocDevis(s.id)}

<section class="section" aria-labelledby="autres-titre">
  <div class="conteneur">
    ${sectionTete("Aussi", "D'autres coups de main", "", "autres-titre")}
    <ul class="grille-services">
      ${autres.map(x => carteService(x)).join("\n      ")}
    </ul>
  </div>
</section>

${blocFAQ(faq)}
${blocAppel(true)}`;

  const chemin = `services/${s.slug}/`;
  return page({
    titre: `${s.titre} à ${VILLE} (${DEPT_NUM})${s.prixMin != null ? ` · dès ${euros(s.prixMin)}` : ""} | ${NOM}`,
    description: couper(`${s.titre} à ${VILLE}, ${villes} et alentours. ${s.texte} Prix fixe${s.prixMin != null ? ` dès ${euros(s.prixMin)}` : ""}, devis immédiat en ligne.`, 160),
    chemin,
    devis: true,
    serviceDefaut: s.id,
    classe: "page-service",
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "Service",
        name: s.titre,
        serviceType: s.titre,
        description: s.description,
        url: absolu(chemin),
        provider: { "@id": absolu("#entreprise"), "@type": "LocalBusiness", name: NOM, telephone: TEL_INTER, url: SITE },
        areaServed: [VILLE, ...GRANDES_VILLES].map(n => ({ "@type": "City", name: n })),
        ...(s.prixMin != null ? { offers: { "@type": "Offer", priceCurrency: "EUR", price: s.prixMin, priceSpecification: { "@type": "PriceSpecification", minPrice: s.prixMin, priceCurrency: "EUR" } } } : {}),
      },
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Accueil", item: SITE },
          { "@type": "ListItem", position: 2, name: "Services", item: absolu("#services") },
          { "@type": "ListItem", position: 3, name: s.titre, item: absolu(chemin) },
        ],
      },
    ],
    contenu,
  });
}

/* ───────────── Mentions légales ───────────── */
function pageMentions() {
  const contenu = `<section class="section page-texte">
  <div class="conteneur conteneur-etroit texte-long">
    <p class="sur-titre">Informations</p>
    <h1>Mentions légales et confidentialité</h1>

    <h2>Éditeur du site</h2>
    <p>${esc(NOM_COMPLET)}, particulier proposant ses services sous le nom « ${esc(NOM)} »${SIRET ? `, micro-entreprise immatriculée sous le SIRET ${esc(SIRET)}` : ""}.<br>
    ${esc(VILLE)} (${esc(CP)}), ${esc(DEPT)}.<br>
    Téléphone : <a href="tel:${esc(TEL_NUM)}">${esc(TEL)}</a>${EMAIL ? `<br>E-mail : <a href="mailto:${esc(EMAIL)}">${esc(EMAIL)}</a>` : ""}<br>
    Responsable de la publication : ${esc(NOM_COMPLET)}.</p>

    <h2>Hébergement</h2>
    <p>Le site est hébergé par GitHub, Inc. (GitHub Pages), 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis.<br>
    Les demandes envoyées par le formulaire sont reçues via Netlify, Inc., 101 2nd Street, San Francisco, CA 94105, États-Unis.</p>

    <h2 id="donnees">Vos données personnelles</h2>
    <p><b>Ce qui est collecté :</b> uniquement ce que vous écrivez dans le formulaire de demande (nom, téléphone, e-mail facultatif, commune, service souhaité, créneau et message).</p>
    <p><b>Pourquoi :</b> pour répondre à votre demande, vous confirmer le prix et organiser l'intervention. Base légale : votre demande (mesures précontractuelles).</p>
    <p><b>Qui les voit :</b> ${esc(PRENOM)} seulement. Elles ne sont ni vendues, ni prêtées, ni utilisées pour de la publicité. Elles transitent par Netlify (États-Unis), qui reçoit le formulaire, dans le cadre des garanties prévues par le RGPD.</p>
    <p><b>Combien de temps :</b> le temps de traiter votre demande, puis au maximum 3 ans après notre dernier échange.</p>
    <p><b>Vos droits :</b> vous pouvez demander à consulter, corriger ou supprimer vos données à tout moment, par téléphone ou SMS au ${esc(TEL)}${EMAIL ? ` ou par e-mail à ${esc(EMAIL)}` : ""}. Vous pouvez aussi saisir la CNIL (cnil.fr).</p>
    <p>Si vous choisissez d'envoyer votre demande par WhatsApp, le message passe par WhatsApp (Meta) selon ses propres conditions.</p>

    <h2>Cookies et statistiques</h2>
    <p>Ce site n'utilise aucun cookie, aucune publicité et aucun outil de suivi. Les polices de caractères sont chargées depuis Google Fonts, qui reçoit à cette occasion l'adresse IP de votre appareil.</p>

    <h2>Prix</h2>
    <p>Les prix affichés par le calculateur sont des prix fixes pour la tâche décrite, confirmés par ${esc(PRENOM)} avant toute intervention. Si le travail s'avère nettement plus important que ce qui a été décrit, le temps supplémentaire (${esc(TARIF_PLUS)} €/h) n'est compté qu'avec votre accord préalable.</p>

    <h2>Crédits</h2>
    <p>Icônes inspirées de Lucide (licence ISC). Liste des communes : geo.api.gouv.fr (licence ouverte Etalab).</p>
  </div>
</section>`;
  return page({
    titre: `Mentions légales et confidentialité | ${NOM}`,
    description: `Mentions légales du site ${NOM}, hébergement et protection de vos données personnelles.`,
    chemin: "mentions-legales/",
    classe: "page-simple",
    contenu,
  });
}

/* ───────────── Admin, 404 ───────────── */
function pageAdmin() {
  const contenu = `<section class="section page-texte">
  <div class="conteneur conteneur-etroit texte-long admin">
    <p class="sur-titre">Espace admin</p>
    <h1>Modifier le site</h1>
    <p>Prix, services, questions du calculateur, disponibilités, photos, avis, foire aux questions : tout se modifie depuis l'espace admin, sans toucher au code.</p>
    <p><a class="btn btn-principal btn-grand" href="https://app.pagescms.org/" rel="noopener noreferrer">Ouvrir l'espace admin${ico("fleche")}</a></p>
    <h2>Comment ça marche</h2>
    <ol>
      <li>Connectez-vous avec <b>GitHub</b> (bouton « Sign in with GitHub »).</li>
      <li>Ouvrez le projet <b>coupdemain</b>, puis « Mon site ».</li>
      <li>Modifiez ce que vous voulez, puis cliquez sur <b>Save</b>.</li>
      <li>Le site se met à jour tout seul en 1 à 2 minutes.</li>
    </ol>
    <h2>Lire les demandes reçues</h2>
    <p>Les demandes arrivent par e-mail et sont rangées sur Netlify : <a href="https://app.netlify.com/" rel="noopener noreferrer">app.netlify.com</a> → coupdemain-saint-ouen → Forms → demande.</p>
  </div>
</section>`;
  return page({ titre: `Espace admin | ${NOM}`, description: "Espace d'administration du site.", chemin: "admin/", robots: "noindex, nofollow", classe: "page-simple", contenu });
}

function page404() {
  const contenu = `<section class="section page-texte">
  <div class="conteneur conteneur-etroit centre">
    <p class="sur-titre">Erreur 404</p>
    <h1>Cette page n'existe pas</h1>
    <p>Le lien est peut-être ancien. Voici ce que je peux faire pour vous :</p>
    <p><a class="btn btn-principal btn-grand" href="${lien()}">Retour à l'accueil</a></p>
    <ul class="liens-404">${SERVICES.map(s => `<li><a href="${lien(`services/${s.slug}/`)}">${esc(s.titre)}</a></li>`).join("")}</ul>
  </div>
</section>`;
  return page({ titre: `Page introuvable | ${NOM}`, description: "Cette page n'existe pas.", chemin: "404.html", robots: "noindex", classe: "page-simple", contenu });
}

/* ───────────── Écriture ───────────── */
function ecrire(chemin, contenu) {
  const f = path.join(SORTIE, chemin);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, contenu);
}
function copierDossier(de, vers) {
  if (!fs.existsSync(de)) return;
  for (const e of fs.readdirSync(de, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const a = path.join(de, e.name), b = path.join(vers, e.name);
    if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copierDossier(a, b); } else fs.copyFileSync(a, b);
  }
}

fs.rmSync(SORTIE, { recursive: true, force: true });
fs.mkdirSync(SORTIE, { recursive: true });
copierDossier(fichiersPublics, SORTIE);
fs.mkdirSync(path.join(SORTIE, "photos"), { recursive: true });
copierDossier(path.join(RACINE, "photos"), path.join(SORTIE, "photos"));

ecrire("index.html", pageAccueil());
for (const s of SERVICES) ecrire(`services/${s.slug}/index.html`, pageService(s));
ecrire("mentions-legales/index.html", pageMentions());
ecrire("admin/index.html", pageAdmin());
ecrire("404.html", page404());

const urls = ["", ...SERVICES.map(s => `services/${s.slug}/`), "mentions-legales/"];
ecrire("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(absolu(u))}</loc><lastmod>${AUJOURDHUI}</lastmod></url>`).join("\n")}
</urlset>
`);
ecrire("robots.txt", `User-agent: *\nAllow: /\nDisallow: ${SITE_URL.pathname.replace(/\/*$/, "/")}admin/\n\nSitemap: ${absolu("sitemap.xml")}\n`);

console.log(`Site généré dans dist/ : ${urls.length + 2} pages, ${SERVICES.length} services, base ${BASE}`);
