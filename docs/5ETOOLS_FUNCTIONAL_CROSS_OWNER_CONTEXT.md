# 19A.8p — avaliação contextual de concessões cross-owner

Base c1904cc0920219213581b2909734a8b78d781c45. Quality 47319540466 e corpus 47319530542 aprovados, duplicado 47319540641 skipped. Fingerprint e14e7908ad1b60293de999e95d0395f484ebc64ddd0eea04893332aef16dfd60. 43585 itens,19564 refs,47753 edges estruturais verificados,189 cross-era. 3430 variantes Main com base física verificada,835 grants cross-owner (827 ancestry,6 explicit,2 inherited explicit), zero estrutura pendente;41 exigem era review e835 semântica.

Implementação de avaliação contextual pura, não nova camada de inventário. Registro cross-owner preserva recipientKind,classId,level,basis,eras e literalDeclaration. functional-cross-owner-context.js recebe relatório tipado reconstruído e selado, request explícito de instâncias e ocorrência, fingerprints. Avalia nível da classe receptora, seleção exata da subclasse, inventário completo e edição. Duplicatas, opções de grant, edição desconhecida/divergente e estrutura pendente ficam indeterminadas. ContextSatisfied não equivale a autorização de grant/effects nem fechamento semântico. Owner original preservado e nenhuma mutação. Testes de contexto, edição, ausência, mismatch e fingerprint.

CLI privado:
```sh
node scripts/5etools/functional-review-readback.js MAIN BREW CORPUS SELECTION REVIEW_DIR NEW_SIDECAR - --grant-context REQUEST_JSON
```
Request schemaVersion dnd-upstream-cross-owner-context-request.v1, reportFingerprint do typedDependencies, rulesEra, classInventoryComplete, classInstances [{instanceId,classId,rulesEra,level,subclassId?}], grants [{recipientId,field,index,grantFingerprint,instanceId}]. Usar fingerprints do readback atual e saída nova fora do repo; não usar output como grant real.

Quality/fast nesta etapa, testes locais não executados. Próxima 19A.8q: política explícita de compatibilidade por relação/edição (sem aprovação por equivalência de nome), decisões privadas vinculadas às evidências; corpus agrupado 8p/8q. Gate 19A aberto, 19B não autorizado. Sem merge main, ativação ou payload público.
