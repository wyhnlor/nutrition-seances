# Nutrition et séances

Appli Android en français (tutoiement) : HTML/CSS/JS sans dépendance, affichée dans une WebView.

- `app.js` interface et données, `calc.js` calculs, `coach.js` conseils sur les programmes, `scan.js` codes-barres, `app.css`, `foods.json` (Ciqual 2020 et USDA).
- `window.Natif` est le pont Java (`android/src`). Sans lui, la page marche dans un navigateur avec `localStorage`.
- Photo d'un plat (APK 1.5) : sans clé payante. `Relais.java` chiffre la photo et la dépose sur ntfy.sh ; `relais/relais.js`, lancé avec la session Windows par `relais/installer.ps1`, la fait lire par Claude Code (`claude -p`, compte claude.ai, aucun outil) et renvoie la réponse chiffrée. Le code partagé et l'état sont dans `relais/etat/`, jamais dans le dépôt. Le chiffrement doit rester identique dans les deux fichiers. Demande et lecture dans `calc.js` (`demandePlat`, `lirePlat` ; étiquette d'un produit : `demandeEtiq`, `lireEtiq`, photo marquée `type: 'etq'`, puis `dlgFiche` dans `app.js` ; étiquette d'un complément : `demandeCompl`, `lireCompl`, `type: 'cpl'`, puis `dlgCompl`, les unités étant converties dans `calc.js`). Après une modification de `relais.js`, relancer le relais.
- Plat décrit sans photo : `dlgTexte` dans `app.js`, `demandeTexte` dans `calc.js`, `type: 'txt'`. Même chemin qu'une photo, avec une image blanche (l'APK 1.5 et le relais exigent une image). Réponse lue par `lirePlat`, produit gardé avec `txt: true`.
- Historique des plats estimés : produits `ia: true, off: true`, listés par `platsPhoto` dans `app.js` (écran d'ajout, recherche, Mes produits). Ne jamais les supprimer, le journal s'en sert ; `cache: true` les retire seulement de la liste.
- Poids cru : `pesesCrus` dans `calc.js` corrige à l'ouverture les féculents et légumineuses secs de `foods.json` (macros du cru, vitamines et minéraux du cuit ramenés au poids sec) et crée ceux qui manquent (`cru-<code du cuit>`). `profil.cru === false` remet le cuit en premier dans la recherche et les idées.
- Idée de repas (`repas.js`, sans réseau) : `proposer` ajuste les grammes de plats connus (`PLATS`, codes cuits) au reste de la journée : calories d'abord, puis macros, puis manques du jour et de la semaine. B12, D, iode et EPA sont signalés, pas poursuivis. Écran `dlgMenu` dans `app.js` ; aliments refusés dans `profil.sans`. `completer` part au contraire du repas déjà noté et propose jusqu'à 5 ajouts (`AJOUTS`, plus ce qui est souvent mangé à ce repas) : vitamines et minéraux d'abord, calories en plafond ; écran `dlgComp`, aliments absents du jour dans `profil.abs`.
- Progression : `conseil` dans `calc.js` monte le poids au-delà de 10 répétitions (ou du haut de l'objectif s'il exclut 10).
- Objectif en direct : `suivant` dans `calc.js` donne la série suivante d'après celle qu'on vient de cocher (`cibleDe`, `majCibles` dans `app.js`) ; `profil.dyn === false` le coupe.
- Coach (`coach.js`, sans réseau) : `analyser` compare les programmes aux études de `ETUDES` (résumés relus sur PubMed : ne rien y ajouter sans les avoir lus) et propose des modifications, chacune gardée seulement si la note globale (`note`) s'améliore. Écran `dlgCoach` et `accepter` dans `app.js` ; conseils refusés dans `profil.coach.non`.
- Progression, vue de tous les exercices : `vTous` et `tracerTous` dans `app.js` (une ligne par exercice, en % depuis la première séance de la période ; couleur = `verdict`).
- Repos : `Minuteur.java` (APK 1.6) sonne même appli fermée ; réglages `profil.repos` (secondes) et `profil.rm` (`appli`, `tel`, `non`).
- Enchaînement des programmes : `enchaine` dans `calc.js` (vert = fait dans ce tour, bleu = prochain) ; ordre dans `o`, `hors: true` pour exclure un programme ; jours d'entraînement dans `profil.jours` (0 = dimanche), projetés par `planning` dans le calendrier.
- Ne jamais changer les identifiants ni la forme des données (`profil`, `j-<date>`, `p- r- c- e- t- s-`) : le téléphone contient de vraies données.

## Publier une modification sur le téléphone
1. Modifier les sources, vérifier avec `node --check app.js`, et tester la page dans un navigateur.
2. Lancer `node outils/publier.js` (Node seul suffit) : il augmente `version.json` et remplit `publication/`.
3. Envoyer le tout sur la branche `main`. Le téléphone lit `publication/version.json` sur `main` à l'ouverture et propose « Appliquer ». Une demande de fusion non fusionnée n'atteint pas le téléphone.

Seul un changement dans `android/` demande un nouvel APK : augmenter `versionCode`, puis `node outils/build-apk.js` sur le PC qui a la clé (`android/cle`, jamais dans le dépôt). Si les pages ont besoin de ce nouvel APK, mettre son `versionCode` dans `min` de `version.json`.