# 19A.1b — seleção operacional e obrigações legadas

Base 575dd596bffac104950356f7e5937479698b143e, Quality 46151062484 e full audit 46151057043 aprovados. Main e Brew fixados no lock anterior. A auditoria real encontrou Main 15586 linhas resolver, 6424 com saída válida (6310 single, 114 multiple, 2176 saídas excedentes), 9162 sem piloto; 13279 outras linhas raiz, 19268 observações aninhadas nome/fonte, 387 versões. Brew 138511 linhas resolver, 20883 outras raiz, 85505 observações aninhadas, 541 versões. Denominadores aninhados sobrepostos, não afirmar equivalência. 194/1706 grupos fonte no corpus ampliado.

Novo functional-scope.js: seleção em lote explícita allObservedMain ou explicitOnly (esta última não inclui Main automaticamente); lista exata de IDs Homebrew e exclusões com razão, vinculada ao corpus, desconhecidos ficam pendentes. Opcional relatório histórico real do mesmo commit, verifica totais históricos/bootstrap/runtime, preserva fontes sem correspondência, impede excluir fontes Main necessárias conhecidas. Sem autorização de direitos/ativação ou equivalência de IDs. Ainda não resolve semântica, fontes de instalações reais, atribuição de todos os capítulos ou corpus Homebrew final. A1 permanece aberta enquanto disposição/seleção não concluídas.

Uso local: gerar corpus pelo comando anterior e relatório histórico pelo teste upstream5etoolsHistoricalBaseline com DND_UPSTREAM_HISTORY_MAIN/BREW e DND_UPSTREAM_HISTORY_OUT em pasta privada externa; ambos no mesmo HEAD. Policy JSON ilustrativo: {"mainPolicy":"allObservedMain","homebrewSourceIds":[],"excludedSourceIds":[],"reason":"seleção privada do proprietário"}. IDs são strings JSON [origin,source] exatamente como manifesto. Executar node scripts/5etools/functional-scope.js CORPUS_JSON POLICY_JSON OUT_JSON HISTORICAL_JSON (último opcional), saída exclusiva externa. Nenhuma necessidade de exportar fontes Homebrew ao chat/Git. Listas vazias deixam Brew pendente; inclusão não autoriza distribuição.

CI full medido 704s (11m44), Quality 215s. Fetch 106s; paralelizado em mesmo runner, sem armazenar dados upstream em cache/artifact, espera ambos e verifica SHA. Fast executa também fixtures corpus/histórico; não acionar full em seleção pura, manter full no próximo marco/alteração estrutural. Sem medição posterior ainda. Roadmap incorpora A4/A5/B4/F4 atualização incremental. Próximo 19A.1c: disposition operacional das coleções e atribuição de fonte, integração de seleção com pipeline, depois A2. Não iniciar emulador; catálogo completo inicial ainda pendente. CI pendente, testes locais não executados.


## Política Homebrew em lote (19A.4r)

Opcional homebrewPolicy: explicitOnly (default, demais pendentes), allObservedHomebrew (inclui demais fontes nomeadas) ou selectedHomebrewOnly (exclui demais fontes nomeadas). Para as duas políticas em lote, informar corpusFingerprint exato do corpus JSON e homebrewPolicyReason explícito do proprietário. IDs expressos em homebrewSourceIds/excludedSourceIds prevalecem. Nenhuma aprovação de review implícita; fontes nulas permanecem pendentes. Ver [5ETOOLS_FUNCTIONAL_SCOPE_BATCH_POLICY.md](5ETOOLS_FUNCTIONAL_SCOPE_BATCH_POLICY.md).


## Escopo aprovado (19A.4s)

Opção A: todo Main e Homebrew dos commits fixados. Use `node scripts/5etools/functional-scope.js CORPUS_JSON --owner-scope OUT_JSON [HISTORICAL_JSON]`. Fontes nulas permanecem obrigatórias para tratamento; nenhuma aprovação de review ou exclusão automática. Ver [5ETOOLS_FUNCTIONAL_OWNER_SCOPE.md](5ETOOLS_FUNCTIONAL_OWNER_SCOPE.md).
