# Loading Screen 1.2.0

Loading Screen personnalise l’écran de démarrage d’Obsidian Desktop à partir de la version 1.7.2. Choisissez un mode dans **Paramètres → Loading Screen → Display mode**.

| Mode | Au démarrage |
| --- | --- |
| **Minimal** (par défaut) | Affiche l’animation sur le fond choisi. Par défaut, le WebM transparent tourne en boucle, sans son, sur fond noir. |
| **Detailed** | Réduit et surélève légèrement l’animation pour afficher le nom du plugin en cours de chargement ou **Loading Obsidian…**. |
| **Graph** (nouveau en 1.2.0) | Dessine progressivement le graphe du coffre à partir d’une disposition préparée localement. Les détails de chargement sont facultatifs. |

Le mode Graph au démarrage nécessite le [stockage local du coffre](https://docs.obsidian.md/Reference/TypeScript+API/App/saveLocalStorage), disponible depuis Obsidian 1.8.7. Sans cache valide, l’animation habituelle prend le relais en **Minimal** ou en **Detailed** si **Show loading details** est activé. L’aperçu Graph fonctionne aussi sans stockage local.

## Installation et mise à jour locales

1. Repérez le dossier de configuration actif du coffre, généralement `.obsidian`. Fermez complètement Obsidian.
2. Pour une première installation, sauvegardez `community-plugins.json`, puis créez `plugins/loading-screen/` dans le dossier de configuration. Pour une mise à jour, sauvegardez le dossier du plugin hors du coffre.
3. Copiez uniquement `main.js`, `manifest.json` et `animation.webm` depuis [loading-screen/](loading-screen/) dans ce dossier de plugin. Conservez `data.json` et `media/` sur place. Aucune compilation n’est nécessaire.
4. Redémarrez Obsidian et activez **Loading Screen** dans **Modules complémentaires** si nécessaire. Vérifiez sa position dans **Load order**. Un plugin chargé tardivement peut apparaître très brièvement.

La mise à jour conserve le mode sélectionné, les médias et les réglages existants. Pour revenir à **Minimal** ou **Detailed**, changez simplement de mode. **Reset settings** efface aussi les imports et le cache.

## Préparer le mode Graph

1. Ouvrez le coffre et lancez **Loading Screen: Preview Graph** dans la palette de commandes. Cette commande prépare la disposition et la rejoue en cinq secondes environ, sans changer le mode sélectionné. Cliquez ou appuyez sur Échap pour fermer l’aperçu.
2. Sélectionnez **Graph** dans **Display mode** pour l’utiliser au prochain démarrage. **Open preview** permet alors de préparer ou de vérifier le graphe après chaque modification.
3. Après avoir modifié les [filtres du graphe global](https://obsidian.md/help/plugins/graph), enregistrez-les et relancez l’aperçu. Rouvrez les paramètres pour consulter **Last graph preview or refresh**. Les compteurs indiquent les fichiers, les tags et les cibles non résolues, ainsi que les nœuds et les liens dessinés sur le total après filtrage.

### Réglages du graphe

| Réglage | Effet |
| --- | --- |
| **Graph size** | Taille du graphe de 10 à 100 %. Si aucune taille de graphe n’est enregistrée, reprend celle du média. Les changements ultérieurs restent indépendants des médias. |
| **Node size** | Multiplicateur de 25 à 200 %. Les positions restent identiques. Les grands nœuds peuvent se chevaucher. |
| **Show loading details** | Affiche sous le graphe le statut de Detailed, puis les étapes du coffre quand elles sont observables. Désactivé par défaut. L’aperçu utilise le message générique. |
| **Isolated nodes**, **Leaves**, **Branches**, **Hubs**, **Core** | Couleurs des nœuds selon leur nombre de voisins, respectivement 0, 1, 2–8, 9–34 et 35 ou plus. |
| **Connections** et **Connection opacity** | Couleur et opacité des liens de 0 à 100 %. La valeur initiale est de 36 %. À zéro, le tracé et ses impulsions sont masqués. |
| **Restore colors** | Rétablit la palette automatique selon le fond. Les tailles, l’opacité et les médias restent inchangés. |

### Filtres et limites

Le plugin lit `graph.json` dans le dossier de configuration actif. **Videz la recherche du graphe global avant de préparer Graph.** Une requête non vide suspend la préparation et invalide la disposition précédente. Il en va de même si aucun nœud ne correspond aux filtres.

- Les fichiers indexés proviennent de `MetadataCache.getCachedFiles()` et leurs relations de [resolvedLinks](https://docs.obsidian.md/Reference/TypeScript+API/MetadataCache/resolvedLinks). Un trait regroupe les liens entre deux nœuds, dans les deux sens. Les boucles sont exclues. Les tags du corps et des propriétés sont réunis sans distinction de casse.
- Les interrupteurs des tags, pièces jointes, orphelins et cibles non résolues sont repris. Les fichiers Canvas et Bases restent éligibles lorsque les pièces jointes sont masquées. Les exclusions utilisent `isUserIgnored` si disponible. Ces interfaces internes peuvent évoluer. En leur absence, l’inventaire du coffre peut différer.
- Les plafonds restent de 3 000 nœuds et 7 000 liens. En cas de dépassement du nombre de nœuds, les plus connectés passent en premier. Les liens sont limités dans l’ordre des indices retenus. Cette sélection peut écarter des groupes entiers.

La disposition est calculée dans un Worker avec une échelle identique sur les deux axes. Les forces sont indépendantes des curseurs natifs du graphe global. La vague lumineuse se propage depuis les nœuds centraux. Avec la réduction des animations, le graphe s’affiche en entier et reste fixe.

### Rythme du démarrage

Le dessin suit les plugins observés, l’arrivée des fichiers et dossiers, l’initialisation et la résolution des métadonnées, puis la restauration de l’espace de travail. Le temps écoulé complète les signaux manquants. Cette progression est une estimation, sans pourcentage global. Le rendu Canvas utilise OffscreenCanvas dans un Worker si possible et se limite à 32 images/s et 2,6 mégapixels. En cas de ralentissement, il passe à environ 10 images/s.

## Médias et réglages communs

Le fond, la position et le fondu s’appliquent aux trois modes. Les réglages de l’animation sont accessibles en **Minimal** et **Detailed**.

| Réglage | Fonction |
| --- | --- |
| **Background** | Couleur unie, dégradé à deux couleurs et angle de 0 à 360°, ou image recadrée pour couvrir la fenêtre. La couleur unie sert de repli si l’image est absente ou illisible. Formats PNG, JPEG, WebP, AVIF et BMP jusqu’à 20 Mio. |
| **Animation** | Animation d’origine ou import WebM, MP4 ou GIF jusqu’à 50 Mio. Les vidéos sont muettes et en boucle. Un GIF suit la durée et les répétitions intégrées au fichier. Le codec du MP4 doit être pris en charge par Obsidian. |
| **Size**, **Horizontal position**, **Vertical position** | Taille de 10 à 100 % et alignement horizontal et vertical de 0 à 100 %. Les valeurs 50 % centrent l’animation. |
| **Fade-out duration** | Fondu de 0 à 2 000 ms (220 ms par défaut). La préférence système de réduction des animations supprime le fondu. |
| **Preview** | Aperçu plein écran du mode sélectionné. Les détails de chargement utilisent le texte générique. Cliquez ou appuyez sur Échap pour tester le fondu. |
| **Reset settings** | Après confirmation, restaure les valeurs par défaut et supprime les copies importées, la disposition du graphe et l’historique de démarrage. Les fichiers d’origine restent accessibles à leur emplacement initial. |
| **Community plugin position** | Position dans la liste enregistrée pour le coffre. **Move to first…** demande une confirmation, déplace uniquement Loading Screen, puis indique qu’un redémarrage est nécessaire. Le bouton est désactivé si le plugin est déjà premier. |

## Données locales

- **Réglages et médias** — `data.json` et `media/` restent dans le dossier du plugin. Sauvegardez-les ensemble. Le plugin valide les imports avec le moteur média d’Obsidian et ne les téléverse pas.
- **Disposition** — `loading-screen:graph-v2` contient uniquement des coordonnées, des degrés, des temps d’apparition et des indices de liens. Les noms et les chemins des notes restent hors du cache. Au démarrage, Graph lit cette entrée sans parcourir le coffre. Il vérifie les relations cinq secondes après l’ouverture ou la dernière notification `resolved` et réutilise la disposition si le nombre de nœuds et les paires de liens sont identiques.
- **Rythme** — `loading-screen:pace-v1` conserve la durée lissée depuis l’apparition du graphe, la part estimée de la phase des plugins et le nombre d’entrées observées. Seuls les démarrages Graph réussis alimentent cet historique. Les aperçus, Échap et le minuteur de secours le laissent intact.

Les deux clés appartiennent au stockage local d’Obsidian pour ce coffre. Elles ne créent aucun fichier dans le dépôt. Conservez ce stockage lors d’une mise à jour. Les réglages, les imports et les éventuelles copies locales du cache doivent rester hors de Git.

## Démarrage et compatibilité

Le plugin lit les réglages de façon asynchrone, sans bloquer le chargement d’Obsidian. Si l’espace de travail est déjà prêt, l’écran est ignoré. Le signal `onLayoutReady` rend immédiatement la fenêtre interactive. Échap ferme l’écran, une erreur d’animation le retire et un minuteur de secours intervient après 60 s lorsque le thread d’interface répond.

En mode **Detailed**, Loading Screen lit l’identifiant que le gestionnaire natif renseigne pendant le chargement d’un plugin, puis affiche le nom de son manifeste. En l’absence d’un identifiant ou d’un nom exploitable, le texte revient à **Loading Obsidian…**. Le nouveau texte apparaît avec un court fondu, désactivé si le système demande moins d’animations. **Workspace ready** correspond au signal de restauration de la disposition. Un plugin chargé entre deux images peut passer trop vite pour être affiché.

Certains signaux de chargement et filtres sont internes à Obsidian et peuvent changer. Le bouton **Move to first…** utilise `community-plugins.json` dans la configuration active et aligne l’ordre en mémoire quand les listes concordent.

## Vérification

À la racine du dépôt, exécutez `node --check loading-screen/main.js` puis `node --test test.cjs` (Node.js 26 testé). La suite simule Obsidian et vérifie les trois modes, les transitions entre modes, les imports, l’ordre de chargement, les filtres, le cache et la fermeture de l’écran.

Pour vérifier le rendu réel, testez chaque aperçu puis comparez les démarrages à froid à ordre de chargement identique. Les marques de performance `loading-screen:` indiquent l’insertion, la première image vidéo ou le premier dessin du graphe selon les API disponibles, la disponibilité de l’espace de travail et le retrait. Elles ne garantissent pas l’instant de présentation à l’écran.
