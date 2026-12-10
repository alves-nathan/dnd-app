# 19A.15d — checkpoint antecipado de causas-raiz de classes

Base 9786a5e2ed550ecaa81c8f596825f8287ad93f71. Quality 48274786896 verde (job148201612564,177.4s), fast audit 48274778789 verde (job148201584316,85.6s), SQLite real aprovado, duplicado 48274787141 skipped. Corpus deliberadamente skipped. 15c é o único intermediário neste ciclo; antecipação necessária porque a próxima correção funcional depende de evidência real. Não acumular hipóteses de conversão. Commit documental com [standalone-partition-audit], sem alterar código, pins, timeout, workflow, escopo ou gates.

## Baseline aprovado 15b

SHA 417241e0fae31113f9b70f67147f67d5d8227a35, Quality 48222503211, audit 48222497494; todos verdes. Cada run selecionou 189681, zero validationBlocked.

| Classic | Job | Itens | Referências | homebrewPending | partialReview | Corpus ms |
|---|---:|---:|---:|---:|---:|---:|
| 1–9 | 148025935048 | 80172 | 25780 | 93184 | 58529 | 905438 |
| 10–17 | 148025935175 | 64114 | 22562 | 111055 | 43726 | 603162 |
| 18–24 | 148025934682 | 41040 | 19573 | 135028 | 22800 | 524992 |

Fingerprints respectivamente 388dd8792166afb25da7c856fb7b9746dda6b1c0e6cfdc3288ca141661d5af0b,22ee2e19deed5a76f090e0f7d57c312850bf1404f3071042ee06f919112ac131,98b1073f065c1d4f45b744fd91856a82d68625a51d34b0187c0374130e41593d.

União classic disjunta: 24 ondas,988 fontes,73545 raízes,74998 linhas selecionadas,74533 bound,63015 canonical rows/67426 itens,11518 reference rows (1414 fallback),465 outputless unbound e zero outputless bound. Revised1 repetir apenas uma vez (3 fontes,54 raízes,69 linhas,57 bound,30 canonical,27 refs,12 unbound). Membership fingerprints por onda preservados. Contagens globais não aditivas, controles repetidos. 422 classGraphNotClosed,138 classEndpointPending,20 classFeatureOwnerMismatch,13 classIdentityPending,260 itemTypePending,110 identityPending,82 variantNoMaterializedBase,55 currency,51 creatureStructure,46 invalidCastingTime,36 AC,30 subraceParent,30 classification,29 weaponDamage,22 invalidSpellLevel,410 other. Diagnósticos sobrepostos não são quantidades de linhas únicas.

## Reconciliação obrigatória após 15d

- Confirmar Quality e os três jobs, execução do corpus/SQLite e zero validationBlocked em cada. Comparar todas contagens primárias e resultados por onda à 15b; nenhuma mudança funcional esperada na 15c. Fingerprints podem mudar pela revisão do código e diagnósticos secundários.
- Agregar exclusivamente byWave classic (ordinais 1–24, uma vez cada; revised1 apenas uma vez). Separar causas endpoint por papel e status (homebrewClassEndpointCause*) de causas-raiz estruturais (homebrewClassClosureRoot*). Diagnósticos podem coexistir no mesmo nó; não somar como registros distintos. Comparar cobertura das causas com 138 endpoint e 422 graph closure, não assumir bijeção ou recuperação automática. Caso haja Other residual, investigar a classe do bloqueio com evidência privada, sem publicar nomes/UIDs/paths.
- Priorizar correções agrupadas que removam causas primárias verificáveis, com regressões de ownership/progressão e fechamento; manter fail-closed para ambiguidade, edição, namespace ou identidade sem prova. Não fabricar feature, escolher alias automaticamente nem promover revisão a grant. Se diagnóstico não discriminar causas, refinar somente o necessário para decisão funcional.
- CI anterior >10min: wall por job 1049.19/760.49/671.69s, CPU1213619/896090/714768ms, RSS6068024/5095684/4637884KiB. Reconciliar tempos comparáveis; não atribuir variação de runner à nova instrumentação. Não investir em micro-otimizações sem evidência de ganho material; política >10min mantida.

Após checkpoint verde e reconciliado, corrigir a família de classe dominante em bloco funcional, repetir corpus adequado ao risco e avançar causas independentes em ciclos de até três intermediários. Nenhuma autorização real ou prova de conversão conjunta das 24 ondas. Gate19A bloqueado,19B não autorizado, main intacta; full conjunto/reprodução e decisões privadas obrigatórios antes de fechar 19A. Não antecipar testes locais completos em relação ao roadmap.
