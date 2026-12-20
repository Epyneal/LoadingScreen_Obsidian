# Loading Screen

## Graph · POC 3 sur la base 1.1.0

Dans la palette de commandes, **Loading Screen: Preview Graph** calcule et rejoue le graphe du coffre en cinq secondes environ, quel que soit le mode sélectionné. Cliquez ou appuyez sur Échap pour fermer. Pour utiliser le graphe au démarrage, sélectionnez **Paramètres → Loading Screen → Display mode → Graph (experimental)**. **Open preview** permet également de préparer le cache immédiatement. Les fonds, la taille, la position et le fondu restent réglables. Le média de la V1.1 reste disponible en revenant à Minimal ou Detailed.

Pour tester la branche sur une installation 1.1.0, sauvegardez le dossier du plugin hors du coffre, puis remplacez uniquement `main.js`. Le manifeste et le WebM restent ceux de la 1.1.0. Pour recharger le code sans redémarrage, désactivez et réactivez Loading Screen. Vérifiez ensuite sa position sous **Load order** car cette manipulation peut le placer en dernier. Pour revenir à la version initiale, sélectionnez votre mode précédent et restaurez le `main.js` sauvegardé, puis rechargez le plugin. **Reset settings** supprime aussi les imports et ne convient pas à ce retour arrière.

### Rythme du démarrage

Le POC 2 appliquait une courbe temporelle qui pouvait révéler les derniers nœuds en environ trois secondes. Le dessin s’arrêtait vers 6,7 secondes, même si le coffre était encore en cours d’ouverture.

Le POC 3 estime l’avancement à partir des plugins observés, de l’arrivée des fichiers et dossiers ([événement create du coffre](https://docs.obsidian.md/Reference/TypeScript+API/Vault/on('create'))), de l’initialisation et de la résolution des métadonnées, puis de la restauration de l’espace de travail. L’ordre, le plugin en cours et certains indicateurs d’initialisation sont internes à Obsidian et peuvent changer. Le temps écoulé complète les signaux manquants. L’animation avance sans revenir en arrière et ne prétend pas mesurer un pourcentage global.

Après une ouverture réussie, le plugin conserve pour ce coffre la durée lissée depuis l’apparition du mode Graph, la part estimée de la phase des plugins et le nombre d’entrées observées. Ces trois valeurs restent dans le stockage local sous `loading-screen:pace-v1`. Échap, le minuteur de secours, les aperçus et les ouvertures sans graphe ne modifient pas cette estimation.

En cas de ralentissement, le dessin descend à environ 10 images/s et une légère pulsation d’opacité reste active. Un blocage du moteur graphique ou du thread d’interface peut néanmoins retarder l’affichage ou la prise en compte d’une nouvelle étape. [onLayoutReady](https://docs.obsidian.md/Reference/TypeScript+API/Workspace/onLayoutReady) libère immédiatement l’interface, même si la construction est incomplète. Aucun délai minimal n’est imposé.

### Réglages du mode Graph

| Réglage | Effet |
| --- | --- |
| **Graph size** | Taille du graphe de 10 à 100 %. Au premier chargement, reprend la taille de l’ancien POC. Les changements ultérieurs restent indépendants des médias. |
| **Node size** | Multiplicateur de 25 à 200 %. Les positions restent identiques. Les grands nœuds peuvent se chevaucher. |
| **Show loading details** | Affiche sous le graphe le statut de Detailed, puis les étapes du coffre quand elles sont observables. Désactivé par défaut. L’aperçu utilise le message générique. |
| **Isolated nodes**, **Leaves**, **Branches**, **Hubs**, **Core** | Couleurs des nœuds selon leur nombre de voisins, respectivement 0, 1, 2–8, 9–34 et 35 ou plus. |
| **Connections** et **Connection opacity** | Couleur et opacité des liens de 0 à 100 %. La valeur initiale est de 36 %. À zéro, le tracé et ses impulsions sont masqués. |
| **Restore colors** | Rétablit la palette automatique selon le fond. Les tailles, l’opacité et les médias restent inchangés. |

Le cache de disposition reste celui du POC 2. Le tag local `graph-poc-2` conserve le commit `5e11754`. Pour retrouver ce rendu, restaurez son `main.js`, puis rechargez le plugin. Les champs propres au POC 3 sont ignorés par le POC 2.

### Comparer avec le graphe global

Le premier POC est conservé sous le tag local `graph-poc-1` (commit `4e494f6`). Il ne retenait que les fichiers Markdown. Les orphelins étaient placés après la simulation et les échelles horizontale et verticale différaient. La fenêtre étirait donc les amas et leur périphérie.

Le plugin lit le `graph.json` de la configuration active lors de la préparation. Après avoir modifié les [filtres du graphe global](https://obsidian.md/help/plugins/graph), enregistrez-les et relancez l’aperçu. Rouvrez les paramètres de Loading Screen pour lire **Last graph preview or refresh**. Les compteurs distinguent les fichiers, les tags et les cibles non résolues, puis indiquent combien de nœuds et de liens ont été dessinés sur le total après filtrage.

- Les fichiers indexés proviennent de `MetadataCache.getCachedFiles()` et leurs relations de [resolvedLinks](https://docs.obsidian.md/Reference/TypeScript+API/MetadataCache/resolvedLinks). Un trait regroupe les liens entre deux nœuds, dans les deux sens. Les boucles sont exclues. Les tags du corps et des propriétés sont réunis sans distinction de casse.
- Les interrupteurs des tags, pièces jointes, orphelins et cibles non résolues sont repris. Les fichiers Canvas et Bases restent éligibles lorsque les pièces jointes sont masquées. Les exclusions utilisent `isUserIgnored` si disponible. Ces interfaces internes peuvent évoluer. En leur absence, l’inventaire du coffre peut différer. Une recherche native non vide suspend la préparation, car son langage de requête n’est pas reproduit.
- Les plafonds restent de 3 000 nœuds et 7 000 liens. En cas de dépassement du nombre de nœuds, les plus connectés passent en premier. Les liens sont limités dans l’ordre des indices retenus. Cette sélection peut écarter des groupes entiers.

### Disposition et démarrage

- Le Worker applique une répulsion symétrique à toutes les paires, y compris les orphelins. L’attraction centrale dépend du nombre de voisins et les ressorts entre nœuds très connectés sont assouplis. Un dernier passage espace les nœuds proches et ajuste la disposition à un disque. Les deux axes ont la même échelle. Les forces sont propres au POC et indépendantes des curseurs natifs. La taille et la teinte dépendent du nombre de voisins. La vague lumineuse se propage depuis les nœuds centraux.
- Le mode Graph vérifie les relations cinq secondes après ouverture ou après la dernière notification `resolved`. Le calcul est réutilisé si les paires et le nombre de nœuds sont identiques. Le [stockage local du coffre](https://docs.obsidian.md/Reference/TypeScript+API/App/saveLocalStorage) (Obsidian 1.8.7+) conserve uniquement les coordonnées, degrés, temps d’apparition et indices des liens sous `loading-screen:graph-v2`. Le POC 1 conserve son cache séparé. Aucun fichier de graphe dans le coffre. Sans cache valide, le démarrage utilise Minimal. Sur une version sans cette API, seul l’aperçu Graph est disponible.
- Au démarrage, le plugin lit le cache sans parcourir le coffre. Le rendu Canvas utilise un Worker avec OffscreenCanvas quand disponible et limite le dessin à 32 images/s et 2,6 mégapixels. La réduction des animations affiche le graphe complet fixe. La marque `loading-screen:graph-drawn` indique le retour du premier dessin, sans garantie de présentation à l’écran.

### Vérification

Exécutez `node --test test.cjs`. En complément, vérifiez l’aperçu dans le coffre puis comparez plusieurs démarrages à froid en Detailed et en Graph, à ordre de chargement identique. Les mesures en navigateur avec une API Obsidian simulée ne permettent pas de conclure sur le surcoût au démarrage réel.

## Référence V1.1

Loading Screen 1.1.0 personnalise l’écran de démarrage d’Obsidian Desktop. Le mode **Minimal**, activé par défaut, conserve la disposition et les personnalisations de la V1.0. Le WebM par défaut est transparent, muet et lu en boucle. Son canal alpha laisse voir le fond uni, le dégradé ou l’image choisie. Le fond par défaut est noir et le fondu de sortie dure 220 ms quand l’espace de travail est prêt.

## Installation locale

1. Repérez le dossier de configuration actif du coffre. Un dossier personnalisé peut remplacer `.obsidian`. Fermez complètement Obsidian.
2. Pour une première installation, sauvegardez `community-plugins.json`, puis copiez le dossier `loading-screen` dans le sous-dossier `plugins` du dossier actif. Redémarrez et activez **Loading Screen** dans **Modules complémentaires**.
3. Pour une mise à jour, remplacez uniquement `main.js`, `manifest.json` et `animation.webm` dans le dossier du plugin. Les réglages et imports existants restent dans ce dossier.

Les paramètres s’ouvrent dans **Paramètres → Loading Screen**. Le dossier contient le plugin exécutable et son WebM d’origine. Aucune compilation ou dépendance supplémentaire n’est requise.

## Paramètres

| Réglage | Fonction |
| --- | --- |
| **Display mode** | **Minimal** conserve la disposition d’origine. **Detailed** réduit et surélève légèrement l’animation pour faire place au message de chargement. Les réglages de fond, de taille, de position et de fondu s’appliquent aux deux modes. |
| **Background** | Couleur unie, dégradé à deux couleurs et angle de 0 à 360°, ou image recadrée pour couvrir la fenêtre. La couleur unie sert de repli si l’image est absente ou illisible. Formats PNG, JPEG, WebP, AVIF et BMP jusqu’à 20 Mio. |
| **Animation** | Animation d’origine ou import WebM, MP4 ou GIF jusqu’à 50 Mio. Les vidéos sont muettes et en boucle. Un GIF suit la durée et les répétitions intégrées au fichier. Le codec du MP4 doit être pris en charge par Obsidian. |
| **Size**, **Horizontal position**, **Vertical position** | Taille de 10 à 100 % et alignement horizontal et vertical de 0 à 100 %. Les valeurs 50 % centrent l’animation. |
| **Fade-out duration** | Fondu de 0 à 2 000 ms. La préférence système de réduction des animations supprime le fondu. |
| **Preview** | Aperçu plein écran du mode sélectionné. **Detailed** utilise le texte générique en dehors du démarrage. Cliquez ou appuyez sur Échap pour tester le fondu. |
| **Reset settings** | Après confirmation, restaure les valeurs par défaut et supprime les copies importées par le plugin. Les fichiers d’origine restent accessibles à leur emplacement initial. |
| **Community plugin position** | Position dans la liste enregistrée pour le coffre. **Move to first…** demande une confirmation, déplace uniquement Loading Screen, puis indique qu’un redémarrage est nécessaire. Le bouton est désactivé si le plugin est déjà premier. |

Les paramètres et les copies des médias sont enregistrés dans le dossier local du plugin, sous `data.json` et `media/`. Les références sont relatives à la configuration du coffre. Le plugin valide les imports avec le moteur média d’Obsidian, sans téléversement par le plugin. Pour sauvegarder vos réglages, conservez `data.json` et `media/` ensemble.

## Démarrage et validation

Le plugin lit les réglages de façon asynchrone, sans bloquer le chargement d’Obsidian. Si l’espace de travail est déjà prêt, l’écran est ignoré. Le signal `onLayoutReady` rend immédiatement la fenêtre interactive. Échap ferme l’écran, une erreur d’animation le retire et un minuteur de secours intervient après 60 s lorsque le thread d’interface répond.

En mode **Detailed**, Loading Screen lit l’identifiant que le gestionnaire natif renseigne pendant le chargement d’un plugin, puis affiche le nom de son manifeste. En l’absence d’un identifiant ou d’un nom exploitable, le texte revient à **Loading Obsidian…**. Le nouveau texte apparaît avec un court fondu, désactivé si le système demande moins d’animations. **Workspace ready** correspond au signal de restauration de la disposition. Un plugin chargé entre deux images peut passer trop vite pour être affiché.

Exécutez `node --test test.cjs` pour tester le rendu des deux modes, le signal natif et son repli, les réglages, la persistance, l’ordre et la fermeture de l’écran. Dans Obsidian, les entrées de performance `loading-screen:` indiquent l’insertion, la première image vidéo présentée au compositeur quand l’API est disponible, la disponibilité de l’espace de travail et le retrait. Le premier affichage reste soumis à la disponibilité du moteur de rendu.

## Diffusion future

La version minimale déclarée est 1.7.2. L’interface de réglages utilise l’API native et l’écriture de l’ordre passe par l’adaptateur du coffre. Obsidian ne fournit pas d’API publique de réordonnancement des plugins. La V1 utilise le tableau `community-plugins.json` du dossier de configuration actif et aligne l’ordre en mémoire quand cette représentation est disponible et concorde. Ce point devra être revérifié sur les versions visées avant diffusion.

L’identifiant du plugin en cours de chargement est lu sans modifier le gestionnaire. Ce champ interne a été vérifié sur Obsidian 1.15.1. Les versions qui ne l’exposent pas utilisent le texte générique en mode **Detailed**.

Le paquet de distribution devra livrer le WebM d’origine avec le plugin. Avant toute soumission, validez la méthode d’empaquetage des médias, les conditions de diffusion du WebM et le choix de licence.

[Installation locale dans Obsidian](https://docs.obsidian.md/plugins/build) · [Paramètres natifs](https://docs.obsidian.md/plugins/ui/settings) · [Chargement des plugins](https://docs.obsidian.md/plugins/guides/load-time)
