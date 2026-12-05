# 19A.4q — reprodução real e execução privada consolidada

Base e402910755007f6ee0d01fe48e449eed880adbc2; Quality 46327876101 e ensaio 46327868957 aprovados, duplicado 46327876144 skipped. Fingerprint f6c9f3bd3e1d6f179d3e7c664e0a92bf36a0c46633f887c486fc60679acbe233. 119 suportes neutros em 46 grupos, retenção sintética 17 e indecisos 102; 5659 ainda sem cobertura neutra. Nenhuma decisão do proprietário presumida.

Comparador de reprodução agora aceita snapshots para revalidar raw dependencies em ambos os diretórios, além dos bytes exatos, manifestos, pending e typed. CLI verifica lock, HEAD limpo e plano reconstruído; saída exclusiva privada. Readback local inclui inputPlan para uso futuro dos comparadores incrementais (extrair o objeto inputPlan sem alterar fingerprint). Marker [review-reproduction] executa ensaio de dois builds sem repetir toda a auditoria histórica; [full-upstream-audit] e workflow_dispatch também acionam reprodução. Nenhum resultado detalhado ou pack publicado. A verificação real deste commit está pendente; suite local não executada.

## Fluxo privado no Windows

1. Mesmo HEAD limpo, npm ci, snapshots nos commits de functional-inputs.json; gerar corpus com 5ETOOLS_FUNCTIONAL_CORPUS_INVENTORY.md. Pasta privada externa ao repo.
2. Definir política explícita em arquivo JSON conforme 5ETOOLS_FUNCTIONAL_SCOPE_SELECTION.md: allObservedMain para fontes Main nomeadas, Homebrew apenas IDs escolhidos, exclusões somente por decisão explícita. Não copiar a lista do ensaio CI como aprovação. Gerar seleção.
3. Executar prepare/apply de 5ETOOLS_FUNCTIONAL_HOMEBREW_LOCAL_REVIEW.md. Revisar worksheet e preencher decisões reais; não inventar edição ou classificação.
4. Executar functional-convert.js duas vezes com mesma seleção, em diretórios novos review-a e review-b. Exit 2 esperado significa revisão incompleta; exit 1 falha. Não prosseguir se outra falha.
5. Verificar reprodução com:
```powershell
node scripts/5etools/functional-review-reproduction.js "$Main" "$Brew" "$Private/corpus.json" "$Private/approved-selection.json" "$Private/review-a" "$Private/review-b" "$Private/reproduction.json"
```
6. Gerar readback de review-a conforme 5ETOOLS_FUNCTIONAL_PRIVATE_READBACK.md. Preparar e aplicar decisões auxiliares e neutras pelos CLIs existentes (5ETOOLS_FUNCTIONAL_AUXILIARY_DISPOSITION.md e 5ETOOLS_FUNCTIONAL_NEUTRAL_SUPPORT_DISPOSITION.md). Não tratar retenção como implementação mecânica.
7. Gerar contrato inicial conforme 5ETOOLS_FUNCTIONAL_INITIAL_CATALOG_CONTRACT.md; somente agregado, sem enviar conteúdo, nomes de fontes, manifestos privados ou packs ao Git. Reproduzir não implica readiness.

Próxima 19A.4r: confirmar execução dupla e reunir decisões concretas de escopo. A principal pendência de escala é 1545 fontes Brew ainda não selecionadas no ensaio (161176 observações); definir o universo efetivamente desejado, não pedir revisão individual pelo chat. 901 Main sem fonte, 4877 suporte, 579 partialReview, 2277 mechanicalReferencePending e 1 homebrewPending não são resolvidos por reprodução. Não encerrar 19A até escopo, dependências e conversão acordados. Evitar novas camadas de relatório sem uso operacional. Sem merge main, emulador, DRM ou payload upstream público.
