# 19A.4p — disposição explícita do suporte neutro

Base 5a3622f366c2476e9fb64da94e04909ac8189034; Quality 46326172879 e ensaio 46326168441 aprovados, duplicado 46326172876 skipped. Fingerprint 86563b5e10b1a7cea3403301a81fe104724499429e74a61b59c29b82483931b2. 119 observações preservadas de 5778: 17 converterSampleSupport, 4 publicationReferenceSupport, 21 tagRedirectSupport, 26 lootTableSupport, 34 challengeRatingSupport, 17 spellSourceIndexSupport; 5659 sem cobertura desta classificação. Denominador e seleção intactos.

Novo functional-neutral-support-disposition.js: prepare gera worksheet e template sem aprovações, vinculado a evidência reconstruída do snapshot e manifesto; apply reconstrói, valida fingerprint, grupos/linhas, disposição permitida, reviewer e reason. Apenas converterSampleSupport aceita retainTechnicalEvidence; CR e loot exigem trabalho mecânico/consulta ou pendência; redirects e índices podem exigir suporte de dependência, sem presumir implementação. Decisão parcial preserva demais grupos como indecisos. Nenhuma remoção de bloqueadores, reatribuição, fonte fictícia ou aprovação de execução. CI exercita uma retenção sintética e publica apenas agregados. Testes de replay, stale, denominador e tentativa de descartar suporte mecânico como técnico. Suite local não executada.

CLI privada (mesmo HEAD e snapshots, caminhos externos, saída exclusiva):
```powershell
node scripts/5etools/functional-neutral-support-disposition.js prepare MAIN_DIR BREW_DIR CORPUS_JSON SELECTION_JSON REVIEW_DIR WORKSHEET_JSON
node scripts/5etools/functional-neutral-support-disposition.js apply MAIN_DIR BREW_DIR CORPUS_JSON SELECTION_JSON REVIEW_DIR WORKSHEET_JSON DECISIONS_JSON RESULT_JSON
```
DECISIONS_JSON deriva de decisionsTemplate e exige decisões reais do proprietário. A evidência não é pacote instalável; não reduz sourcePending/sharedSupportPending por si só.

Próxima 19A.4q: consolidar preparação local de decisões e fechar o ciclo técnico de reprodução, evitando novas camadas de relatórios sem ganho funcional. Tratar os 5659 remanescentes por evidência e escopo real (especialmente Brew não selecionado); não excluir automaticamente. A aprovação de escopo e o trabalho semântico continuam impedindo conclusão 19A. Sem merge main, emulador, DRM ou payload upstream público.
