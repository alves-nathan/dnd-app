# 19A.8k — matriz executável de decisões privadas de escopo

Base 0e3f432c044135115af84a0ac2374714facac1c4. Quality 47235852978 e fast 47235843178 aprovados, duplicado 47235852877 skipped. Aferição 8h/8i: 124 identidades com 338453 ocorrências, 29 claims loot/30 edges elegíveis em ensaio sintético, 195459 linhas observadas, 43585 itens, 19564 refs, zero validationBlocked. 8j ainda sem corpus.

Novo functional-scope-decision-matrix.js coordena os três avaliadores existentes: identidade residual, lotes de disposição neutra e ações de evidência residual. Matriz selada identifica unidades e rotas, separa fontes de linhas físicas, vincula fingerprints aos inputs e relatório sem decisão. Named source pending tem rota explícita para seleção original, sem gerar exclusão ou aprovação. Templates nulos, decisões de reviewer/reason validadas pelos avaliadores, ações devolvem relatórios privados, não alteram seleção, ledger, identidade ou ownership. Retenção técnica não significa fechamento semântico; decisões de scope/review e inclusão mecânica permanecem independentes. A matriz não concede novos direitos, nem reduz bloqueios do catálogo. Teste unitário do coordenador com boundary de atribuição simulado; CI exercita os avaliadores reais comparando fingerprints do fluxo anterior e combinado, incluindo template vazio. Testes locais não executados.

CLI opcional no readback, reconstruindo evidência e matriz dos inputs fixados (pasta privada nova, '-' omite consulta persistida):
```sh
node scripts/5etools/functional-review-readback.js MAIN BREW CORPUS SELECTION REVIEW_DIR NEW_SIDECAR - --scope-matrix
node scripts/5etools/functional-review-readback.js MAIN BREW CORPUS SELECTION REVIEW_DIR NEW_SIDECAR_2 - --scope-matrix MATRIX_DECISIONS_JSON
```
Editar scopeMatrix.decisionsTemplate integralmente ou parcialmente; aplicar sem substituir arquivos existentes. Após mudar seleção/conversão, reconstruir matriz; não copiar decisões para fingerprints novos. Matriz complementa plan/apply-packages e não as substitui. Corpus conjunto 8j/8k wave 2. Próxima 19A.8l: aferir resultados, iniciar execução privada real de decisões com owner/editorial review e tratar obrigatoriedade de relações/contratos pendentes, em vez de criar novas camadas de inventário. Gate 19A aberto; 19B não autorizado. Sem merge main, ativação ou payload público.
