# 19A.15p — checkpoint particionado de identidade e atribuição

Base 676ea7e3f4d89db5938113f91f74b651eb1a45ef. Quality 48379803690/job148574381492 (286s) e fast audit 48379789053/job148574333086 (77s) verdes; duplicado 48379803749 skipped. SQLite e fixtures fast aprovados; corpus deliberadamente skipped. Dois intermediários 15n/15o desde 760ebf269d5ce6df374469e6b8ec730eb310da26. Fechar ciclo antecipadamente porque a próxima decisão depende da evidência real e 15o alterou readback; não adicionar um terceiro intermediário artificial.

Checkpoint exclusivamente documental, marker [standalone-partition-audit] para manter classic1–9/10–17/18–24 e a coorte revised existente. Sem mudanças de código, pins, workflow, timeout, seleção ou gates. Último corpus aprovado permanece 760ebf269d5ce6df374469e6b8ec730eb310da26 até confirmação.

## Reconciliação obrigatória após os checks

- Paridade por partição (não somar selected): 189681 cada; itens 80978/64117/41040; refs 25729/22559/19573; homebrewPending 93133/111052/135028; partialReview 58580/43729/22800; validationBlocked 0. Fingerprints anteriores no handoff 15n. Classic disjunto: 988 fontes, 68235 itens, 63069 canonical rows, 11464 refs, 1360 fallback; 465 unbound outputless, zero bound outputless. Sem novos bindings reais.
- Guia identity: reconciliar 124 identidades sem raízes, 367232 ocorrências (334584 exatas, 32648 normalizadas), 90254 linhas, rotas 63/59/2 na coorte de referência. Não somar unidades ou partições. Verificar grupos, testemunhas, template e selos.
- attributionExecution: 5778 linhas (901 sourcePending + 4877 sharedSupportPending), partição disjunta, paridade da matriz sintética e do subset especialista, coverage/obligations e fingerprints. Baseline sintético 2017 technical, 3761 specialist, zero residual; não presumir aprovação real ou fechamento semântico. Sem exposição de dados privados.
- Comparar tempos de corpus 967672/890764/883532ms e sourceExecutionSeries 67695/70814/81568ms, readback 201799/177085/156946ms; investigar >10min por fase e RSS/CPU quando disponível. Sem prometer ganho, sem reduzir cobertura.

Próximo 15q somente após reconciliação: encaminhar decisões reais privadas de identidade/atribuição e fechamento de dependências obrigatórias/semântica; priorizar trabalho operacional com os contratos e CLIs existentes. Não criar inventários redundantes. Se qualquer check ou paridade falhar, corrigir e repetir checkpoint antes de novo ciclo. Gate19A bloqueado,19B não autorizado,main intacta. Nenhuma decisão de proprietário criada. Testes de corpus pendentes no novo HEAD.
