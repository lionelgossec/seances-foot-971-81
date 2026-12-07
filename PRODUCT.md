# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Un seul utilisateur : Lionel, éducateur de foot jeunes en catégorie U8/U9, dans un club du Tarn. Il a environ 40 enfants cette saison et travaille en général avec 5 à 6 éducateurs adultes. Il prépare ses séances chez lui, sur ordinateur ou téléphone, puis les conduit sur le terrain avec son téléphone. Les autres éducateurs suivent ses consignes mais n'utilisent pas l'appli.

## Product Purpose

Préparer vite une séance d'entraînement adaptée au groupe du jour, puis la dérouler sur le terrain sans papier. L'appli tient une bibliothèque d'exercices avec schémas. Elle propose une séance qui respecte la trame du club, calcule le minutage et guide les rotations. C'est réussi quand une séance se prépare en quelques minutes et que le terrain se déroule sans improvisation sur le timing.

## Positioning

Elle est construite autour de la vraie trame de séance de Lionel, et non d'un modèle générique de planification sportive :

- un échauffement collectif avec tout le groupe ;
- 3 à 5 ateliers en rotation, avec un groupe et un éducateur par atelier ;
- un temps de rotation fixe entre les blocs ;
- un match final d'au moins 15 minutes, s'il est décidé.

L'appli fait les calculs de cette trame : durée des ateliers, taille des groupes, alertes de dépassement et « qui va où » à chaque rotation. Elle s'appuie sur une bibliothèque personnelle que l'IA aide à enrichir.

## Operating Context

- **Créneaux récurrents** : mardi 18h30–19h45, sans match par défaut, et samedi 10h00–11h30, avec match. Pas d'entraînement pendant les vacances.
- **Échauffement habituel** : activation et motricité (course à faible intensité, pas chassés, montées de genoux, talons-fesses, flexions, accélérations), ou relais par groupes de 4, avec ou sans ballon.
- **Mode terrain** : utilisé debout, téléphone en main, en plein air, pendant que l'éducateur encadre.
- **Préparation** : sur ordinateur ou téléphone, avec une synchronisation entre les appareils.
- **Groupes d'enfants** : constitués dans une autre appli de Lionel, Groupes Foot, puis collés en texte.
- **Veille d'exercices** : une tâche planifiée deux fois par semaine (dimanche et jeudi) dépose des exercices dans l'onglet « À valider ».

## Capabilities and Constraints

- **Bibliothèque d'exercices** :
  - fiche (catégorie Échauffement ou Atelier, type, thème, durée, joueurs, matériel, consignes, variantes, source) ;
  - schéma de terrain éditable au doigt ;
  - export PDF et PNG.
- **Séances** :
  - demande avec effectif, durée, éducateurs, nombre d'ateliers, thèmes, match, échauffement réglé à part, transition, durée d'atelier, doublement des ateliers en option et matériel ;
  - proposition par règles ou par IA ;
  - notes de séance et notes par exercice.
- **Mode terrain** : minuteur avec signal à chaque rotation, écran maintenu allumé, affichage de « qui va où ».
- **Assistant IA** (clé personnelle OpenAI ou Gemini, facultatif) :
  - création d'exercice par une phrase ;
  - import depuis un texte ou une photo ;
  - affinage en discutant ;
  - création pour une place précise d'une séance.
- **Technique** : PWA statique hébergée sur GitHub Pages, données locales d'abord, synchronisation Supabase (offre gratuite) et fonctionnement hors ligne.
- **Budget** : 0 € d'hébergement ; seul l'usage de l'IA coûte quelque chose, quelques centimes.
- **Vocabulaire à garder** : séance, échauffement collectif, atelier, rotation, transition, éducateur, thème, À valider, mode terrain.
- **Non décidé** : intégration directe avec Groupes Foot, au-delà du copier-coller.

## Brand Commitments

- Nom : « Séances Foot ».
- Aucun nom, logo ni couleur de club.
- Interface et textes en français, en tutoyant l'utilisateur.

## Evidence on Hand

- Bibliothèque de départ : 20 exercices classiques U8/U9 (`js/seed.js`).
- Pas de témoignages, d'utilisateurs tiers, de chiffres d'usage ni de logo : n'en inventer aucun.

## Product Principles

1. **La trame réelle passe d'abord** : les calculs de temps et de rotation doivent toujours être justes, et les écarts signalés plutôt que masqués.
2. **Le terrain est le moment de vérité** : tout ce qui sert pendant la séance se lit et s'actionne en un coup d'œil, d'une main.
3. **Simple pour un adulte non technique** : aucun réglage obligatoire n'est caché derrière du jargon, et les valeurs par défaut font le travail.
4. **L'IA aide, Lionel décide** : tout ce qu'elle produit reste modifiable et passe par sa validation.
5. **Pas de fabrication** : les exercices importés sont reformulés et sourcés.

## Accessibility & Inclusion

- L'appli doit rester utilisable par d'autres adultes non techniques, parents bénévoles ou éducateurs débutants : libellés clairs, pas de jargon, cibles tactiles confortables, erreurs expliquées en clair.
- Lisibilité en extérieur au soleil, pour le mode terrain.
