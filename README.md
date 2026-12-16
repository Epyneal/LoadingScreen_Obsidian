# Loading Screen

Loading Screen est un plugin de preuve de concept pour Obsidian Desktop. Au démarrage, il affiche une animation muette et la retire quand l’espace de travail signale qu’il a restauré sa disposition. Le plugin utilise l’API `workspace.onLayoutReady`. Obsidian doit avoir commencé à charger les plugins communautaires pour que l’écran puisse apparaître.

## Installation locale

1. Repérez le dossier de configuration actif du coffre, y compris si un dossier personnalisé remplace `.obsidian`. Fermez complètement Obsidian.
2. Sauvegardez `community-plugins.json` hors de la configuration active. Copiez le dossier `loading-screen` de ce dépôt dans le sous-dossier `plugins` du dossier de configuration actif.
3. Ajoutez `"loading-screen"` au début du tableau dans `community-plugins.json`. Si l’identifiant figure déjà dans le tableau, déplacez-le. Gardez les autres entrées dans leur ordre initial.
4. Redémarrez Obsidian. Les plugins communautaires doivent être autorisés sur ce coffre.

Le dossier du plugin contient `manifest.json`, `main.js` et `animation.webm`. Aucune compilation ou dépendance supplémentaire n’est requise. L’animation VP9 du POC dure 3,003 secondes et est lue en boucle pendant le chargement. Le plugin lance la lecture de façon asynchrone. Au signal `onLayoutReady`, il libère immédiatement les interactions et lance un fondu de 220 ms. Il le saute si le système demande moins d’animations.

Échap ferme l’écran. Une erreur de lecture le retire immédiatement. Un délai de secours de 60 secondes le retire si l’espace de travail tarde à se déclarer prêt et que le thread d’interface répond.

## Validation

- Lancez `node test.cjs` pour vérifier le cycle de vie simulé, y compris les chemins de configuration personnalisés, la fermeture sur Échap et la récupération après une erreur média.
- Sur Obsidian Desktop, comparez plusieurs démarrages du même coffre avec et sans le plugin. Relevez le temps jusqu’à `onLayoutReady` avec le même point de départ pour les deux séries.
- Dans les outils de développement, relevez les entrées de performance dont le nom commence par `loading-screen:`. Elles indiquent l’insertion de l’écran, la première image vidéo présentée au compositeur quand l’API est disponible, le signal de disponibilité de l’espace de travail et le retrait de l’écran.
- Un démarrage rapide peut terminer avant la fin d’une boucle. Vérifiez la boucle entière pendant un démarrage suffisamment long ou en lisant le même WebM avec les mêmes attributs vidéo dans le moteur d’Obsidian.
- L’ordre dans `community-plugins.json` concerne les plugins communautaires du coffre. Le premier affichage réel dépend aussi de la disponibilité du moteur de rendu au démarrage.

### Mesures du POC

Sur Obsidian Desktop 1.15.1 sous Windows, trois démarrages après fermeture complète ont présenté la première image entre 2,82 et 3,07 s après le début de la navigation du moteur de rendu, avec 2,11 à 2,32 s d’avance sur le signal de disponibilité de l’espace de travail. L’écran a été retiré 253 à 296 ms après ce signal.

Les rechargements instrumentés avec la fenêtre visible ont donné une médiane de 3,39 s jusqu’à la disponibilité de l’espace de travail sans le plugin (2 essais) et de 3,40 s avec le plugin (4 essais). Cet échantillon ne montre pas de ralentissement notable. Il ne suffit pas à isoler le coût du plugin à froid ni à extrapoler à d’autres coffres.

Deux essais de lecture du WebM au premier plan dans le moteur d’Obsidian ont confirmé deux boucles chacun, avec respectivement 2 et 7 images perdues sur 185. Les mesures de disponibilité et de vidéo proviennent des repères du moteur de rendu. La fluidité parfaite à chaque démarrage reste à vérifier sur d’autres configurations.
Pour retirer le POC, fermez Obsidian, retirez `"loading-screen"` de `community-plugins.json`, puis retirez son dossier de `plugins`. Utilisez la sauvegarde intégrale uniquement si aucune autre modification de la liste n’est intervenue.

[Documentation Obsidian sur l’installation locale](https://docs.obsidian.md/plugins/build) · [Chargement des plugins et `onLayoutReady`](https://docs.obsidian.md/plugins/guides/load-time)