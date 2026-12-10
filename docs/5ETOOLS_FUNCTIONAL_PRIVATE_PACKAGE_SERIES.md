# 19A.15j — execução privada sequencial dos pacotes de revisão

Base 8c5022af3ab8f2b0f3dec4e652700df83614a076. Quality48341147146 e audit48341126824 verdes, jobs148435561162 (1–9),148435560427 (10–17),148435560919 (18–24), corpus/SQLite executados, duplicado48341146907 skipped. Cada selected189681, itens80978/64117/41040, refs25729/22559/19573, homebrewPending93133/111052/135028, partialReview58580/43729/22800, validationBlocked0. Fingerprints b77906121b1be997a47fe8916f2db8a821c4281eedaa19e1d09b06288914b32b,612e7aff7a6beb1b0d94eb9c61c39213d54eaa2b0d137bf58ddf3741c94181e0,5b33ecfe35ccf1b623be4819afbc602a0878f9d51f45c4ba2a2bec0dbe574331. União classic 988 fontes,74998 selected,74533 bound,63069 canonical rows/68235 items,11464 refs,1360 fallback,465 unbound outputless,0 bound outputless; revised1 uma vez. +51 templates/+806 itens, noMaterializedBase82→31, publicationRelationshipPending51→0 na fila bloqueada; nada promovido a runtime. Graph closure420, classOwnerDifferent244, ambiguous physical103, UID acima20=61; manter evidência/identidade, não inventar correção. CI >10min corpus943324/878324/669210ms, CPU1234608/1267258/799223ms, RSS6159736/5043564/4554924KiB, readback213323/189297/130933ms; variação transversal, nenhuma otimização adicional justificável por esses números.

## 15j

O CLI existente apply-packages aplica um conjunto por proposta e só mantém aprovações na seleção. Recusas explicitamente revisadas não ficam na saída, exigindo preservar documentos separadamente. Novo apply-package-series usa o mesmo contrato por lote, reconstrói a proposta após cada rodada e só exporta resultado quando TODAS as rodadas passaram e os bindings iniciais/finais foram validados contra snapshots. Recibo privado sela a sequência, documentos literais, fingerprint da proposta, prior/result, summary e encadeamento; stdout somente agregado. Uma recusa não exclui fonte nem satisfaz gate, permanece awaitingReview; pode ser reconsiderada em nova rodada explícita. Não promover fixture, não gerar classificação/edição/reviewer/evidence automaticamente, não confiar em receipt como aprovação. Testes de decline→approve, stale, evidence ausente, isolamento do documento e accounting.

```sh
node scripts/5etools/functional-homebrew-review-workflow.js apply-package-series MAIN_DIR BREW_DIR CORPUS_JSON SELECTION_JSON PLAN_JSON SERIES_JSON NEW_SELECTION_JSON
```

SERIES_JSON: schemaVersion dnd-upstream-source-execution-series.v1, worksheetFingerprint = plan.worksheet.fingerprint, rounds = array de documentos dnd-upstream-source-execution-decisions.v1 já preenchidos explicitamente; cada proposalFingerprint corresponde à proposta após aprovações anteriores. Pode usar apenas uma rodada. Resultado inclui selection, executionSeriesSummary e executionReceipt. Salvar todos os documentos fora do repo, com nomes novos; para novas rodadas, regenerar plan com seleção validada. Não somar revisões repetidas como fontes únicas. Sem alteração do formato de seleção, pins, conversor, workflow ou gates. Sintaxe JS verificada; Jest/typecheck pendentes.

## Caminho de fechamento

As partições confirmam exposição estrutural, não autorização real: nonFixtureBindings=0 nas três. Na janela1–9 ainda 1284 awaiting/124 identityPending, 31 pacotes; as demais têm 953/996 awaiting por coorte distinta. Não somar. A execução real precisa de decisões editoriais privadas e evidência, inventário de identidade/atribuição, contratos obrigatórios e candidato conjunto reproduzível. 15j inicia ciclo1/3; fast/Quality, corpus deliberadamente diferido. Próximo: completar ferramentas de execução/reconciliação privada necessárias ao fechamento, agrupar correções funcionais comprovadas, e checkpoint de ciclo. Gate19A bloqueado,19B não autorizado, main intacta.

## Verificação independente (15k)

Após aplicar a série, preservar privadamente o fingerprint do recibo em registro separado e a seleção inicial. Usar verify-package-series conforme [5ETOOLS_FUNCTIONAL_PRIVATE_PACKAGE_RECEIPT.md](5ETOOLS_FUNCTIONAL_PRIVATE_PACKAGE_RECEIPT.md). O fingerprint não é assinatura digital; replay demonstra correspondência aos inputs e decisões apresentados, não autoria ou verdade editorial.
