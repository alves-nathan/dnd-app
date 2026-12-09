# 19A.15h — checkpoint diagnóstico conjunto: classes e variantes

Base 6740b38322b2770af5b10948d89e6bb69e7a8a2f. Quality 48329131076 verde (job148392389166,225.2s), fast audit 48329111516 verde (job148392321985,79.4s), SQLite real aprovado, duplicado48329131151 skipped. 15f também verde (Quality48322411252/audit48322392779). Corpus deliberadamente skipped nos dois intermediários. Fechar ciclo antecipadamente em 2/3, pois a próxima correção funcional exige evidência real. Sem acrescentar mudança especulativa. Commit documental [standalone-partition-audit], mesmas três janelas classic1–9/10–17/18–24 com revised1 e controles, sem mudança de pins, workflow, timeout ou gates.

## Baseline aprovado 15e.2

SHA f77af7362c04673d7f8e5fe6baa9ce4719001645; Quality48296315637/audit48296305375, corpus e SQLite verdes nas três partições. Cada selected189681, validationBlocked0.

| Classic | Job | Itens | Referências | homebrewPending | partialReview | Corpus ms |
|---|---:|---:|---:|---:|---:|---:|
| 1–9 | 148276502749 | 80172 | 25780 | 93184 | 58529 | 981127 |
| 10–17 | 148276503309 | 64117 | 22559 | 111052 | 43729 | 669364 |
| 18–24 | 148276503298 | 41040 | 19573 | 135028 | 22800 | 602596 |

Fingerprints respectivamente 74254ba92cdbda66dd0ac3acb69bcd260f76de0b9aa3c89dcca069f1a23892aa,775913448c13166ff7703f2cdc2b9e928ebb8c52b74e32eb46569403fe9a282d,72d106ddf24c00e00962e72e76956af557535dd52ea398d991d24f7d8b3c4297. Classic disjunto 988 fontes,73545 raízes,74998 linhas selecionadas,74533 bound,63018 canonical rows/67429 items,11515 ref rows (1411 fallback),465 unbound outputless,0 bound outputless. Revised1 3 fontes/54 raízes/69 linhas/57 bound/30 canonical/27 refs/12 unbound; contar uma vez. Duas referências explicitHomebrewSameClassReference verificadas na partição 10–17, zero grant autorizado. Não somar totais globais das partições.

## Reconciliação obrigatória

1. Confirmar Quality e todos os jobs, corpus e SQLite executados. Comparar todas as contagens e membership fingerprints de ondas ao baseline, zero validationBlocked. 15f/15g são diagnósticos secundários, sem alteração funcional esperada; seals podem mudar. Qualquer delta de saída inesperado exige investigação antes de avançar.
2. Agregar exclusivamente byWave classic disjunto (24 ordinais), revised1 uma vez. Separar primary codes, homebrewClassBlockShape* e homebrewVariantBlock*. Diagnósticos sobrepostos não equivalem a linhas distintas. Classes: baseline420 GraphNotClosed,254 ClosureRootFeatureOwnerMismatch,138 EndpointPending,80 ClassFeatureAmbiguousIdentity,72 ClassOwnerEditionMismatch,61 ClassFeatureUnsupportedExpression,59 SubclassOwnerMissingIdentity,23 SubclassFeatureAmbiguousIdentity,8 InvalidFeatureUid. Distinguir ClassOwnerDifferent, TargetLevel, owner Main/outra fonte/arquivo/era, declaração/progressão original pendente, ambiguidade física/projetada e forma do UID. Não inferir aliases, truncar UID, fabricar níveis, transferir ownership ou autorizar grants.
3. Variantes: baseline82 NoMaterializedBase,21 BaseEndpointPending,8 unsupportedVariantTransform,5 TemplatePending,4 unsupportedVariantSelector. Discriminar no selected match, binding/scope/dependency/edition, identity/endpoint/evidence, classification/transform/expansion e projection. No selected match não prova inexistência no corpus completo. Não somar códigos como linhas únicas, ampliar seletor ou inventar base. Priorizar a família recuperável com maior impacto, mediante evidência física e testes de regressão; agrupar correções independentes, não repetir ciclos diagnósticos indefinidamente. Se a causa for intrinsecamente editorial/ambígua, manter revisão explícita e tratar no pacote privado de decisões.
4. CI >10min baseline corpus981127/669364/602596ms, CPU1411066/833890/702698ms, RSS5812036/5006456/4539960KiB, readback223485/143857/115194ms. Comparar métricas por partição, não atribuir variação de runner a ganho causal. Checks rápidos atuais abaixo de10min; manter política de ciclos, sem reduzir gates ou ampliar cohort.

Após checkpoint verde e reconciliado: selecionar correção funcional comprovada ou encaminhar bloqueio não resolvível a decisão privada; preservar fechamento conjunto e reprodução integral obrigatórios. Gate19A bloqueado,19B não autorizado,main intacta. Não antecipar testes locais completos.
