# Tous Ensemble au Cinéma avec Culture Relax, 2e édition

Landing page de l'opération (9 et 10 janvier 2027), destinée au domaine tousensembleaucinema.fr.

- Site statique : `index.html` + dossier `assets/`. Aucun build, déployable tel quel sur Vercel.
- Accessibilité : panneau « Affichage et FALC » (lecture FALC, couleurs Standard / Sombre / Contraste renforcé, taille du texte, réduction des animations), réglages mémorisés, audit axe sans erreur dans les trois modes.
- **Programmation en direct** : `api/seances.js` lit le tableau de l'article Culture Relax (Strapi) et place chaque ville sur la carte (geo.api.gouv.fr). Il suffit de modifier l'article ; la page suit en 10 minutes environ.
- **Liens de réservation** : `data/liens.json`, un lien par cinéma. Sans lien, le bouton propose de chercher le site du cinéma.
- Une page par film (/film/le-corset…) : bande-annonce et résumé lus dans Strapi par `api/film.js`, liste des cinémas qui le projettent.
- La liste des 5 films est dans le bloc `<script id="data">` de `index.html`.
- Illustration © Marie Charlemagne.
- Les logos partenaires sont dans `assets/partenaires/`, dans l'ordre fourni par Culture Relax. Logos encore manquants (affichés en texte) : Ciné Relax, Cinewest, Grand Écran, Premium Events, Satellifacts.


## Brancher le tableau des inscriptions (Google Sheets)

La page peut lire directement le tableau des réponses au formulaire « Je participe ». Chaque nouvelle inscription devient une fiche cinéma, sans toucher au site.

1. Dans le tableau, créer un onglet **Site** qui ne contient que les colonnes publiques, avec en A1 :
   `=QUERY('Réponses au formulaire 1'!A:O;"select B,C,D,E,F,G,K,L,M,N,O where K = 'OUI'";1)`
   (région, réseau, nom du cinéma, rue, code postal, ville, participation, jour, horaire, film, accessibilité PMR). **Jamais** les noms, e-mails et téléphones des responsables.
2. Fichier > Partager > Publier sur le Web : choisir **uniquement l'onglet Site**, format **CSV**, puis Publier. Copier le lien.
3. Dans Vercel, réglages du projet > Environment Variables : ajouter `SHEET_CSV_URL` avec ce lien, puis redéployer.

Colonnes facultatives reconnues dans l'onglet Site : « Site du cinéma » (lien de réservation affiché sur la fiche), « Afficher » (mettre NON pour masquer une ligne).
Délai d'affichage d'une nouvelle réponse : environ 5 minutes côté Google, puis 10 minutes de cache côté site.
Si le tableau est injoignable, la page reprend automatiquement la liste de l'article Culture Relax.
