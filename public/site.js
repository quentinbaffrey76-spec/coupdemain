/* Coup de Main : code du site (menu, filtres, calculateur de prix, envoi des demandes).
   ⚠️ Le CONTENU (textes, prix, dispos…) n'est pas ici : il est dans contenu.json,
   modifiable depuis l'espace admin. Les pages sont fabriquées par build/build.js. */
"use strict";

// Protection : le site refuse d'être affiché à l'intérieur d'un autre site (anti-clickjacking)
if (window.top !== window.self) {
  try { window.top.location.href = window.location.href; } catch (e) { document.documentElement.hidden = true; }
}

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const echapper = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const icone = nom => `<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-${/^[a-z]+$/.test(nom) ? nom : "bulle"}"/></svg>`;
const normaliser = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte").trim();
const ouvertA = Date.now();
const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let D = {};
try { D = JSON.parse(($("#donnees") || {}).textContent || "{}"); } catch (e) { D = {}; }

/* ───────────── En-tête, menu mobile, barre du bas ───────────── */
function entete() {
  const tete = $("#entete"), nav = $("#nav"), burger = $(".burger");
  const auDefilement = () => tete && tete.classList.toggle("defile", window.scrollY > 8);
  addEventListener("scroll", auDefilement, { passive: true });
  auDefilement();
  if (!burger || !nav) return;
  const fermer = () => { nav.classList.remove("ouvert"); burger.setAttribute("aria-expanded", "false"); burger.setAttribute("aria-label", "Ouvrir le menu"); };
  burger.addEventListener("click", () => {
    const ouvrir = !nav.classList.contains("ouvert");
    nav.classList.toggle("ouvert", ouvrir);
    burger.setAttribute("aria-expanded", String(ouvrir));
    burger.setAttribute("aria-label", ouvrir ? "Fermer le menu" : "Ouvrir le menu");
  });
  nav.addEventListener("click", e => { if (e.target.closest("a")) fermer(); });
  addEventListener("keydown", e => { if (e.key === "Escape" && nav.classList.contains("ouvert")) { fermer(); burger.focus(); } });
  addEventListener("resize", () => { if (window.innerWidth > 1080) fermer(); }, { passive: true });
}

function barreMobile() {
  const barre = $("#barre-mobile"), devis = $("#devis");
  if (!barre || !devis || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(([e]) => {
    barre.classList.toggle("cachee", e.isIntersecting);
    document.body.classList.toggle("devis-visible", e.isIntersecting);
  }, { rootMargin: "0px 0px -30% 0px" }).observe(devis);
}

/* ───────────── Filtres des services ───────────── */
function filtres() {
  const zone = $(".filtres");
  if (!zone) return;
  zone.hidden = false;
  zone.addEventListener("click", e => {
    const b = e.target.closest("[data-filtre]");
    if (!b) return;
    $$("[data-filtre]", zone).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    const cat = b.dataset.filtre;
    $$("#services .carte-service[data-categorie]").forEach(li => { li.hidden = !!cat && li.dataset.categorie !== cat; });
  });
}

/* ───────────── Calculateur de prix + demande ───────────── */
function calculateur() {
  const app = $("#devis-app");
  if (!app || !Array.isArray(D.services)) return;

  const SERVICES = D.services;
  const DEPL = D.deplacement && Array.isArray(D.deplacement.options) ? D.deplacement : null;
  const AUTRE = { id: "autre", titre: "Autre demande", icone: "bulle", questions: [], sansDeplacement: true, prixMin: null };
  const prenom = D.prenom || "Quentin";
  const telNum = String(D.telephone || "").replace(/[^\d+]/g, "");
  const communes = new Map((D.communes || []).map(([nom, km]) => [normaliser(nom), { nom, km }]));
  const etat = { service: null, reponses: [], depl: 0, etape: 1, max: 1, communeTrouvee: null };
  const avecDepl = s => DEPL && s && !s.sansDeplacement;
  const etiquette = (q, o, base) => o.aChiffrer ? "sur devis" : q.multiplie ? "" : base ? `${o.prix} €` : o.prix > 0 ? `+ ${o.prix} €` : "";
  const etiquetteDepl = o => o.aChiffrer ? "sur devis" : o.prix > 0 ? `+ ${o.prix} €` : "offert";

  app.innerHTML = `
  <div class="devis-cadre">
    <div class="devis-panneau">
      <form class="devis-form" id="formulaire" method="POST" action="${echapper(D.formulaire || "")}" novalidate>
        <input type="hidden" name="form-name" value="demande">
        <input type="hidden" name="service">
        <input type="hidden" name="estimation">
        <input type="hidden" name="details">
        <p class="piege" aria-hidden="true"><label>Ne pas remplir <input name="champ-robot" tabindex="-1" autocomplete="off"></label></p>
        <ol class="progression">
          <li data-pas="1"><button type="button" data-aller="1"><span class="rond">1</span>Service</button></li>
          <li data-pas="2"><button type="button" data-aller="2"><span class="rond">2</span>Détails</button></li>
          <li data-pas="3"><button type="button" data-aller="3"><span class="rond">3</span>Contact</button></li>
        </ol>

        <div class="etape" data-etape="1">
          <h3 class="etape-titre" id="etape1-titre" tabindex="-1">De quel coup de main avez-vous besoin ?</h3>
          <p class="etape-aide">Choisissez un service : le prix s'affiche dès l'étape suivante.</p>
          <div class="tuiles" role="radiogroup" aria-labelledby="etape1-titre">
            ${[...SERVICES, AUTRE].map(s => `
            <label class="tuile">
              <input type="radio" name="choix-service" value="${echapper(s.id)}">
              <span class="pastille-ico">${icone(s.icone)}</span>
              <span class="tuile-nom">${echapper(s.titre)}</span>
              <span class="tuile-prix">${s === AUTRE ? "Prix sur mesure" : s.prixMin != null ? `dès ${s.prixMin} €` : "sur devis"}</span>
            </label>`).join("")}
          </div>
        </div>

        <div class="etape" data-etape="2" hidden>
          <h3 class="etape-titre" id="etape2-titre" tabindex="-1">Quelques détails</h3>
          <p class="etape-aide">Le prix se met à jour à chaque réponse.</p>
          <div class="bloc-lieu">
            <div class="champ">
              <label for="champ-commune">Votre commune</label>
              <input id="champ-commune" name="lieu" list="liste-communes" autocomplete="address-level2" maxlength="80" placeholder="ex. Pavilly, Barentin, Tôtes…">
              <datalist id="liste-communes">${(D.communes || []).map(([nom]) => `<option value="${echapper(nom)}">`).join("")}</datalist>
            </div>
            <p class="aide-commune" id="aide-commune">${icone("lieu")}<span></span></p>
            <div id="question-deplacement"></div>
          </div>
          <div id="questions"></div>
          <div class="etape-nav">
            <button type="button" class="btn btn-lien" data-aller="1">${icone("retour")}Changer de service</button>
            <div class="etape-nav-droite"><button type="button" class="btn btn-principal" data-aller="3">Continuer${icone("fleche")}</button></div>
          </div>
        </div>

        <div class="etape" data-etape="3" hidden>
          <h3 class="etape-titre" id="etape3-titre" tabindex="-1">Vos coordonnées</h3>
          <p class="etape-aide">Pour que ${echapper(prenom)} vous confirme le prix et le jour. Aucun engagement.</p>
          <div class="champs">
            <div class="champ">
              <label for="champ-nom">Votre nom</label>
              <input id="champ-nom" name="nom" autocomplete="name" maxlength="80" required aria-describedby="erreur-nom">
              <p class="champ-erreur" id="erreur-nom" hidden>Indiquez votre nom.</p>
            </div>
            <div class="champ">
              <label for="champ-tel">Téléphone</label>
              <input id="champ-tel" name="tel" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required aria-describedby="erreur-tel">
              <p class="champ-erreur" id="erreur-tel" hidden>Indiquez un numéro à 10 chiffres.</p>
            </div>
            <div class="champ">
              <label for="champ-email">E-mail <span class="facultatif">(facultatif)</span></label>
              <input id="champ-email" name="email" type="email" autocomplete="email" maxlength="120">
            </div>
            <div class="champ">
              <label for="champ-creneau">Quand ça vous arrange ?</label>
              <select id="champ-creneau" name="creneau">${(D.creneaux || ["Dès que possible"]).map(c => `<option>${echapper(c)}</option>`).join("")}</select>
            </div>
            <div class="champ champ-large">
              <label for="champ-message" id="label-message">Un détail à ajouter ? <span class="facultatif">(facultatif)</span></label>
              <textarea id="champ-message" name="message" rows="4" maxlength="1000" placeholder="Accès, matériel sur place, date souhaitée…" aria-describedby="erreur-message"></textarea>
              <p class="champ-erreur" id="erreur-message" hidden>Décrivez votre besoin en quelques mots.</p>
            </div>
          </div>
          <p class="mention-donnees">Vos coordonnées servent uniquement à vous répondre. <a href="${echapper(D.confidentialite || "#")}">Confidentialité</a></p>
          <div class="etape-nav">
            <button type="button" class="btn btn-lien" data-aller="2">${icone("retour")}Retour</button>
            <div class="etape-nav-droite">
              <button type="button" class="btn btn-whatsapp" id="bouton-whatsapp">${icone("bulle")}Par WhatsApp</button>
              <button type="submit" class="btn btn-accent" id="bouton-envoi">Envoyer ma demande${icone("fleche")}</button>
            </div>
          </div>
          <p class="devis-message" id="devis-message" role="alert"></p>
        </div>
      </form>

      <div class="merci" id="merci" hidden>
        <div class="merci-ico">${icone("check")}</div>
        <h3 tabindex="-1" id="merci-titre">Demande envoyée, merci !</h3>
        <p id="merci-texte"></p>
        <button type="button" class="btn btn-contour" id="nouvelle-demande">Faire une autre demande</button>
      </div>
    </div>

    <aside class="recap" aria-label="Votre estimation">
      <div class="recap-contenu">
        <p class="recap-titre">Votre estimation</p>
        <div class="recap-service" id="recap-service"></div>
        <ul class="recap-lignes" id="recap-lignes" hidden></ul>
        <div class="recap-total" id="recap-total" hidden><span>Prix</span><strong id="recap-prix" aria-live="polite"></strong></div>
        <p class="recap-note" id="recap-note"></p>
        ${telNum ? `<a class="recap-tel" href="tel:${echapper(telNum)}">${icone("tel")}Une question ? ${echapper(D.telephone)}</a>` : ""}
      </div>
    </aside>
  </div>`;

  const form = $("#formulaire", app), recap = $(".recap", app);
  const champCommune = $("#champ-commune", app), aide = $("#aide-commune span", app), aideBloc = $("#aide-commune", app);
  const AIDE_DEFAUT = "Les frais de déplacement se calculent tout seuls.";

  /* Étape 2 : questions du service choisi */
  function dessinerQuestions() {
    const s = etat.service;
    const zone = $("#questions", app);
    const premiere = s.questions.findIndex(q => !q.multiplie);
    zone.innerHTML = s === AUTRE
      ? `<p class="etape-aide">Je vous fais un prix sur mesure : décrivez votre besoin à l'étape suivante.</p>`
      : s.questions.map((q, i) => `
      <fieldset class="question">
        <legend>${echapper(q.q)}</legend>
        <div class="pilules">${q.options.map((o, j) => { const e = etiquette(q, o, i === premiere); return `
          <label class="pilule"><input type="radio" name="q-${i}" value="${j}"${etat.reponses[i] === j ? " checked" : ""}><span>${echapper(o.texte)}${e ? ` <em>${echapper(e)}</em>` : ""}</span></label>`; }).join("")}
        </div>
      </fieldset>`).join("");
    $("#question-deplacement", app).innerHTML = avecDepl(s) ? `
      <fieldset class="question">
        <legend>${echapper(DEPL.q || "Déplacement")}</legend>
        <div class="pilules">${DEPL.options.map((o, j) => `
          <label class="pilule"><input type="radio" name="q-depl" value="${j}"${etat.depl === j ? " checked" : ""}><span>${echapper(o.texte)} <em>${echapper(etiquetteDepl(o))}</em></span></label>`).join("")}
        </div>
      </fieldset>` : "";
    const message = $("#champ-message", app), label = $("#label-message", app);
    message.required = s === AUTRE;
    label.innerHTML = s === AUTRE ? "Décrivez votre besoin" : 'Un détail à ajouter ? <span class="facultatif">(facultatif)</span>';
    message.placeholder = s === AUTRE ? "Ce qu'il faut faire, la taille, le délai…" : "Accès, matériel sur place, date souhaitée…";
  }

  /* Calcul du prix */
  function calcul() {
    const s = etat.service;
    if (!s) return null;
    if (s === AUTRE) return { surDevis: true, total: 0, lignes: [] };
    let somme = 0, facteur = 1, surDevis = false;
    const lignes = [];
    s.questions.forEach((q, i) => {
      const o = q.options[etat.reponses[i]] || q.options[0];
      lignes.push([q.q, o.texte]);
      if (o.aChiffrer) surDevis = true;
      else if (q.multiplie) facteur *= Number(o.prix);
      else somme += Number(o.prix);
    });
    if (avecDepl(s)) {
      const o = DEPL.options[etat.depl] || DEPL.options[0];
      lignes.push(["Déplacement", etat.communeTrouvee ? `${etat.communeTrouvee.nom} (${etiquetteDepl(o)})` : `${o.texte} (${etiquetteDepl(o)})`]);
      if (o.aChiffrer) surDevis = true; else somme += Number(o.prix);
    }
    return { surDevis, total: Math.round(somme * facteur), lignes };
  }

  function mettreAJour(animer) {
    const s = etat.service, r = calcul();
    $("#recap-service", app).innerHTML = s
      ? `<span class="pastille-ico">${icone(s.icone)}</span><span>${echapper(s.titre)}</span>`
      : `<p class="recap-vide">Choisissez un service pour voir votre prix.</p>`;
    const lignes = $("#recap-lignes", app), total = $("#recap-total", app), prix = $("#recap-prix", app), note = $("#recap-note", app);
    lignes.hidden = !r || !r.lignes.length;
    lignes.innerHTML = r ? r.lignes.map(([q, rep]) => `<li><span>${echapper(q)}</span><span>${echapper(rep)}</span></li>`).join("") : "";
    total.hidden = !r;
    recap.classList.toggle("sur-devis", !!r && r.surDevis);
    if (!r) note.textContent = "Prix fixe pour la tâche, sans compteur horaire.";
    else if (r.surDevis) { prix.textContent = "Sur devis"; note.textContent = `Ce travail demande un prix sur mesure : envoyez votre demande, ${prenom} vous répond vite avec son prix.`; }
    else { prix.textContent = `${r.total} €`; note.textContent = `Prix fixe${avecDepl(s) ? ", déplacement compris" : ""}. ${prenom} vous le confirme avant de commencer, vous payez à la fin.`; }
    form.elements["service"].value = s ? s.titre : "";
    form.elements["estimation"].value = !r ? "" : r.surDevis ? "À CHIFFRER" : `${r.total} €`;
    form.elements["details"].value = r ? r.lignes.map(([q, rep]) => `${q} : ${rep}`).join(" · ") : "";
    if (animer && !reduit) { recap.classList.remove("bouge"); void recap.offsetWidth; recap.classList.add("bouge"); }
  }

  /* Navigation entre les étapes */
  function aller(n, focus = true) {
    if (n > 1 && !etat.service) n = 1;
    etat.etape = n;
    etat.max = Math.max(etat.max, n);
    $$(".etape", app).forEach(e => { e.hidden = Number(e.dataset.etape) !== n; });
    $$(".progression li", app).forEach(li => {
      const p = Number(li.dataset.pas);
      li.classList.toggle("actif", p === n);
      li.classList.toggle("fait", p < n);
      const b = $("button", li);
      b.disabled = p > etat.max || (p > 1 && !etat.service);
      if (p === n) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    if (focus) {
      const panneau = $(".devis-panneau", app);
      if (panneau.getBoundingClientRect().top < 70) panneau.scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "start" });
      const t = $(`#etape${n}-titre`, app);
      if (t) t.focus({ preventScroll: true });
    }
  }

  function choisir(id, focus = true) {
    const s = id === "autre" ? AUTRE : SERVICES.find(x => x.id === id);
    if (!s) return false;
    if (etat.service !== s) { etat.service = s; etat.reponses = s.questions.map(() => 0); }
    const radio = $$('input[name="choix-service"]', app).find(r => r.value === s.id);
    if (radio) radio.checked = true;
    dessinerQuestions();
    mettreAJour(true);
    aller(2, focus);
    return true;
  }

  /* Commune → frais de déplacement automatiques */
  function lireCommune() {
    const v = champCommune.value.trim(), c = communes.get(normaliser(v));
    etat.communeTrouvee = c || null;
    aideBloc.classList.toggle("ok", !!c);
    if (c && DEPL) {
      const j = DEPL.options.findIndex(o => o.kmMax && c.km <= o.kmMax);
      if (j >= 0) etat.depl = j;
      const o = DEPL.options[etat.depl];
      aide.textContent = avecDepl(etat.service) ? `${c.nom}, à ${String(c.km).replace(".", ",")} km : déplacement ${etiquetteDepl(o)}.` : `${c.nom} : c'est dans ma zone.`;
      const radio = $(`input[name="q-depl"][value="${etat.depl}"]`, app);
      if (radio) radio.checked = true;
    } else if (v.length >= 3) {
      aide.textContent = "Commune pas trouvée dans ma liste : choisissez la distance ci-dessous, je vous confirmerai.";
    } else aide.textContent = AIDE_DEFAUT;
    mettreAJour(false);
  }
  aide.textContent = AIDE_DEFAUT;
  champCommune.addEventListener("input", lireCommune);
  champCommune.addEventListener("change", lireCommune);

  form.addEventListener("change", e => {
    const t = e.target;
    if (t.name === "choix-service") choisir(t.value);
    else if (t.name === "q-depl") { etat.depl = Number(t.value); etat.communeTrouvee = null; aideBloc.classList.remove("ok"); mettreAJour(true); }
    else if (/^q-\d+$/.test(t.name)) { etat.reponses[Number(t.name.slice(2))] = Number(t.value); mettreAJour(true); }
  });
  app.addEventListener("click", e => {
    const b = e.target.closest("[data-aller]");
    if (b && !b.disabled) aller(Number(b.dataset.aller));
  });
  // Tuile déjà cochée : un clic relance quand même l'étape 2
  $$(".tuile", app).forEach(t => t.addEventListener("click", () => { const r = $("input", t); if (r.checked && etat.service && etat.service.id === r.value) setTimeout(() => aller(2), 0); }));

  // Liens « choisir ce service » ailleurs dans la page (hero, carte « Autre chose »)
  $$("[data-choisir]").forEach(a => a.addEventListener("click", e => {
    if (!choisir(a.dataset.choisir, false)) return;
    e.preventDefault();
    $("#devis").scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "start" });
    setTimeout(() => { const t = $("#etape2-titre", app); if (t) t.focus({ preventScroll: true }); }, reduit ? 0 : 500);
    history.replaceState(null, "", "#devis");
  }));

  /* Validation + envoi */
  const msg = $("#devis-message", app);
  function erreur(champ, idErreur, ko) {
    champ.setAttribute("aria-invalid", String(ko));
    $(idErreur, app).hidden = !ko;
    return ko;
  }
  function verifier(pourWhatsapp) {
    const nom = form.elements["nom"], tel = form.elements["tel"], message = form.elements["message"];
    const koNom = erreur(nom, "#erreur-nom", !nom.value.trim());
    const koTel = erreur(tel, "#erreur-tel", !pourWhatsapp && tel.value.replace(/\D/g, "").length < 10);
    const koMsg = erreur(message, "#erreur-message", etat.service === AUTRE && message.value.trim().length < 3);
    const premier = [koNom && nom, koTel && tel, koMsg && message].find(Boolean);
    if (premier) { premier.focus(); return false; }
    return true;
  }
  const CHAMPS = ["form-name", "champ-robot", "service", "estimation", "details", "nom", "tel", "email", "lieu", "creneau", "message"];
  const valeur = n => String((form.elements[n] && form.elements[n].value) || "").trim();
  const bouton = $("#bouton-envoi", app), texteBouton = bouton.innerHTML;

  function merci(texte) {
    form.hidden = true;
    $("#merci-texte", app).textContent = texte;
    $("#merci", app).hidden = false;
    $("#merci-titre", app).focus({ preventScroll: true });
    const panneau = $(".devis-panneau", app);
    if (panneau.getBoundingClientRect().top < 70) panneau.scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "start" });
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    msg.textContent = "";
    if (etat.etape !== 3) { aller(etat.service ? 3 : 1); return; }
    if (!verifier(false)) return;
    const estimation = valeur("estimation");
    const texteMerci = estimation === "À CHIFFRER" || !estimation
      ? `${prenom} a bien reçu votre demande et vous recontacte très vite avec son prix.`
      : `${prenom} a bien reçu votre demande (prix estimé : ${estimation}) et vous recontacte très vite pour confirmer le jour.`;
    // Anti-robots : champ piège rempli, ou envoi trop rapide après l'ouverture de la page
    if (valeur("champ-robot") || Date.now() - ouvertA < 3000) { merci(texteMerci); return; }
    bouton.disabled = true;
    bouton.textContent = "Envoi en cours…";
    try {
      const corps = new URLSearchParams(CHAMPS.map(n => [n, valeur(n)])).toString();
      const entetes = { "Content-Type": "application/x-www-form-urlencoded" };
      const cible = String(D.formulaire || "").replace(/\/+$/, "");
      if (!cible || location.origin === new URL(cible).origin) {
        const rep = await fetch("/", { method: "POST", headers: entetes, body: corps });
        if (!rep.ok) throw new Error(String(rep.status));
      } else {
        await fetch(cible + "/", { method: "POST", mode: "no-cors", headers: entetes, body: corps });
      }
      merci(texteMerci);
    } catch (err) {
      msg.textContent = `L'envoi n'a pas fonctionné. Appelez ${prenom} au ${D.telephone || ""} ou utilisez le bouton WhatsApp.`;
    } finally {
      setTimeout(() => { bouton.disabled = false; bouton.innerHTML = texteBouton; }, 8000);   // évite les envois en double
    }
  });

  $("#bouton-whatsapp", app).addEventListener("click", () => {
    msg.textContent = "";
    if (!verifier(true)) return;
    const infos = [
      ["Nom", valeur("nom")], ["Téléphone", valeur("tel")], ["Service", valeur("service")],
      ["Prix calculé sur le site", valeur("estimation")], ["Détails", valeur("details")],
      ["Commune", valeur("lieu")], ["Quand", valeur("creneau")],
    ].filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`);
    const texte = [`Bonjour ${prenom}, je souhaite un coup de main.`, "", ...infos, ...(valeur("message") ? ["", valeur("message")] : [])].join("\n");
    window.open(`https://wa.me/${encodeURIComponent(D.telInter || "")}?text=${encodeURIComponent(texte)}`, "_blank", "noopener");
    msg.textContent = "Votre message est prêt dans WhatsApp : il ne reste plus qu'à appuyer sur « Envoyer ».";
  });

  $("#nouvelle-demande", app).addEventListener("click", () => {
    form.reset();
    etat.service = null; etat.reponses = []; etat.depl = 0; etat.max = 1; etat.communeTrouvee = null;
    aide.textContent = AIDE_DEFAUT; aideBloc.classList.remove("ok");
    $("#merci", app).hidden = true;
    form.hidden = false;
    mettreAJour(false);
    aller(1);
  });

  // Départ : service présélectionné (pages service) ou étape 1
  mettreAJour(false);
  if (!(app.dataset.service && choisir(app.dataset.service, false))) aller(1, false);
}

entete();
barreMobile();
filtres();
calculateur();
