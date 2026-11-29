# 19A.3d.2 — revisão local de fontes Homebrew

Base ab00a258760da973c5d94f5ad3c8fb78a5592913; Quality 46289823472 e ensaio 46289818317 aprovados, duplicado 46289823444 skipped. 16492 itens (392 Brew), 15721 referências (+15 _meta), 844 arquivos verificados, selected 28505, partialReview 579, homebrewPending 1 (metadata), zero conversionPending/validationBlocked. Fingerprint 0b979c6d76dde071c77cfc4dc36edfe851fe37ea8be6d0055b5fc5beefc9eb7e.

Novo CLI privado functional-homebrew-review-workflow.js: prepare gera worksheet selada e template NÃO aprovado; mostra origem, licença observada, era candidata e dependências, gaps de identidade. apply reconstrói worksheet a partir do mesmo corpus/snapshot/seleção, exige decisões explícitas e reaproveita binding de autorização; mantém omissões pendentes. Sem seleção automática, aprovação em lote implícita ou distribuição. Arquivos exclusivos fora do repo e stdout agregado; CI usa mesma API com decisões sintéticas, sem output privado. Testes de stale, duplicata, ausência de aprovação, colisão e saída exclusiva; suíte local não executada.

## Fluxo PowerShell (pré-requisito: corpus e seleção gerados conforme CLI existente)
```powershell
node scripts/5etools/functional-homebrew-review-workflow.js prepare "$Main" "$Brew" "$Private/corpus.json" "$Private/selection.json" "$Private/review-worksheet.json"
# Copiar decisionsTemplate para um JSON separado; revisar cada fonte e preencher approved, reviewer, evidence, classification, rulesEra. Não alterar fingerprints.
node scripts/5etools/functional-homebrew-review-workflow.js apply "$Main" "$Brew" "$Private/corpus.json" "$Private/selection.json" "$Private/review-worksheet.json" "$Private/review-decisions.json" "$Private/approved-selection.json"
node scripts/5etools/functional-convert.js "$Main" "$Brew" "$Private/corpus.json" "$Private/approved-selection.json" "$Private/review-output"
```
O diretório privado deve existir fora do Git; exit 2 da conversão significa revisão incompleta, não ativação. Sem autorização real até o proprietário revisar o escopo. Próxima 19A.3d.3: inventário acionável de pendências por fonte e validação de readback/manifesto para preparar bootstrap. A4/A5 e auditoria completa no fechamento 19A; sem emulador, merge main ou DRM.
