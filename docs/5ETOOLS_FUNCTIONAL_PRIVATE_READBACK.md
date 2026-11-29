# 19A.3d.3 — readback independente e pendências acionáveis

Base b96daf08700c696742af6c4b14c250580ce1f17f; Quality 46290812352 e ensaio 46290806866 aprovados, duplicado 46290812386 skipped. 16492 itens (392 Brew), 15721 referências, 844 arquivos, selected 28505, partialReview 579, homebrewPending 1, zero conversionPending/validationBlocked. Fingerprint 24f6b8f7c86c58e0d28b51f26c46a7340a630fad26109c5881e3a5d323d297e9. Fluxo de worksheet confirmou mesmos totais.

Novo functional-review-readback.js reconstrói plano dos snapshots/seleção e verifica manifesto/commit/bindings, arquivos regulares exclusivos (sem symlinks), hashes, pack IDs, proveniência/IDs/fingerprints de cada saída contra ledger, referências contra input plan, contagens/cobertura e ausência de arquivos extras. Relatório privado por fonte/owner/diagnóstico/status e coordenadas; distingue linhas sem saídas, evidência auxiliar preservada, fontes pendentes/excluídas; stdout agregado. Não é assinatura criptográfica nem prova de semântica mecânica ou bootstrap pronto. Ensaio real usa verificador novo; regressão sintética contra alteração do ledger, arquivo extra e hash. Testes locais não executados.

PowerShell após conversão (mesmos snapshots, corpus e approved-selection):
```powershell
node scripts/5etools/functional-review-readback.js "$Main" "$Brew" "$Private/corpus.json" "$Private/approved-selection.json" "$Private/review-output" "$Private/pending-report.json"
```
Relatório fora do repo, exclusivo. Verificação bem-sucedida não muda complete/runtimeEligible/executable. Próxima 19A.4: tratar classificação de pendências auxiliares e evidência obrigatória do corpus acordado, preparação do contrato do catálogo inicial privado; não concluir A3/A sem escopo real aprovado e lacunas tratadas. Auditoria completa só no fechamento. Sem merge main, emulador, payload no Git ou DRM.
