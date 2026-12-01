# Console Sindora V6 OSS Native

Le laboratoire utilise les binaires officiels HBBS et HBBR 1.1.16. L’application Web gère ses comptes, ses groupes et ses carnets dans sa propre base. Un collecteur publie des observations distinctes à partir d’un export cohérent SQLite, du protocole natif de présence et d’un flux journal filtré. La base HBBS et les clés ne sont jamais montées dans la console Web.

La qualification doit prouver l’apparition d’un identifiant après enregistrement OSS, la présence positive et négative, le maintien d’un relais pendant la collecte, la séparation des permissions et des secrets, et la restauration des données administratives. Le laboratoire doit pouvoir être reconstruit avec les images et scripts de la branche. La prise en main graphique avec les exécutables Sindora et l’API éventuellement intégrée sont des points de recette distincts.

Les actifs graphiques, les ports et le parcours de lancement natif proviennent de la V5 et de son audit. Le code de gestion Databk et le proxy Nginx de la V5 sont retirés du périmètre d’exécution V6. La V5 et la V4.2 conservent leurs répertoires et branches. Aucun changement sur Eridan, sur le domaine de production ou sur ses postes.
