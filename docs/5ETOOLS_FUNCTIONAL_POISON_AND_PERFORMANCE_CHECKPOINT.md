# 19A.14w — checkpoint do ciclo 14t–14v

Base 83689f52044818764874faf16d5fcc7d9caed1a3. Quality 48194329776 verde (~218.2s, job 147930013490), audit fast 48194318280 verde (~65.0s, job 147929977354), duplicado PR 48194329807 skipped. Fixtures e SQLite real aprovados; corpus intencionalmente skipped. Todos os três intermediários verdes. [Política de CI por ciclos](5ETOOLS_FUNCTIONAL_CI_CYCLE_POLICY.md).

## Checkpoint solicitado (pendente)

Commit exclusivamente documental, marker [functional-corpus-audit]; mantém pins, classic1–9/revised1, seleção sintética, denominador, timeout e configuração do workflow. Último corpus aprovado 739ec567a5d1551e350ae316f1186e9cb0cd58e7, Quality 48173822088, audit 48173810312; fingerprint 92a475a63a7d16e5c55c5473a89ba1ff5e10d5afac97e3afc9786e210ce1f2db.

| Contagem | Baseline 14s | Expectativa |
|---|---:|---|
| selected | 189681 | igual |
| emitted/exported items | 80171 | aumento apenas se poison elegível |
| referenceRecords | 25781 | redução correspondente à recuperação de fallback |
| homebrewPending | 93185 | redução correspondente |
| partialReview | 58528 | aumento correspondente |
| validationBlocked | 0 | zero |
| homebrewItemTypeShapeMissing | 129 | redução apenas se poison elegível |
| homebrewItemClassificationPending | 26 | igual |
| armorACUnresolved | 36 | igual |
| homebrewCurrencyConversionPending | 54 | igual |
| invalidSpellLevel | 21 | igual |

14t: reconciliar homebrewUntypedPoisonReviewPending, tipo ausente, fallback e outputs; não assumir que os 129 casos são poison. Cada recuperação exige item direto, rarity none, declaração poison e lista literal válida, identidade física preservada, nenhuma inferência de UID/efeito ou autorização de runtime. Baseitem/variants excluídos da nova rota. 14u/v: otimizações de sessão privada neutral/residual devem preservar decisões, seals, accounting, testes independentes e cobertura. Qualquer delta não explicado precisa de investigação; não somar diagnósticos secundários como registros únicos. Confirmar staging/readback e privacidade agregada.

## Performance e próximo ciclo

Baseline 14s audit ~1087.9s, corpus 941711ms, CPU1264780ms, RSS6082512KiB; readback214655ms, scopeMatrix104200ms, initialCatalog70584ms. Intermediários audit fast 14t 89.1s, 14u 83.6s, 14v 65.0s (média 79.2s); Quality 273.8/220.1/218.2s. Medir checkpoint antes de atribuir ganho algorítmico; comparar wall, CPU, RSS e fases, reconhecer variação de runner/coorte efetivamente convertida. >10min investigar otimizações seguras sem reduzir gates.

Não avançar até Quality e corpus efetivamente executado verdes, reconciliar contagens, fingerprints e novos diagnósticos. Se falhar, corrigir isoladamente e repetir corpus. Após checkpoint, escolher recuperação sustentada por evidência (AC ausente, currency kind ou unknown/type), sem preencher valores, e avaliar custo de readback. Até três commits intermediários independentes por ciclo; antecipar corpus se alteração crítica ou decisão dependente de dados reais. Full audit/reprodução no fechamento do gate continuam obrigatórios. Gate19A bloqueado,19B não autorizado,main intacta.
