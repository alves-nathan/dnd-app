# 19A.4c — contrato inicial privado e correção dos adapters

Base 4e2ecb5881bdd624c5d7e8732d1cd4197b44749c; Quality 46295811540 e ensaio 46295806693 aprovados, duplicado 46295811346 skipped. 16492 itens (392 Brew), 15721 referências, 845 arquivos, selected 28505, partialReview 579, homebrewPending 1, zero conversionPending/validationBlocked. Fingerprint 327aa7ec419e680a60b10a0b5ebd96d468e6fe9b5c26deaf2c6e22f14678c7f6. Worksheet: 518 grupos, 2251 preservados, 0 missing; 1 decisão sintética, 2250 indecididos.

Inspeção direta dos snapshots: data/class/foundry.json (12 class, 21 subclass, 177 classFeature, 479 subclassFeature), data/spells/foundry.json (168 spell), data/bestiary/foundry.json (11 monster). Total 868 registros de adapter; classificação exata externalVttSupport, nunca canônica; outros foundry.json não são presumidos adapter. Mantém evidência, não exclusão. Restante unclassified 293 ainda exige inspeção.

Novo functional-initial-catalog-contract.js gera contrato privado vinculado ao plano, manifesto e disposição revalidada, inventário de arquivos e hashes, contagens e requisitos obrigatórios offline/idempotência/preservação/fail-closed. Readiness bloqueado; diferencia gaps de escopo, conversão, aprovação, auxiliary, implementação e gates independentes (equivalência legacy, dependências, reprodução, runtime e bootstrap). Não cria pacote executável, não instala nem finge prontidão. CLI usa readback; CI exercita contrato bloqueado e regressão de classificação e tampering. Suíte local não executada.

PowerShell após readback (último argumento opcional):
```powershell
node scripts/5etools/functional-initial-catalog-contract.js "$Main" "$Brew" "$Private/corpus.json" "$Private/approved-selection.json" "$Private/review-output" "$Private/initial-catalog-contract.json" "$Private/auxiliary-disposition.json"
```
Exit 2 indica contrato de revisão bloqueado, não instalação. Próxima 19A.4d: identificar 293 coleções residuais por pares exatos e preservar dependências obrigatórias; preparar evidência determinística e gate A. Gate 19A aberto; nenhuma autorização real, full audit no fechamento, sem emulador, merge main, payload upstream ou DRM.
