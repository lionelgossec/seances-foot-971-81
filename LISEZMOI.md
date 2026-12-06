# Séances Foot

PWA pour préparer les séances d'entraînement foot U8/U9 : bibliothèque d'exercices avec schémas, séances en rotation, mode terrain avec minuteur, créneaux récurrents, assistant IA facultatif, synchronisation ordi / téléphone.

Sans configuration, l'appli fonctionne déjà : les données restent sur l'appareil. Les étapes 2 et 3 ajoutent la synchronisation et l'IA.

## 1. Mettre en ligne sur GitHub Pages (gratuit)

1. Sur github.com : **New repository**, par exemple `seances-foot`, en Public.
2. **Add file > Upload files** : dépose tout le contenu de ce dossier (`index.html`, `css`, `js`, `icons`, `sw.js`, `manifest.webmanifest`…), puis **Commit changes**.
3. **Settings > Pages** : Source = *Deploy from a branch*, Branch = `main`, dossier `/ (root)`, **Save**.
4. Après une minute, l'appli est en ligne sur `https://<ton-pseudo>.github.io/seances-foot/`.
5. Sur le téléphone, ouvre l'adresse puis **Ajouter à l'écran d'accueil** (Safari : bouton Partager ; Chrome : menu ⋮).

## 2. Synchroniser ordi et téléphone avec Supabase (gratuit)

1. Sur supabase.com : crée un compte puis **New project** (région Europe).
2. **SQL Editor > New query** : colle le contenu de `supabase/schema.sql`, puis **Run**.
3. **Authentication > URL Configuration** : dans *Site URL* et *Redirect URLs*, mets l'adresse GitHub Pages de l'étape 1.
4. **Project Settings > API** : copie la *Project URL* et la clé *anon public*.
5. Dans l'appli : **Réglages > Synchronisation > Configuration Supabase**, colle les deux valeurs, Enregistrer.
6. Saisis ton e-mail, ouvre le lien reçu **sur le même appareil**. Recommence sur le deuxième appareil avec le même e-mail.

## 3. Activer l'assistant IA (facultatif)

**Réglages > Assistant IA** : choisis OpenAI ou Gemini, colle ta clé, Enregistrer. La clé reste sur l'appareil (à saisir sur chaque appareil).

- OpenAI : payant à l'usage, quelques centimes par mois pour cet usage. Modèle par défaut : `gpt-6-luna`.
- Gemini : niveau gratuit avec une clé créée sur aistudio.google.com. Modèle par défaut : `gemini-3.8-flash`.

Les noms de modèles changent régulièrement : si une erreur indique un modèle inconnu, remplace-le dans le champ *Modèle* par un modèle actuel du fournisseur.

## Ajouter des exercices depuis Claude

- **Copier-coller** : demande à Claude un exercice au format JSON de l'appli (Exercices > Importer > *Voir le format attendu*), puis colle-le dans Importer. Il arrive dans « À valider ».
- **Directement** : avec le connecteur Supabase branché dans Claude, Claude peut insérer les exercices dans la table `exercises` (modèle de requête en bas de `supabase/schema.sql`). Ils arrivent aussi dans « À valider ».

## Mettre à jour l'appli

Remplace les fichiers modifiés sur GitHub. Dans `sw.js`, change le numéro de `CACHE` (par exemple `seances-foot-v2`) pour que les téléphones récupèrent la nouvelle version. Elle s'affiche au deuxième lancement.

## Sauvegarde

**Réglages > Mes données > Sauvegarder** télécharge un fichier JSON complet. **Restaurer** le recharge.
