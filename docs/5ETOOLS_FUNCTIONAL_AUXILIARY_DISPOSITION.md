# 19A.4b — disposição explícita de evidências auxiliares

Base 4d1ed02319d7670ffe74c4f49fafc010e5f2eca6; Quality 46293259368 e ensaio 46293254457 aprovados, duplicado 46293259373 skipped. 16492 itens (392 Brew), 15721 referências, 845 arquivos verificados, selected 28505, partialReview 579, homebrewPending 1, zero conversionPending/validationBlocked. Fingerprint c238d9ffb8feb4d25aa976d483380970753559aeab835852204d5196b172de41. Auxiliares 2251 (-334), consultationReview 10728 (+25), mechanicalReferencePending 2163 (+309). Residual: 868 unscanned, 293 unclassified, 856 externalToolEvidence, 229 sourceAndDependencyEvidence, 5 mechanicalSupportReview.

Novo functional-auxiliary-disposition.js: prepara worksheet privada após readback, grupos exatos source/origin/path/kind/lane/category/role e hashes das linhas, família fixa para relatório público. Template sem decisão; apply revalida manifesto e worksheet, aceita decisões explícitas de retenção técnica somente para externalToolEvidence, retenção sourceEvidence apenas para sourceAndDependencyEvidence, ou demanda consulta/mecânica/keepPending. Não exclui registros, não converte nem libera runtime, não resolve dependências; decisões preservadas separadamente. CI exercita ausência de decisão e uma decisão sintética, agrega contagens sem paths ou IDs. Testes sintéticos de bindings, tampering, duplicatas e proibição de excluir ou reclassificar entidade desconhecida como técnica. Suíte local não executada.

PowerShell (mesmos snapshots, corpus e seleção):
```powershell
node scripts/5etools/functional-auxiliary-disposition.js prepare "$Main" "$Brew" "$Private/corpus.json" "$Private/approved-selection.json" "$Private/review-output" "$Private/auxiliary-worksheet.json"
# Copiar decisionsTemplate para JSON separado; revisar grupos, preencher disposition, reviewer, reason. Não alterar fingerprints.
node scripts/5etools/functional-auxiliary-disposition.js apply "$Main" "$Brew" "$Private/corpus.json" "$Private/approved-selection.json" "$Private/review-output" "$Private/auxiliary-worksheet.json" "$Private/auxiliary-decisions.json" "$Private/auxiliary-disposition.json"
```
Próxima 19A.4c: aferir residual por família, ampliar classificações com evidência exata e preparar contrato de catálogo inicial privado e gate de prontidão. Nenhuma decisão real foi tomada; gate 19A aberto. Full audit no fechamento, sem emulador, merge main, payload upstream ou DRM.
