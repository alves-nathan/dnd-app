# 19A.15k — verificação independente da execução privada

Base 4a98637ba7ab9ce07b40c71613c17dc14b024200. Quality48350792555 (job148470457743) e fast audit48350774028 (job148470381810) verdes; duplicado48350792502 skipped, SQLite aprovado, corpus deliberadamente skipped. Último corpus particionado aprovado 8c5022af3ab8f2b0f3dec4e652700df83614a076: itens80978/64117/41040, refs25729/22559/19573, validationBlocked0 em cada; classic disjunto 68235 itens,63069 canonical rows,11464 refs,1360 fallback,465 outputless unbound e zero bound outputless. Não somar totais globais. +806 itens na 15i; nenhum delta funcional esperado na 15j/k.

15k completa o readback da série privada: exige o fingerprint esperado do recibo preservado independentemente, reconstitui a série a partir dos documentos literais, revalida seleção inicial, worksheet, pacotes por rodada, bindings físicos e seleção resultante; exige igualdade integral do envelope reproduzido, incluindo contadores, sequência e recibo. Não basta recalcular hash de um documento adulterado. Exporta relatório selado somente de integridade e contagens, sem decisões, nomes ou evidência textual. Nenhuma seleção nova, nenhum grant, nenhuma autenticação do reviewer. CLI existente continua compatível.

```sh
node scripts/5etools/functional-homebrew-review-workflow.js verify-package-series MAIN_DIR BREW_DIR CORPUS_JSON ORIGINAL_SELECTION_JSON PLAN_JSON SERIES_RESULT_JSON EXPECTED_RECEIPT_SHA256 VERIFICATION_JSON
```

ORIGINAL_SELECTION_JSON é a seleção ANTERIOR à primeira rodada; PLAN_JSON é o plano correspondente; SERIES_RESULT_JSON é saída integral apply-package-series. Preservar o executionReceipt.fingerprint em canal/registro privado independente quando da aplicação; não confiar apenas em valor retirado de arquivo suspeito. VERIFICATION_JSON novo, fora do repositório. SHA-256 não autentica a identidade de quem decidiu; verificação não constitui autorização editorial. Negativas de hash alterado, recibo resealed, cadeia/rodada removida, seleção e summary falsificados e seleção inicial incorreta. Positivas de série com aprovação e série só com recusa. Sintaxe JS verificada; Jest/typecheck não executados localmente.

Ciclo 2/3. Próximo: terceiro intermediário independente com foco em reduzir operações manuais e fechar execução privada (ou checkpoint antecipado), depois corpus do ciclo. Não criar aprovação real por automação nem confundir recibo com prontidão. Zero nonFixtureBindings no último ensaio. Gate19A bloqueado,19B não autorizado; decisões privadas, contratos obrigatórios e catálogo conjunto reproduzível ainda necessários. Main intacta.

## 15l — ensaio real descartável

O rehearsal de corpus passa a testar a série e a verificação independente contra os snapshots fixados; nenhuma decisão extra é usada pela conversão. Ver [5ETOOLS_FUNCTIONAL_PRIVATE_PACKAGE_CORPUS_REHEARSAL.md](5ETOOLS_FUNCTIONAL_PRIVATE_PACKAGE_CORPUS_REHEARSAL.md).