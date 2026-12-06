/* Coup de Main : code du site.
   ⚠️ Le CONTENU (textes, prix, dispos, photos, avis) n'est pas ici :
   il est dans contenu.json, modifiable depuis l'espace admin (Pages CMS). */
"use strict";

// Protection : le site refuse d'être affiché à l'intérieur d'un autre site (anti-clickjacking)
if (window.top !== window.self) {
  try { window.top.location.href = window.location.href; } catch (e) { document.documentElement.hidden = true; }
}

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const echapper = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const icone = nom => `<svg class="ico"><use href="#i-${/^[a-z]+$/.test(nom) ? nom : "bulle"}"/></svg>`;
const cheminImage = p => String(p || "").replace(/^\/+/, "");          // marche aussi dans un sous-dossier GitHub Pages
const imageSure = p => /^[\w\-./]+\.(jpe?g|png|webp|gif|avif)$/i.test(cheminImage(p));
const aChiffrer = o => !o || o.aChiffrer === true || o.prix === null || o.prix === undefined || o.prix === "" || isNaN(Number(o.prix));
const charge = Date.now();

async function demarrer() {
  let C;
  try {
    const rep = await fetch("contenu.json", { cache: "no-cache" });
    if (!rep.ok) throw new Error(rep.status);
    C = await rep.json();
  } catch (e) {
    $("#liste-services").innerHTML = `<p>Le contenu n'a pas pu être chargé. Rechargez la page, ou appelez-moi directement.</p>`;
    animer();
    return;
  }
  const CONFIG = C.config || {};
  const SERVICES = Array.isArray(C.services) ? C.services : [];
  const DEPLACEMENT = C.deplacement && Array.isArray(C.deplacement.options) ? C.deplacement : null;
  const questionsDe = s => [...(s.questions || []), ...(DEPLACEMENT && !s.sansDeplacement ? [DEPLACEMENT] : [])];

  // "dès X €" = la combinaison la moins chère (les questions "multiplie" multiplient le total)
  SERVICES.forEach(s => {
    let somme = 0, facteur = 1;
    for (const q of s.questions || []) {
      const possibles = q.options.filter(o => !aChiffrer(o)).map(o => Number(o.prix));
      if (!possibles.length) { somme = null; break; }
      if (q.multiplie) facteur *= Math.min(...possibles); else somme += Math.min(...possibles);
    }
    s.prixMin = somme === null ? null : Math.round(somme * facteur);
  });

  // Textes
  $$("[data-config]").forEach(el => { el.textContent = CONFIG[el.dataset.config] ?? ""; });
  $$("[data-prix]").forEach(el => { const s = SERVICES.find(x => x.id === el.dataset.prix); el.textContent = s && s.prixMin != null ? s.prixMin : "?"; });
  $("#annee").textContent = new Date().getFullYear();
  if (CONFIG.siret) $("#siret").textContent = "Micro-entreprise · SIRET " + CONFIG.siret;

  // Contacts
  if (!CONFIG.email) $$('[data-lien="email"]').forEach(el => (el.closest("li") || el).remove());
  const numero = String(CONFIG.telephone || "").replace(/[^\d+]/g, "");
  const numeroInter = numero.replace(/^\+/, "").replace(/^0/, "33");
  const liens = { tel: "tel:" + numero, sms: "sms:" + numero, whatsapp: "https://wa.me/" + numeroInter, email: "mailto:" + CONFIG.email };
  $$("[data-lien]").forEach(a => { a.href = liens[a.dataset.lien]; });

  // Cartes des services
  $("#liste-services").innerHTML = SERVICES.map(s => `
    <article class="service apparait">
      <div class="icone">${icone(s.icone)}</div>
      <h3>${echapper(s.titre)}</h3>
      <p>${echapper(s.texte)}</p>
      <div class="service-pied">
        <span class="tarif">${s.prixMin != null ? `dès<b>${echapper(s.prixMin)} €</b>` : "<b>Sur devis</b>"}</span>
        <a href="#contact" data-service="${echapper(s.titre)}" aria-label="Calculer le prix : ${echapper(s.titre)}">${icone("fleche")}</a>
      </div>
    </article>`).join("") + `
    <article class="service sombre apparait">
      <div class="icone">${icone("bulle")}</div>
      <h3>Autre chose ?</h3>
      <p>Votre besoin n'est pas dans la liste ? Dites-le moi, on trouvera une solution ensemble.</p>
      <a href="#contact" class="btn btn-ocre" data-service="Autre">Me demander</a>
    </article>`;
  const mots = SERVICES.map(s => `<span>${echapper(s.titre)}</span>`).join("");
  $("#bandeau").innerHTML = mots + mots;

  // Réalisations, avis, photo d'accueil (cachés si vides)
  const realisations = (C.realisations || []).filter(r => imageSure(r.avant) && imageSure(r.apres));
  if (realisations.length) {
    $("#realisations").classList.remove("cache");
    $("#galerie").innerHTML = realisations.map(r => `
      <div class="realisation apparait">
        <div class="avant-apres">
          <figure><img src="${echapper(cheminImage(r.avant))}" alt="Avant" loading="lazy"><figcaption>Avant</figcaption></figure>
          <figure><img src="${echapper(cheminImage(r.apres))}" alt="Après" loading="lazy"><figcaption>Après</figcaption></figure>
        </div>
        ${r.titre ? `<p>${echapper(r.titre)}</p>` : ""}
      </div>`).join("");
  }
  const avis = (C.avis || []).filter(a => a.texte && a.nom);
  if (avis.length) {
    $("#avis").classList.remove("cache");
    $("#liste-avis").innerHTML = avis.map(a => `
      <figure class="avis apparait">
        <div class="etoiles">★★★★★</div>
        <blockquote>« ${echapper(a.texte)} »</blockquote>
        <cite>${echapper(a.nom)}${a.lieu ? " · " + echapper(a.lieu) : ""}</cite>
      </figure>`).join("");
  }
  if (imageSure(C.photoAccueil)) $("#scene").innerHTML = `<img src="${echapper(cheminImage(C.photoAccueil))}" alt="">`;

  // Calculateur de prix
  const choix = $("#choix-service"), calcul = $("#calcul"), resultat = $("#resultat");
  choix.innerHTML = SERVICES.map(s => `<option>${echapper(s.titre)}</option>`).join("") + "<option>Autre</option>";
  const serviceChoisi = () => SERVICES.find(s => s.titre === choix.value);
  function afficherQuestions() {
    const s = serviceChoisi();
    calcul.innerHTML = (s ? questionsDe(s) : []).map((q, i) => `
      <label>${echapper(q.q)}
        <select data-q="${i}">${q.options.map((o, j) => `<option value="${j}">${echapper(o.texte)}</option>`).join("")}</select>
      </label>`).join("");
    calcul.querySelectorAll("select").forEach(sel => sel.addEventListener("change", calculer));
    calculer();
  }
  function calculer() {
    const s = serviceChoisi();
    let somme = 0, facteur = 1, sur = !s;
    const details = [];
    if (s) questionsDe(s).forEach((q, i) => {
      const o = q.options[calcul.querySelector(`[data-q="${i}"]`).value];
      details.push(`${q.q} : ${o.texte}`);
      if (aChiffrer(o)) sur = true;
      else if (q.multiplie) facteur *= Number(o.prix);
      else somme += Number(o.prix);
    });
    const total = Math.round(somme * facteur);
    resultat.classList.toggle("a-chiffrer", sur);
    if (sur) {
      $("#resultat-titre").textContent = "À chiffrer";
      $("#resultat-prix").textContent = "Prix sur mesure";
      $("#resultat-note").textContent = `Ce travail demande un prix sur mesure : envoyez votre demande, ${CONFIG.prenom} vous le donne rapidement.`;
      $("#champ-estimation").value = "À CHIFFRER";
    } else {
      $("#resultat-titre").textContent = "Prix estimé";
      $("#resultat-prix").textContent = total + " €";
      $("#resultat-note").textContent = `Prix fixe, déplacement compris, confirmé par ${CONFIG.prenom} avant de commencer.`;
      $("#champ-estimation").value = total + " €";
    }
    $("#champ-details").value = details.join(" · ");
    resultat.classList.remove("change"); void resultat.offsetWidth; resultat.classList.add("change");
  }
  choix.addEventListener("change", afficherQuestions);
  $$("[data-service]").forEach(a => a.addEventListener("click", () => { choix.value = a.dataset.service; afficherQuestions(); }));
  afficherQuestions();

  // Formulaire
  const form = $("#formulaire"), conf = $("#confirmation"), bouton = $("#bouton-envoi");
  form.nom.maxLength = 80; form.tel.maxLength = 20; form.email.maxLength = 120; form.lieu.maxLength = 80; form.message.maxLength = 1000;
  const montrer = t => { conf.textContent = t; conf.classList.add("visible"); };
  const texteBouton = bouton.innerHTML;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const d = new FormData(form);
    const nom = String(d.get("nom") || "").trim(), tel = String(d.get("tel") || "").trim();
    if (!nom || tel.replace(/\D/g, "").length < 10) {
      montrer("Merci d'indiquer votre nom et un numéro de téléphone valide (10 chiffres).");
      return;
    }
    // Anti-robots : champ piège rempli, ou envoi trop rapide après l'ouverture de la page
    if (d.get("champ-robot") || Date.now() - charge < 3000) {
      montrer(`Merci ! Votre demande est bien envoyée. ${CONFIG.prenom} vous recontacte très vite.`);
      return;
    }
    if (e.submitter && e.submitter.dataset.envoi === "whatsapp") {
      const texte =
        `Bonjour ${CONFIG.prenom}, je souhaite connaître votre prix.\n\n` +
        `Nom : ${nom}\nTéléphone : ${tel}\nService : ${d.get("service")}\n` +
        `Prix calculé : ${d.get("estimation")}\n${d.get("details") ? "Détails : " + d.get("details") + "\n" : ""}` +
        `Lieu : ${d.get("lieu") || "-"}\n\n${d.get("message") || ""}`;
      window.open(`https://wa.me/${numeroInter}?text=${encodeURIComponent(texte)}`, "_blank", "noopener");
      montrer("Votre message est prêt dans WhatsApp : il ne reste plus qu'à appuyer sur « Envoyer ».");
      return;
    }
    bouton.disabled = true;
    bouton.textContent = "Envoi en cours…";
    const estimation = d.get("estimation");
    try {
      const cible = String(CONFIG.adresseFormulaire || "").replace(/\/+$/, "");
      const corps = new URLSearchParams(d).toString();
      const entetes = { "Content-Type": "application/x-www-form-urlencoded" };
      if (!cible || location.origin === new URL(cible).origin) {
        const rep = await fetch("/", { method: "POST", headers: entetes, body: corps });
        if (!rep.ok) throw new Error(rep.status);
      } else {
        await fetch(cible + "/", { method: "POST", mode: "no-cors", headers: entetes, body: corps });
      }
      form.reset();
      afficherQuestions();
      montrer(estimation === "À CHIFFRER"
        ? `Merci ! Votre demande est bien envoyée. ${CONFIG.prenom} vous recontacte très vite avec votre prix.`
        : `Merci ! Votre demande est bien envoyée (prix estimé : ${estimation}). ${CONFIG.prenom} vous recontacte très vite pour confirmer.`);
    } catch (err) {
      montrer(`L'envoi n'a pas fonctionné. Appelez-moi au ${CONFIG.telephone} ou utilisez le bouton WhatsApp.`);
    } finally {
      setTimeout(() => { bouton.disabled = false; bouton.innerHTML = texteBouton; }, 8000);   // évite les envois en double
    }
  });

  animer();
}

// En-tête, barre mobile, apparition des blocs
function animer() {
  const entete = $("#entete"), barre = $("#barre-mobile");
  const auDefilement = () => {
    entete.classList.toggle("defile", scrollY > 10);
    const z = $("#contact").getBoundingClientRect();
    barre.classList.toggle("visible", scrollY > 500 && !(z.top < innerHeight && z.bottom > 0));
  };
  addEventListener("scroll", auDefilement, { passive: true });
  auDefilement();
  const obs = "IntersectionObserver" in window ? new IntersectionObserver(entrees => {
    entrees.forEach(en => { if (en.isIntersecting) { en.target.classList.add("vu"); obs.unobserve(en.target); } });
  }, { threshold: .12, rootMargin: "0px 0px -40px 0px" }) : null;
  $$(".apparait").forEach((el, i) => {
    if (obs) { el.style.transitionDelay = (i % 4) * 70 + "ms"; obs.observe(el); } else el.classList.add("vu");
  });
}

demarrer();
