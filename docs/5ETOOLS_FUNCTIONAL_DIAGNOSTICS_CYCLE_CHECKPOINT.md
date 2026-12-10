# 19A.14s — checkpoint do ciclo diagnóstico 14p–14r

Base 4ff699e9b113c9ba601c9206169ad4fcc95189fb. Quality 48171080623 verde (~3m10s, job 147848917094); audit fast 48171072994 verde (~58s, job 147848888114), PR audit 48171080617 skipped. SQLite real e fixtures aprovados. Corpus explicitamente skipped nos três intermediários. Política de ciclos: [5ETOOLS_FUNCTIONAL_CI_CYCLE_POLICY.md](5ETOOLS_FUNCTIONAL_CI_CYCLE_POLICY.md).

## Checkpoint solicitado, não aprovado ainda

Commit exclusivamente documental com marker [functional-corpus-audit]. Mantém pins, classic waves 1–9/revised1, seleção sintética, scripts, timeout, gates e configuração de CI. Nenhuma ampliação de coorte ou alteração de conversor. Último corpus aprovado 4a886dc404c1686c056a239e2075622e09b39c1a, audit 48150822586, Quality 48150837724. Baseline: selected 189681, emitted/exported items 80171, references 25781, homebrewPending 93185, partialReview 58528, validationBlocked 0; fingerprint a102cae0574140f949821d3604103a4c09e67a7b2d8f1e85be660e4c8b870dc3. Todos os 96 magicalNonItem anteriormente recuperados. Esperado: contagens primárias e cobertura idênticas; fingerprint pode mudar por SHA da aplicação e diagnósticos adicionais.

| Família | Baseline | Evidência a reconciliar |
|---|---:|---|
| Item type pending | 376 | 129 missing, 247 unqualified; 14p adiciona flags/campos aos missing |
| Item classification pending | 26 | unknown/type unresolved; 14p adiciona forma UID e flags/campos |
| Armor AC unresolved | 36 | 14q shapes de AC |
| Currency conversion pending | 54 | 14r causas de chave, vínculo, kind, escopo, definição/tabela/fallback/metadata/projeção |
| Invalid spell level | 21 | 14q shapes de nível |

Diagnósticos secundários de contexto podem coexistir; variantes agregam por template. Não somar códigos sobrepostos como registros únicos. Confirmar causas finitas, contagens primárias preservadas, nenhum payload raw em logs, staging/readback e zero validationBlocked; não inferir recuperação pelo diagnóstico.

## CI e próximo passo

Audit 14o ~1254.5s (corpus 1092495ms); 14p fast 73.8s, 14q 53.9s, 14r 57.6s. Quality respectivo ~221.8s, 235.5s, 190.0s. Média de audit fast ~61.8s; checkpoint ainda pendente. Economia é adiamento de corpus, não ganho algorítmico. Registrar wall/CPU/RSS/fases do checkpoint e investigar >10min sem redução de gates. Sem novo trabalho funcional até Quality e corpus efetivamente executado verdes, reconciliação das contagens e diagnóstico de qualquer regressão; em falha corrigir isoladamente e reexecutar corpus. Após aprovação, escolher novo ciclo com base nas causas observadas; antecipar auditoria se mudança de identidade, schema, pins, coorte, integridade, autorização, staging/readback ou dependência de dados reais. Full audit/reprodução continuam obrigatórios no fechamento da fase. Gate19A bloqueado,19B não autorizado, main intacta.
