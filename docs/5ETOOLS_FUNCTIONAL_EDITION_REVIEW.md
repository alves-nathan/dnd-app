# 19A.8q — revisão direcional de compatibilidade entre edições

Base 7b8e93bc412c6bd25ee8cce44772243bb3dc9ed4. Quality 47322669629 e fast 47322660578 aprovados, duplicado 47322669612 skipped. Corpus 8n/8o: 47753 edges tipados,189 cross-era,3430 variantes Main e835 grants cross-owner estruturalmente verificados,41 era review,835 semântica.

functional-edition-review.js prepara decisões por ocorrência física (edge ou cross-owner grant), inclui eras conhecidas divergentes e desconhecidas; separa sameEra sem inferir paridade. Edge ganha fromEra/targetEra; grant ganha ownerEra/declaringOwnerEra. Template nulo, fingerprint de relatório, worksheet e registro, reviewer/reason/ruleReference obrigatórios; autorização contextual apenas para relação suportada, endpoints estruturais verificados e eras conhecidas. Contexto direcionado à edição do receptor, sem aliases/equivalência global. keepPending/declineCompatibility sempre possíveis. Cross-owner evaluator consome documento explicitamente, revalida fingerprint, recusa divergência não autorizada e permite somente avaliação hipotética do receptor; opções, duplicatas, nível e seleção ainda verificados. Typed edge decisions são evidência de revisão, ainda sem consumo mecânico. Nenhum blocker semântico/cross-era do catálogo é removido pela decisão; regra textual não é validada automaticamente. Teste positivo/negativo e ensaio sintético de todas decisões elegíveis (sem decisões reais).

CLI privado:
```sh
node scripts/5etools/functional-review-readback.js MAIN BREW CORPUS SELECTION REVIEW_DIR NEW_SIDECAR - --edition-review
node scripts/5etools/functional-review-readback.js MAIN BREW CORPUS SELECTION REVIEW_DIR NEW_SIDECAR_2 - --edition-review DECISIONS_JSON
```
Editar editionReview.decisionsTemplate; para avaliação cross-owner incluir editionDecisions no request --grant-context. Regerar readback quando inputs/commit mudarem. Não copiar aprovações para outro fingerprint. Testes locais não executados; corpus agrupado 8p/8q wave 2. Próxima 19A.8r: aferir distribuição de edição e implementar contrato de consumo de vínculos diretos (progressão/lista de magias), preservando a distinção de autorização contextual e aplicação de efeitos. Gate 19A aberto; 19B não autorizado; sem merge main, ativação ou payload público.
