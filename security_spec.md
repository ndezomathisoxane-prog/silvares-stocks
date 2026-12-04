# Spécification de Sécurité Firestore (Phase 0 TDD)

## 1. Invariants de Données (Master Source of Truth)
1. **Isolation par Organisation (Multi-Tenant)** : Chaque document `/workspaces/{orgId}` appartient à un unique `ownerId` (`request.auth.uid`). Aucun utilisateur non-propriétaire (hors administrateur plateforme vérifié) ne peut lire, lister, modifier ou supprimer un workspace ou ses sous-collections.
2. **Master Gate Relationnel** : Toute création, lecture unitaire, mise à jour ou suppression dans `/workspaces/{orgId}/boutiques`, `/products`, `/sales` et `/expenses` vérifie l’existence du workspace parent `/workspaces/{orgId}` et que `get(...).data.ownerId == request.auth.uid` (ou `isAdmin()`).
3. **Isolation PII** : Aucune adresse e-mail ou numéro de téléphone n’est stocké dans `/users/{userId}`. Les PII sont isolées dans `/users/{userId}/private/{docId}` avec lecture/écriture strictement réservée à `isOwner(userId)` ou `isAdmin()`.
4. **Anti-élévation de Privilèges** : Lors de la création de `/users/{userId}`, le champ `role` est strictement contraint à `'user'`. Seul `isAdmin()` peut écrire dans `/admins/{adminId}` ou modifier `role`.
5. **Intégrité Temporelle & Champs Immuables** : `createdAt == request.time` et `updatedAt == request.time` à la création ; `createdAt == existing().createdAt` et `updatedAt == request.time` à la mise à jour ; `ownerId`, `uid`, `id` et `workspaceId` sont immuables après création.
6. **Verrouillage des États Terminaux** : Une vente passée à `status == 'RETURNED'` et une dépense passée à `status == 'VALIDE'` ou `'REJETE'` ne peuvent plus être modifiées par un utilisateur standard.
7. **Requêtes `list` Sécurisées (Zéro lecture O(n))** : Les règles `allow list` évaluent uniquement `resource.data.ownerId == request.auth.uid` (sans `get()` ni `exists()`).

## 2. Les 12 Payloads Malveillants ("Dirty Dozen")
1. **Ghost Field (Shadow Write)** : Création de `Workspace` avec champ caché `isPremium: true` -> Rejeté (`hasOnly`).
2. **ID Poisoning** : Document ID contenant `../admin` ou chaîne > 128 caractères -> Rejeté (`isValidId`).
3. **Self-Admin Escalation** : Création de `/users/{uid}` avec `role: 'admin'` -> Rejeté (`incoming().role == 'user'`).
4. **Cross-Tenant Spoofing** : Création de `/workspaces/ws1` avec `ownerId: 'victim-uid'` -> Rejeté (`ownerId == request.auth.uid`).
5. **Orphan Subcollection Write** : Création de `/workspaces/nonexistent/products/p1` -> Rejeté (`exists(/workspaces/nonexistent)`).
6. **Cross-Workspace Move** : Mise à jour d’un produit en modifiant `workspaceId` -> Rejeté (`incoming().workspaceId == existing().workspaceId`).
7. **Unverified Email Bypass** : Requête avec `email_verified: false` -> Rejeté (`request.auth.token.email_verified == true`).
8. **Client Timestamp Forgery** : Création avec `createdAt` antidaté côté client -> Rejeté (`createdAt == request.time`).
9. **Terminal State Bypass (Sale)** : Mise à jour d’une vente `RETURNED` vers `COMPLETED` -> Rejeté.
10. **Terminal State Bypass (Expense)** : Modification du montant d’une dépense déjà `VALIDE` -> Rejeté.
11. **PII Leak Read** : Lecture de `/users/victim/private/info` par un autre utilisateur connecté -> Rejeté.
12. **Denial of Wallet (1MB String)** : Champ `description` sur une dépense de 10 000 caractères -> Rejeté (`size() <= 300`).
