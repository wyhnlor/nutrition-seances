# Nutrition et séances

Appli Android en français (tutoiement) : HTML/CSS/JS sans dépendance, affichée dans une WebView.

- `app.js` interface et données, `calc.js` calculs, `scan.js` codes-barres, `app.css`, `foods.json` (Ciqual 2020 et USDA).
- `window.Natif` est le pont Java (`android/src`). Sans lui, la page marche dans un navigateur avec `localStorage`.
- Photo d'un plat : appel direct à l'API Claude (`Claude.java`, APK 1.4) avec la clé de l'utilisateur, gardée dans un fichier privé du téléphone ; ne jamais la donner aux pages, l'exporter ni la mettre dans le dépôt. Sans clé : partage vers l'appli Claude puis collage. Demande et lecture dans `calc.js` (`demandePlat`, `lirePlat`), modèle dans `DEMANDE` (`app.js`).
- Progression : `conseil` dans `calc.js` monte le poids au-delà de 10 répétitions (ou du haut de l'objectif s'il exclut 10).
- Ne jamais changer les identifiants ni la forme des données (`profil`, `j-<date>`, `p- r- c- e- t- s-`) : le téléphone contient de vraies données.

## Publier une modification sur le téléphone
1. Modifier les sources, vérifier avec `node --check app.js`, et tester la page dans un navigateur.
2. Lancer `node outils/publier.js` (Node seul suffit) : il augmente `version.json` et remplit `publication/`.
3. Envoyer le tout sur la branche `main`. Le téléphone lit `publication/version.json` sur `main` à l'ouverture et propose « Appliquer ». Une demande de fusion non fusionnée n'atteint pas le téléphone.

Seul un changement dans `android/` demande un nouvel APK : augmenter `versionCode`, puis `node outils/build-apk.js` sur le PC qui a la clé (`android/cle`, jamais dans le dépôt). Si les pages ont besoin de ce nouvel APK, mettre son `versionCode` dans `min` de `version.json`.