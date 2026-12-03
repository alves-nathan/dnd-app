# 19A.8g — execução privada de revisão de fontes

Base b2401381f6027d7e7fdce6baef7796160ee41b23. Quality 47200932247 e fast 47200921532 aprovados, duplicado 47200932276 skipped. Sem nova aferição corpus em 8f; referência 8e: 195459 observados, 43585 itens,19564 refs,132613 homebrewPending,179 bindings sintéticos,1402 awaiting,124 identity pending; 30 loot edges com prefix witness e sem alias.

Novo functional-homebrew-execution-packages.js particiona TODAS as fontes reviewRequired ainda sem binding, por rota e edição, lotes até 64 fontes/5000 raízes (grupo físico indivisível, oversized explícito). Contexto de membros previamente aprovados preservado; identidade pendente tem fila sem template de aprovação, inclusive casos sem raízes. Reusa worksheet/template e applyReview; exige decisões completas de cada pacote, reviewer/evidence, classificação e era explícitas; rejeita stale, duplicatas e edição divergente em grupo de era conhecida. Casos excepcionais seguem apply regular. Prior vinculada por fingerprint, reaplicação exige novo plan. Recusas não são gravadas como aprovação; preservar decisões privadas. O CLI plan inclui executionPackages; nenhum payload no Git.

```sh
node scripts/5etools/functional-homebrew-review-workflow.js plan MAIN_DIR BREW_DIR CORPUS_JSON SELECTION_JSON PLAN_JSON
node scripts/5etools/functional-homebrew-review-workflow.js apply-packages MAIN_DIR BREW_DIR CORPUS_JSON SELECTION_JSON PLAN_JSON PACKAGE_DECISIONS_JSON NEW_SELECTION_JSON
```

Doc schemaVersion dnd-upstream-source-execution-decisions.v1, proposalFingerprint = plan.executionPackages.fingerprint, batches [{packageId,packageFingerprint,decisions: <edited package.decisionsTemplate>}]. Usar caminhos novos fora do repo. Agrupar múltiplos pacotes em uma aplicação e só então converter; não inventar aprovações. Corpus wave 2 afere cobertura dos pacotes após controles descartáveis e consolidação 8f. Teste com fluxo real de fixture, prior, identidade e negativas. Testes locais não executados.

Próxima 19A.8h: aferir corpus conjunto, preparar pacote de evidência/decisão estreita para os 29 aliases loot e plano de execução real privada de atribuição/identidade. Gate 19A aberto; 19B não autorizado; sem merge main, ativação ou payload público.

## Hotfix 19A.8g.1

Quality 47204480350 aprovada; corpus 47204472201 falhou em functionalExecutionPackageCoverageMismatch (initialCatalogContract); duplicado 47204480316 skipped. O identificador de revisão sourceId usa código normalizado e pode coincidir entre candidatos identityPending com selectionId literal distinto. Contabilizar unicidade pelo selectionId e ordenar casos pendentes pelo mesmo identificador; manter sourceId único nos templates aprováveis, sem resolver ou mesclar colisões. Regressão com duas variantes de capitalização, sem template de aprovação. Preparação de pacotes antecipada antes da conversão no rehearsal para detectar erros cedo. Repetir corpus conjunto wave 2; ainda não aferidos 8f/8g. Testes locais não executados. Próxima 8h somente após CI verde.

## Hotfix 19A.8g.2

Quality 47213577371 aprovada, corpus 47213563740 falhou cedo em sourceExecutionPackages / functionalExecutionPackageIdentityMismatch; duplicado 47213577515 skipped. O corpus contém seleção literal pendente que compartilha sourceId normalizado com declaração indexada válida, além de colisões entre pendentes. Validação agora usa candidato literal por selectionId e status, mantém mapa exclusivo de reviewRequired por sourceId e partição disjunta das três categorias (prior, review, identity). Prior só se aplica à declaração exata, jamais à variante pendente. Regressão integrada prepare/apply/prepare cobre coexistência de válido e pendente, antes/depois de decisão explícita. Repetir corpus wave 2; 8f/8g ainda não aferidos. Sem mudança na política de identidade ou aprovação. Testes locais não executados. Próxima 8h após CI verde.
