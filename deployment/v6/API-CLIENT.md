# Étude séparée · API cliente RustDesk 1.5.3

La V6 inventorie les identifiants et mesure la présence par OSS. L’API cliente reste désactivée. Le code officiel 1.5.3 montre que les routes HTTP clientes forment un chemin distinct. La configuration peut provenir notamment d’un nom d’exécutable Windows encodé, de `api-server` ou d’une adresse personnalisée de rendez-vous à partir de laquelle le client peut dériver HTTP et le port 21114. Une valeur embarquée de rendez-vous ne démontre ni l’adresse HTTP utilisée ni la présence de télémétrie. L’option `no_register_device` peut supprimer le flux. Un build qui force le proxy HTTP au travers du protocole natif doit être étudié séparément, puisque le serveur OSS audité n’implémente pas ce gestionnaire.

| Fonction potentielle | Condition de compatibilité |
| --- | --- |
| Infos systèmes et inventaire enrichi | Observation de `POST /api/sysinfo` à l’origine que Sindora contrôle. Vérifier schéma, UUID, ID et marquage de provenance |
| Présence enrichie et état de session déclaré | Observation de `POST /api/heartbeat`. Un heartbeat déclaratif ne remplace pas l’observation OnlineRequest |
| Journaux clients | Vérifier les routes d’audit qui sortent réellement depuis une copie de l’EXE. Corréler sans considérer une déclaration client comme une preuve d’une session P2P |
| Stratégies | Vérifier que le client reçoit et applique des changements de test compatibles. Examiner les réglages rejetés par le code 1.5.3. Toute fonction d’écriture cliente nécessite un périmètre distinct |

Valider sur une copie de l’EXE exact ou un poste de test, dans un réseau isolé. Identifier l’origine effective, le port, le schéma et le transport. Mettre à disposition un point LAB à cette origine uniquement via une résolution locale isolée si nécessaire. Examiner les requêtes sans enregistrer mots de passe, clés ou jetons. Confirmer la compatibilité des réponses et conserver la prise en main native. Si l’EXE n’émet aucun appel compatible ou exige une modification, maintenir la V6 sans cette extension. Cette étude ne conclut pas sur le comportement de l’EXE Sindora distribué.

Sources : [client officiel 1.5.3, résolution d’adresse API](https://github.com/rustdesk/rustdesk/blob/95cca3f661f635b3cc85c04935fe8d96d8f432ef/src/common.rs#L1253), [heartbeat et stratégies](https://github.com/rustdesk/rustdesk/blob/95cca3f661f635b3cc85c04935fe8d96d8f432ef/src/hbbs_http/sync.rs), [audit architectural Sindora](https://chatgpt.com/library?file_id=libfile_c9cfd93bfdb48191909f9d9e22b0b275&account_id=personal).
