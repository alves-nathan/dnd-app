# Handoff — congelamento pré-planejamento (2026-12-10)

## Decisão do proprietário

Em 10/12/2026, o proprietário aprovou a auditoria de estabilidade (GO para baseline e planejamento) e autorizou o encerramento do ciclo incremental na 19A.15t. Desenvolvimento funcional temporariamente congelado; 19A suspensa, **não concluída**; 19B não autorizado. Incorporar todas as pendências ao backlog futuro. Não executar 15u nem novos incrementos/correções não bloqueantes durante planejamento. Testes manuais integrais, ativação V3 em produção e merge na main não autorizados. Não confundir estabilidade do incremento com completude do produto.

## Referências imutáveis e estado Git

- Repositório: alves-nathan/dnd-app (continua público).
- Branch preservada: feature/5etools-integration; PR #1 em draft, sem merge.
- Baseline auditado e aprovado: `9e4a4c377fbcf449452ee233b951a3b40368197d` (19A.15t).
- Main preservada: `e676152ace06d5c6e5280d0a7204a259371cb9ae`.
- Tag anotada aprovada: `baseline-pre-planning-2026-12`, deve apontar exclusivamente ao baseline acima. **Criação pendente:** integração GitHub disponível não expõe criação de tag anotada; referência consultada e ausente antes do commit documental. Não substituir por branch ou tag leve. Executar no clone autenticado, sem force:
```powershell
git fetch origin feature/5etools-integration --tags
git tag -a baseline-pre-planning-2026-12 9e4a4c377fbcf449452ee233b951a3b40368197d -m "Baseline auditado pre-planejamento - 2026-12-10"
git push origin refs/tags/baseline-pre-planning-2026-12
git ls-remote origin "refs/tags/baseline-pre-planning-2026-12" "refs/tags/baseline-pre-planning-2026-12^{}"
```
Verificar que a referência desreferenciada (^{} ) é o SHA auditado e que o objeto é tag anotada. Se já existir, inspecionar antes de qualquer ação; não sobrescrever.
- Este handoff é um commit documental posterior, cujo SHA deve ser obtido pelo Git (git log -1 -- docs/5ETOOLS_PRE_PLANNING_HANDOFF.md); não é o baseline nem deve receber a tag. Quality e structural fast aplicáveis ao novo commit; corpus integral já aprovado no baseline e não repetir por mera documentação. A conclusão dos checks do handoff deve ser confirmada pelos metadados do respectivo SHA.

## Evidências da auditoria aprovada

[Quality 48448566995](https://github.com/alves-nathan/dnd-app/actions/runs/48448566995), job148818567468: syntax, npm ci, release:validate, 304/305 suites, 1713 testes aprovados, 28 skipped, zero falhas. [Audit 48448558232](https://github.com/alves-nathan/dnd-app/actions/runs/48448558232), jobs148818541169/148818541167/148818540790 (Classic1–9/10–17/18–24), todos verdes no SHA acima; corpus, SQLite descartável e fixtures de preservação/migração/cutover aprovados. PR duplicado48448567157 skipped por política. Sem rerun nem full audit adicional. 15q cancelamento anterior resolvido. Comparação 15s→15t: contagens primárias e qualified ready idênticos, zero conversionPending/validationBlocked. 15s sem novo ganho de lookup na coorte, sem regressão. 15t literalVerified109017→121909 /58164→64851 /32321→36067; denominadores218337/115849/64432. Oracle derivedCreatureContracts53182→16409 /20246→10692 /12705→4509ms; corpus1223592→1030245 /1029612→840239 /840906→750142ms; CPU1454246/1049670/869856ms, RSS5750480/5135132/4599328KiB. Variação de runner; não atribuir causalidade exclusiva. CI >10min segue gatilho de investigação. Zero correções bloqueantes identificadas para congelamento; não é aceitação de 19A. Auditoria direcionada, não revisão integral do produto, dispositivo, segurança ou reprodução independente.

## Estado funcional (evidência de revisão, não runtime)

Pins Main 2512db75eb48ef06f6190b086a82430887906dca; Brew bfa899639c696b0ad38afb9a31c443c3b127a058. 195459 ocorrências observadas,189681 selecionadas,5778 sem atribuição (901+4877),0 excluídas e 0 sem evidência privada. 1705 fontes Brew: standalone1103,dependency284,multi174,identity124,physical13,isolated7. 124 identidades sem raízes selecionadas,367232 ocorrências/615 witnesses; decisões reais não demonstradas. Atribuição 5778 linhas: ensaio sintético2017 technical/3761 specialist,11284 obrigações; zero semantic/runtime checks estabelecidos, zero decisões reais. Classic disjunto988 fontes/68235 itens/63069 linhas canônicas/11464 refs/1360 fallback/465 unbound outputless/0 bound outputless. Não somar partições sobrepostas ou unidades distintas.

| Indicador | Classic1–9 | Classic10–17 | Classic18–24 |
|---|---:|---:|---:|
| Itens emitidos |80978|64117|41040|
| Referências |25729|22559|19573|
| homebrewPending |93133|111052|135028|
| partialReview |58580|43729|22800|
| conversionPending / validationBlocked |0 / 0|0 / 0|0 / 0|
| Typed edges (unresolved=0) |82780|82588|45951|
| Qualified ready |27953|23704|17532|
| Obrigações de contrato (withoutContract=0) |101969|73055|39956|
| Semantic closure |0|0|0|

Fingerprints manifest: 052ac2e30106caee4314e6ec3029084d9fb8633a5a3fdf1b33d6121c257259e7 / 9ce8a6d3c78bde6b6958f54f3c66472cca2694475e0ea4024fcd5af2bb7b5e39 / c954a6d2abf81d7cdc69d32b460c8e478349b92161895d853432dca453a80b81.

**Implementado e validado no escopo:** inventário, ledger, packs de revisão, readback e selos, identidade tipada, namespace/edição delimitados, guide e execução estrutural de atribuição, reconciliação de obrigações, consultas qualificadas, projeções literais e oracles, schema/staging/preview V3, infraestrutura de checkpoint/executor/rollback isolados, CI de regressão.

**Parcial:** conversão Main/Brew, atribuição efetiva, semântica mecânica e referências obrigatórias, copies/templates/variantes, escolhas, pré-requisitos, spell access/grants, edição/aliases/namespace, migração/persistência V3 e atualização incremental. Exemplos de pendências: 595 cross-era e731 unknown-era edges por coorte,12150 declarações alternativas de magia sem fechamento semântico (217 owners pendentes),697 variantes de política,403 publicação condicional,128 linked loot edges/30 pending; file dependencies959 consumidores/10 grupos/11 edges,428 direct/51 definition,0 outputless; includes não resolvido por identidade. Primeira coorte:101969 obrigações (21123 bounded,28964 partial,42105 pending,8483 no structured evidence,1294 unsupported). Não converter evidência em percentual funcional. Known blockers de item/type/classification/AC/currency/level e outras famílias permanecem no ledger. Fonte de verdade: relatórios privados reconstruídos, agregados CI e roadmap, não números históricos isolados.

**Não iniciado como fase definitiva:** 19B importador/persistência/bootstrap; 19C paridade de consumidores; 19D grafo runtime; 19E recuperação transacional real; 19F jornada/hardening; 20A cutover isolado; 20B retirada V1/V2. Há infraestrutura reutilizável. Bootstrap atual usa V2; não há evidência de migração ativa interrompida no repo. Dados instalados locais, estado nativo, reprodução integral no HEAD, cobertura completa do produto/regras, segurança e justificativas individuais dos skips não verificados.

## Decisões e restrições vigentes

- Main + Homebrew explicitamente acordado, todos os 13 kinds, consulta e efeitos necessários; nenhuma exclusão silenciosa, aprovação sintética ou fallback tratado como suporte funcional.
- Pins, identidade física/IDs estáveis, namespace, edição e proveniência; decisões explícitas, preservação de alterações manuais, personagens, referências históricas, configuração, filtros, escolhas e backups.
- Catálogo inicial integral provisionado privadamente antes do build, instalação automática offline no primeiro startup, sem importação manual, login ou download; V3 para futuras atualizações; bootstrap idempotente e falhas explícitas. V1/V2 permanecem até 20B, recuperação antiga isolada preservada.
- Nenhum novo payload upstream, segredo, backup ou resultado privado detalhado no Git/CI público. DRM, distribuição pública e parse PDF fora do escopo atual. Privatização futura exige decisão própria.
- Não reduzir denominadores, cobertura, gates ou segurança para acelerar CI/franquia. Blocos atômicos correlatos com testes e handoff; fast/Quality por intermediário, corpus no checkpoint de até três commits ou antecipado por risco, full e reprodução no gate aplicável. Não disparar CI cara por mera consulta; verificar metadados e logs seletivamente.
- Sem ativação real, promoção, merge ou alterações funcionais durante planejamento.

## Gates para retomada, teste e promoção

19A permanece bloqueado: scopeAgreement, legacyIdentityPreservation, mandatoryDependencyClosure, reproducibleBuild, runtimeProjection e offlineBootstrap notEstablished; mechanicalParity não estabelecida; 19B notAuthorized. Para fechar 19A: decisões reais privadas de escopo/identidade/atribuição, conversão e relações obrigatórias do corpus acordado, candidato conjunto sem exclusões indevidas, preservação legada, reprodução privada e full audit. Não avançar por mera contabilidade de evidência.

Para **testes manuais integrais locais**: roadmap exige 19A–F, 20A e 20B aprovados, catálogo V3 integral provisionado offline, importação/persistência e consumidores reais, atualização/rollback/restart, preservação de dados, build candidato e checklist rastreável; ambiente Windows/Android isolado, nunca única cópia real. Reprodução local de checks técnicos e preparação do ambiente durante planejamento são distintas de autorizar testes manuais integrais.

Para ativação V3 em produção: candidato validado, gates funcionais e nativos, identidade/dados/backup/rollback comprovados, autorização explícita do proprietário e política de confiança/uso aplicável; não confundir staging com produção. Merge main somente após testes nativos, aceitação separada e explícita, checks/gates do candidato, preservação e revisão de mudanças. PR segue draft. Nenhuma autorização antecipada.

## Índice dirigido (consultar nesta ordem; histórico é referência, não duplicar)

1. [Roadmap funcional](5ETOOLS_FUNCTIONAL_COMPLETION_ROADMAP.md), [closure plan](5ETOOLS_FUNCTIONAL_CLOSURE_PLAN.md) e [readiness](5ETOOLS_FUNCTIONAL_REVIEW_READINESS.md): requisitos já pactuados, gates e dependências.
2. [Inventário](5ETOOLS_FUNCTIONAL_CORPUS_INVENTORY.md), [seleção](5ETOOLS_FUNCTIONAL_SCOPE_SELECTION.md), [revisão Homebrew](5ETOOLS_FUNCTIONAL_HOMEBREW_LOCAL_REVIEW.md), [guia identidade](5ETOOLS_FUNCTIONAL_IDENTITY_DECISION_GUIDE.md), [matriz](5ETOOLS_FUNCTIONAL_SCOPE_DECISION_MATRIX.md), [atribuição](5ETOOLS_FUNCTIONAL_ATTRIBUTION_EXECUTION.md): decisões privadas.
3. [Cobertura de contratos](5ETOOLS_FUNCTIONAL_CONTRACT_COVERAGE.md), [regressão mecânica](5ETOOLS_MECHANICAL_CONSUMER_REGRESSION.md), [contrato inicial](5ETOOLS_FUNCTIONAL_INITIAL_CATALOG_CONTRACT.md), [readback](5ETOOLS_FUNCTIONAL_PRIVATE_READBACK.md): evidência, gaps e consumidores.
4. [Reprodução privada](5ETOOLS_FUNCTIONAL_PRIVATE_REPRODUCTION_WORKFLOW.md), [cutover legado](5ETOOLS_LEGACY_CUTOVER.md), [aceitação cutover](5ETOOLS_CUTOVER_ACCEPTANCE_MATRIX.md): execução, preservação e validação futura.
5. [Política CI](5ETOOLS_FUNCTIONAL_CI_CYCLE_POLICY.md), [último incremento](5ETOOLS_FUNCTIONAL_CREATURE_LITERAL_BONUSES.md): retomada técnica e budgets. Este handoff atualiza os resultados pendentes do último documento; a próxima etapa 15u fica suspensa.

## Mandato para planejamento estruturado

- Auditar produto técnico e funcional inteiro, não apenas corpus. Recuperar requisitos originais e decisões vigentes, identificar conflitos, criar matriz requisito→evidência→gap→critério de aceite.
- Definir épicos, features, milestones, user stories e technical enablers; explicitar aceite verificável, dependências, caminho crítico e riscos. Organizar backlog no GitHub Projects, decompor progressivamente em tasks executáveis; não abrir centenas de issues antes de validar taxonomia, prioridades e granularidade.
- Preparar Codex local, ambiente Windows, clone e reprodução local dos checks (npm ci, npm run release:validate, comandos de audit conforme workflow/pins); evitar reenviar corpus e contexto volumoso. Planejar futura privatização e CI local/privada sem alterar visibilidade agora.
- Otimizar franquia IA com recuperação incremental, referências por SHA, comandos determinísticos e agregados, escopo por task, handoffs curtos, reutilização de docs e execução local; preservar qualidade e escopo. Não implementar durante planejamento sem nova autorização.

Questões abertas: qual universo Main/Brew realmente desejado e autorizado? Quais requisitos do produto, regras/edições e plataformas são obrigatórios? Quais consumidores e jornadas já têm evidência real? Como reconciliar identidades, escolhas e referências de edição sem inferências? Quais lacunas de conversão, semântica e preservação estão no caminho crítico? Como medir progresso por critérios de aceite, não por commits/linhas? Quais fixtures, skips, evidências nativas e budgets faltam? Qual estratégia de ambiente Codex, GitHub Projects, reprodução local, privacidade e CI após privatização? Qual ordenação de milestones maximiza valor sem relaxar os gates já acordados?

**Ponto de retomada:** iniciar novo chat de planejamento com este documento e o baseline imutável. Não continuar 19A.15u. Aprovação do congelamento não altera gates de conclusão. Tag anotada é a única ação administrativa externa ainda pendente; handoff documental não altera o baseline.
